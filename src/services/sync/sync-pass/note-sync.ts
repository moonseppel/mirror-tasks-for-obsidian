import { Logger } from '../../../utils/logger';
import { hasAnyEdit } from '../note-access/note-edits';
import { SourceNote } from '../note-access/source-note';
import { NoteFailureReporter } from '../sync-run/note-failure-reporter';
import { ResolvedProject } from '../sync-run/project-resolver';
import { runThenCommit } from '../sync-run/run-then-commit';
import { SyncOutcome, emptyOutcome } from '../sync-run/sync-outcome';
import { TaskLinkStore } from '../sync-state/task-links';
import { ParsedTaskLine } from '../task-format/task-line';
import { RemoteChildSync } from './remote-child-sync';
import { collectedEdits } from './pass-edits';
import { NoteSnapshot, PendingRelocation, RunSettings, SyncPass, anchoredBlockIds, createSyncPass } from './sync-pass';
import { TaskLineSync } from './task-line-sync';

const logger = new Logger('Mirror Tasks:Sync');

/** What one note needs to know of the run it is synced in, and what it adds to it. */
export interface NoteRunScope extends RunSettings {
  readonly project: ResolvedProject;
  readonly scannedBlockIds: Set<string>;
  readonly pendingRelocations: PendingRelocation[];
}

export interface NoteSyncDependencies {
  readonly noteFor: (path: string) => SourceNote;
  readonly links: TaskLinkStore;
  readonly isTagInScope: (task: ParsedTaskLine) => boolean;
  readonly getDeviceTag: () => string;
  readonly taskLineSync: TaskLineSync;
}

/** Syncs one note: reads it, goes through its lines, writes its edits and reports its failure. */
export class NoteSync {
  private readonly noteFor: (path: string) => SourceNote;
  private readonly links: TaskLinkStore;
  private readonly isTagInScope: (task: ParsedTaskLine) => boolean;
  private readonly taskLineSync: TaskLineSync;
  private readonly remoteChildSync: RemoteChildSync;
  private readonly noteFailures: NoteFailureReporter;

  constructor({ noteFor, links, isTagInScope, getDeviceTag, taskLineSync }: NoteSyncDependencies) {
    this.noteFor = noteFor;
    this.links = links;
    this.isTagInScope = isTagInScope;
    this.taskLineSync = taskLineSync;
    this.remoteChildSync = new RemoteChildSync(links, getDeviceTag);
    this.noteFailures = new NoteFailureReporter(links);
  }

  /**
   * One file's whole pass: sync every line, pull remote-only children, then commit its own edits.
   * A failure anywhere in this — reading the note, or a provider call partway through syncing it —
   * is reported rather than thrown, so this still hands back whatever the pass got done and the
   * caller can move on to the next file.
   */
  async run(scope: NoteRunScope, path: string): Promise<SyncOutcome> {
    const snapshot = await this.readNote(scope, path);

    if (snapshot === undefined) {
      return emptyOutcome(scope.project.resolution);
    }

    const pass = createSyncPass(scope.project, snapshot, path, scope);
    await this.syncAndCommit(scope, path, pass);

    logger.debug('Note synced', { path, outcome: pass.outcome });
    return pass.outcome;
  }

  private async readNote(scope: NoteRunScope, path: string): Promise<NoteSnapshot | undefined> {
    const note = this.noteFor(path);

    try {
      const [content, modifiedAt] = await Promise.all([note.read(), note.lastModified()]);
      return { content, modifiedAt };
    } catch (error) {
      this.noteFailures.report(path, error, scope.scannedBlockIds);
      return undefined;
    }
  }

  private async syncAndCommit(scope: NoteRunScope, path: string, pass: SyncPass): Promise<void> {
    const note = this.noteFor(path);

    try {
      await runThenCommit(
        async () => {
          await this.syncEveryLine(pass, note);
          this.remoteChildSync.run(pass);
        },
        async () => {
          // Kept even if syncing failed: a line given a block id but never written would be created again.
          anchoredBlockIds(pass, this.isTagInScope).forEach((blockId) => scope.scannedBlockIds.add(blockId));
          scope.pendingRelocations.push(...pass.pendingParentRelocations);
          this.recordLastKnownFile(pass, path);
          pass.outcome.skippedEdits += await writeCollectedEdits(note, pass);
        },
      );
      this.noteFailures.clear(path);
    } catch (error) {
      this.noteFailures.report(path, error, scope.scannedBlockIds);
    }
  }

  /**
   * Lets a later run tell which file a linked line lived in, even one that cannot be read then. A line
   * that is back says itself whether it is done, so what was noted while it was gone no longer counts.
   */
  private recordLastKnownFile(pass: SyncPass, path: string): void {
    for (const blockId of pass.blockIdByLineNumber.values()) {
      const link = this.links.get(blockId);

      if (link !== undefined && (link.lastKnownFilePath !== path || link.completedWithoutLine === true)) {
        this.links.set({ ...link, lastKnownFilePath: path, completedWithoutLine: undefined });
      }
    }
  }

  private async syncEveryLine(pass: SyncPass, note: SourceNote): Promise<void> {
    for (let lineNumber = 0; lineNumber < pass.lines.length; lineNumber += 1) {
      await this.taskLineSync.sync(pass, lineNumber, note);
    }
  }
}

/** Resolves to how many edits were left unwritten because their lines changed while the pass ran. */
async function writeCollectedEdits(note: SourceNote, pass: SyncPass): Promise<number> {
  const edits = collectedEdits(pass);

  return hasAnyEdit(edits) ? note.applyEdits(edits, pass.indentation) : 0;
}
