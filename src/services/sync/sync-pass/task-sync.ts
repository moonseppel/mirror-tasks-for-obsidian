import { Logger } from '../../../utils/logger';
import { ProviderTask, TaskProvider } from '../../task-provider';
import { CopiedLineSync } from '../duplicates/copied-line-sync';
import { CrossFileParentSync } from './cross-file-parent-sync';
import { DuplicateAnchors } from '../duplicates/duplicate-anchors';
import { GracePeriod } from '../sync-state/grace-period';
import { Indentation, indentationOf } from '../task-format/indentation';
import { LineLinker } from './line-linker';
import { LinkedLineSync } from './linked-line-sync';
import { MissingLineSync } from './missing-line-sync';
import { hasAnyEdit } from '../note-access/note-edits';
import { OrphanHousekeeping, PendingRemoval } from '../orphans/orphan-housekeeping';
import { NoteFailureReporter } from '../sync-run/note-failure-reporter';
import { OrphanTracker } from '../orphans/orphan-tracker';
import { ResolvedProject, resolveProject } from '../sync-run/project-resolver';
import { RemoteChildSync } from './remote-child-sync';
import { runThenCommit } from '../sync-run/run-then-commit';
import { SourceNote } from '../note-access/source-note';
import { SyncOutcome, emptyOutcome, mergeOutcomes } from '../sync-run/sync-outcome';
import {
  LineUnderSync,
  LinkedLine,
  NoteSnapshot,
  PendingRelocation,
  SyncPass,
  anchoredBlockIds,
  collectedEdits,
  createSyncPass,
  recordRemoval,
} from './sync-pass';
import { NO_TRAILING_FIELDS, ParsedTaskLine, TrailingFieldsFinder, isDone, parseTaskLine } from '../task-format/task-line';
import { TaskLineCompleter } from '../../tasks-plugin/task-line-completer';
import { TaskFieldFormat, trailingFieldsStart } from '../../tasks-plugin/tasks-fields';
import { subtreeSpan } from '../task-format/task-tree';
import { TaskLink, TaskLinkStore, linkIds } from '../sync-state/task-links';

const logger = new Logger('Mirror Tasks:Sync');

/** A vault-sync tool can deliver `data.json` behind the note, so neither an unrecognized block id
 * nor a vanished line is acted on until it has looked that way for this long. */
const CREATION_GRACE_PERIOD_MS = 60_000;

export interface TaskSyncDependencies {
  /** Every file path currently in scope, resolved fresh at the start of each run. */
  readonly filesInScope: () => readonly string[];
  readonly noteFor: (path: string) => SourceNote;
  readonly provider: TaskProvider;
  readonly links: TaskLinkStore;
  readonly saveLinks: () => Promise<void>;
  readonly getDeviceTag?: () => string;
  readonly orphans?: OrphanTracker;
  /** A task line not passing this predicate is skipped entirely, as if it were not there. */
  readonly isTagInScope?: (task: ParsedTaskLine) => boolean;
  /** Whether a block id anchors a task line in some non-ignored vault file outside this run's
   *  scanned scope — the signal that tells a task merely moved out of scope from one truly gone. */
  readonly existsOutsideIgnoredFiles?: (blockId: string) => Promise<boolean>;
  /** The path of the in-scope file currently anchoring a block id, if any — used to relocate a
   *  task whose remote parent lives in a different note than its own line. */
  readonly locateParentFile?: (blockId: string) => Promise<string | undefined>;
  /** The editor's configured tab size, read raw: a changed setting takes effect on the next run. */
  readonly readTabSize?: () => unknown;
  /** The settings deciding this run's scope, logged at its start so a bug report shows what applied. */
  readonly describeScope?: () => ScopeDescription;
  /** Whether the Tasks plugin is enabled, read afresh every run so enabling or disabling it applies at once. */
  readonly isTasksPluginEnabled?: () => Promise<boolean>;
  /** The format the Tasks plugin writes its fields in, read afresh every run while it is enabled. */
  readonly readFieldFormat?: () => Promise<TaskFieldFormat>;
  /** The tag a task marked for deletion carries, read afresh every run and empty for none. */
  readonly readDeletionTag?: () => string;
  /** Completes a line whose recurrence only the Tasks plugin knows, adding its next occurrence. */
  readonly completeTaskLine?: TaskLineCompleter;
}

/** A sync that may have deleted chosen tasks, and what it left up for deletion. */
export interface CleanupResult {
  readonly outcome: SyncOutcome;
  readonly removedTaskIds: ReadonlySet<string>;
  /** Kept out of the outcome, which is logged: a title must never be. */
  readonly pendingRemovals: readonly PendingRemoval[];
}

export type ScopeDescription = Readonly<Record<string, string | boolean>>;

/** One run's project and scope, and what the run has found and done so far. */
interface RunScope {
  readonly project: ResolvedProject;
  readonly paths: readonly string[];
  readonly providerName: string;
  /** Resolved once, so one run cannot count two lines of the same note by two different rules. */
  readonly indentation: Indentation;
  readonly findTrailingFields: TrailingFieldsFinder;
  /** Nothing while the Tasks plugin is off. */
  readonly fieldFormat: TaskFieldFormat | undefined;
  readonly scannedBlockIds: Set<string>;
  readonly removedTaskIds: Set<string>;
  readonly deletionTag: string;
  readonly approvedTaskIds: ReadonlySet<string>;
  readonly pendingRelocations: PendingRelocation[];
  readonly outcomes: SyncOutcome[];
}

export class TaskSync {
  private readonly filesInScope: () => readonly string[];
  private readonly noteFor: (path: string) => SourceNote;
  private readonly provider: TaskProvider;
  private readonly links: TaskLinkStore;
  private readonly saveLinks: () => Promise<void>;
  private readonly isTagInScope: (task: ParsedTaskLine) => boolean;
  private readonly readTabSize: () => unknown;
  private readonly describeScope: () => ScopeDescription;
  private readonly isTasksPluginEnabled: () => Promise<boolean>;
  private readonly readFieldFormat: () => Promise<TaskFieldFormat>;
  private readonly readDeletionTag: () => string;
  private readonly lineSync: LinkedLineSync;
  private readonly lineLinker: LineLinker;
  private readonly missingLineSync: MissingLineSync;
  private readonly remoteChildSync: RemoteChildSync;
  private readonly crossFileParentSync: CrossFileParentSync;
  private readonly orphans: OrphanTracker;
  private readonly orphanHousekeeping: OrphanHousekeeping;
  private readonly noteFailures: NoteFailureReporter;
  private readonly duplicates: DuplicateAnchors;
  private readonly copiedLineSync: CopiedLineSync;
  private readonly creationGrace = new GracePeriod(CREATION_GRACE_PERIOD_MS);

  constructor(dependencies: TaskSyncDependencies) {
    const getDeviceTag = dependencies.getDeviceTag ?? (() => '');
    this.orphans = dependencies.orphans ?? new OrphanTracker();
    this.filesInScope = dependencies.filesInScope;
    this.noteFor = dependencies.noteFor;
    this.provider = dependencies.provider;
    this.links = dependencies.links;
    this.saveLinks = dependencies.saveLinks;
    this.isTagInScope = dependencies.isTagInScope ?? (() => true);
    this.readTabSize = dependencies.readTabSize ?? (() => undefined);
    this.describeScope = dependencies.describeScope ?? (() => ({}));
    this.isTasksPluginEnabled = dependencies.isTasksPluginEnabled ?? (() => Promise.resolve(false));
    this.readFieldFormat = dependencies.readFieldFormat ?? (() => Promise.resolve('emoji'));
    this.readDeletionTag = dependencies.readDeletionTag ?? (() => '');
    this.lineSync = new LinkedLineSync({
      provider: this.provider,
      links: this.links,
      locateParentFile: dependencies.locateParentFile ?? (() => Promise.resolve(undefined)),
      completeTaskLine: dependencies.completeTaskLine ?? (() => undefined),
    });
    this.lineLinker = new LineLinker(this.provider, this.links, getDeviceTag);
    this.missingLineSync = new MissingLineSync({
      provider: this.provider,
      links: this.links,
      grace: new GracePeriod(CREATION_GRACE_PERIOD_MS),
      existsOutsideIgnoredFiles: dependencies.existsOutsideIgnoredFiles ?? (() => Promise.resolve(false)),
    });
    this.remoteChildSync = new RemoteChildSync(this.links, getDeviceTag);
    this.crossFileParentSync = new CrossFileParentSync({ links: this.links, noteFor: this.noteFor });
    this.orphanHousekeeping = new OrphanHousekeeping(this.provider, this.links, this.orphans);
    this.noteFailures = new NoteFailureReporter(this.links);
    this.duplicates = new DuplicateAnchors(this.links, new GracePeriod(CREATION_GRACE_PERIOD_MS));
    this.copiedLineSync = new CopiedLineSync({ noteFor: this.noteFor, getDeviceTag });
  }

  async run(configuredProjectId: string): Promise<SyncOutcome> {
    return (await this.runForCleanup(configuredProjectId, new Set())).outcome;
  }

  /** Syncs as usual, and deletes each approved task this very run still finds up for deletion. */
  async runForCleanup(configuredProjectId: string, approvedTaskIds: ReadonlySet<string>): Promise<CleanupResult> {
    const project = await resolveProject(this.provider, configuredProjectId);
    const fieldFormat = (await this.isTasksPluginEnabled()) ? await this.readFieldFormat() : undefined;
    const scope: RunScope = {
      project,
      paths: this.filesInScope(),
      providerName: this.provider.description.displayName,
      indentation: indentationOf(this.readTabSize()),
      findTrailingFields: fieldFormat === undefined ? NO_TRAILING_FIELDS : trailingFieldsStart,
      fieldFormat,
      scannedBlockIds: new Set(),
      removedTaskIds: new Set(),
      deletionTag: this.readDeletionTag(),
      approvedTaskIds,
      pendingRelocations: [],
      outcomes: [],
    };

    logRunStart(scope, this.describeScope());
    this.duplicates.startRun();
    await runThenCommit(() => this.syncScope(scope), () => this.commitRun(scope));

    const outcome = mergeOutcomes(scope.outcomes, project.resolution);

    return {
      outcome: { ...outcome, filesScanned: scope.paths.length, linkedTasks: this.links.size },
      removedTaskIds: scope.removedTaskIds,
      pendingRemovals: this.orphanHousekeeping.pendingRemovals(project.tasks),
    };
  }

  /**
   * A note that fails to sync — a vault error, or a provider call failing partway through it — does
   * not stop the run: `runFilePass` reports its own failure and still hands back whatever it got
   * done, so every other note keeps being synced and the missing-line and orphan sweeps still run
   * against everything that succeeded.
   */
  private async syncScope(scope: RunScope): Promise<void> {
    for (const path of scope.paths) {
      scope.outcomes.push(await this.runFilePass(scope, path));
    }

    const relocated = await this.crossFileParentSync.run(scope.pendingRelocations, scope.indentation);
    scope.outcomes.push({ ...emptyOutcome(scope.project.resolution), pulled: relocated });

    const context = {
      project: scope.project,
      takenBlockIds: scope.scannedBlockIds,
      removedTaskIds: scope.removedTaskIds,
      approvedTaskIds: scope.approvedTaskIds,
    };
    scope.outcomes.push(await this.missingLineSync.run(context));

    const reminted = await this.copiedLineSync.run(this.duplicates.endRun(), scope.indentation);
    scope.outcomes.push({ ...emptyOutcome(scope.project.resolution), ...reminted });
  }

  /**
   * Links are saved before housekeeping, since an unsaved link would get its task created a second
   * time. What the housekeeping marked or removed is saved right after it, even if it failed partway: a
   * mark lost in a restart would have its task wait all over again, and a link still naming a removed
   * task would cost a returning line its place in the note.
   */
  private async commitRun(scope: RunScope): Promise<void> {
    this.creationGrace.sweep();
    await this.saveLinks();
    const saved = this.housekeepingState();

    await runThenCommit(
      async () => {
        scope.outcomes.push(await this.orphanHousekeeping.run(scope));
      },
      async () => {
        if (this.housekeepingState() !== saved) {
          await this.saveLinks();
        }
      },
    );
  }

  /** Everything the housekeeping may change; the only thing it does to links is drop some. */
  private housekeepingState(): string {
    return JSON.stringify([this.links.size, this.orphans.toStored()]);
  }

  /**
   * One file's whole pass: sync every line, pull remote-only children, then commit its own edits.
   * A failure anywhere in this — reading the note, or a provider call partway through syncing it —
   * is reported rather than thrown, so this still hands back whatever the pass got done and the
   * caller can move on to the next file.
   */
  private async runFilePass(scope: RunScope, path: string): Promise<SyncOutcome> {
    const snapshot = await this.readNote(scope, path);

    if (snapshot === undefined) {
      return emptyOutcome(scope.project.resolution);
    }

    const pass = createSyncPass(scope.project, snapshot, path, scope);
    await this.syncAndCommit(scope, path, pass);

    logger.debug('Note synced', { path, outcome: pass.outcome });
    return pass.outcome;
  }

  private async readNote(scope: RunScope, path: string): Promise<NoteSnapshot | undefined> {
    const note = this.noteFor(path);

    try {
      const [content, modifiedAt] = await Promise.all([note.read(), note.lastModified()]);
      return { content, modifiedAt };
    } catch (error) {
      this.noteFailures.report(path, error, scope.scannedBlockIds);
      return undefined;
    }
  }

  private async syncAndCommit(scope: RunScope, path: string, pass: SyncPass): Promise<void> {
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

  /** Lets a later run tell which file a linked line lived in, even one that cannot be read then. */
  private recordLastKnownFile(pass: SyncPass, path: string): void {
    for (const blockId of pass.blockIdByLineNumber.values()) {
      const link = this.links.get(blockId);

      if (link !== undefined && link.lastKnownFilePath !== path) {
        this.links.set({ ...link, lastKnownFilePath: path });
      }
    }
  }

  private async syncEveryLine(pass: SyncPass, note: SourceNote): Promise<void> {
    for (let lineNumber = 0; lineNumber < pass.lines.length; lineNumber += 1) {
      await this.syncLine(pass, lineNumber, note);
    }
  }

  private async syncLine(pass: SyncPass, lineNumber: number, note: SourceNote): Promise<void> {
    const original = pass.lines[lineNumber];
    const task = pass.taskLineNumbers.has(lineNumber) ? parseTaskLine(original, pass.findTrailingFields) : undefined;

    if (task === undefined || task.title.length === 0 || !this.isTagInScope(task)) {
      return;
    }

    if (task.blockId === undefined && isDone(task)) {
      return;
    }

    if (task.blockId !== undefined) {
      if (this.duplicates.noteOccurrence(task.blockId, pass.path, lineNumber) === 'copy') {
        logger.debug('Skipping a task line whose block id another line already carries', {
          blockId: task.blockId,
          path: pass.path,
        });
        return;
      }

      pass.blockIdByLineNumber.set(lineNumber, task.blockId);
    }

    const line: LineUnderSync = { pass, lineNumber, original, task };
    const link = task.blockId === undefined ? undefined : this.links.get(task.blockId);

    if (link === undefined) {
      await this.createOrRelink(line, note);
      return;
    }

    await this.syncAgainstLink({ line, link });
  }

  private async createOrRelink(line: LineUnderSync, note: SourceNote): Promise<void> {
    const relinked = this.lineLinker.relinkIfAlreadyAnchored(line);

    if (relinked !== undefined) {
      await this.syncAgainstLink(relinked);
      return;
    }

    const { blockId } = line.task;

    if (blockId !== undefined && !line.pass.lostWithParent.has(blockId) && this.creationGrace.isPending(blockId)) {
      logger.debug('New line waiting out the creation grace period', { blockId });
      return;
    }

    await this.lineLinker.create(line, note);
  }

  private async syncAgainstLink(linked: LinkedLine): Promise<void> {
    const remoteTask = linked.line.pass.remoteTasks.get(linked.link.providerTaskId);

    if (remoteTask === undefined) {
      await this.syncAgainstMissingRemoteTask(linked);
      return;
    }

    await this.restoreAndSync(linked, remoteTask);
  }

  /**
   * Todoist's active list excludes a completed task exactly as it excludes a deleted one, so
   * absence is ambiguous and costs a direct lookup before anything destructive happens — unless
   * both sides were already completed and the line still is, which leaves nothing to sync.
   */
  private async syncAgainstMissingRemoteTask(linked: LinkedLine): Promise<void> {
    const { line, link } = linked;

    if (link.lastSyncedDone === true && isDone(line.task)) {
      logger.debug('Skipping the lookup of a task completed on both sides', linkIds(link));
      return;
    }

    const found = await this.provider.getTask(link.providerTaskId);

    if (found !== undefined) {
      await this.syncAgainstTaskFoundElsewhere(linked, found);
      return;
    }

    if (this.lineSync.hasLocalEdit(linked)) {
      await this.recreateWithSubTasks(linked);
      return;
    }

    logger.info(`Removing the line of a task deleted in ${line.pass.providerName}`, linkIds(link));
    recordRemoval(line);
    this.links.delete(link.blockId);
    line.pass.outcome.removedLine += 1;
  }

  /**
   * Todoist deletes sub-tasks along with their parent, so the ones of a line that is kept are created
   * again too. Their links are dropped at once: should the pass fail before it reaches them, they are
   * lines without a task by then, rather than lines whose task was deleted.
   */
  private async recreateWithSubTasks(linked: LinkedLine): Promise<void> {
    const { pass } = linked.line;
    const lost = await this.deletedSubTasksOf(linked.line);

    await this.lineLinker.recreate(linked);

    for (const link of lost) {
      this.links.delete(link.blockId);
      pass.lostWithParent.add(link.blockId);
      logger.debug('A sub-task was deleted with its parent; creating it again', linkIds(link));
    }
  }

  /** Checked sub-tasks stay as they are, and one Todoist still has was not deleted at all. */
  private async deletedSubTasksOf(line: LineUnderSync): Promise<TaskLink[]> {
    const deleted: TaskLink[] = [];

    for (const link of openLinksBelow(line, this.links)) {
      const isActive = line.pass.remoteTasks.has(link.providerTaskId);

      if (!isActive && (await this.provider.getTask(link.providerTaskId)) === undefined) {
        deleted.push(link);
      }
    }

    return deleted;
  }

  /**
   * A task the active-list fetch didn't return but a direct lookup still finds — completed, moved
   * to another project, or both — still carries this plugin's block id, so it keeps syncing exactly
   * like a task found in the configured project.
   */
  private async syncAgainstTaskFoundElsewhere(linked: LinkedLine, found: ProviderTask): Promise<void> {
    await this.restoreAndSync(linked, found);
  }

  /** The mark comes off first, so nothing of it can be taken for an edit made in the provider. */
  private async restoreAndSync(linked: LinkedLine, remoteTask: ProviderTask): Promise<void> {
    const { line, link } = linked;
    const restored = await this.orphanHousekeeping.restore(remoteTask, link.blockId, line.pass.outcome);

    await this.lineSync.syncEveryField(linked, restored);
  }
}

/** A copied line is left out: its block id, and so the link, belongs to the line it was copied from. */
function openLinksBelow({ pass, lineNumber }: LineUnderSync, links: TaskLinkStore): TaskLink[] {
  const { endLineExclusive } = subtreeSpan(pass.lines, lineNumber, pass.indentation);
  const found: TaskLink[] = [];

  for (const [blockId, position] of pass.lineNumberByBlockId) {
    const link = links.get(blockId);
    const isBelow = position > lineNumber && position < endLineExclusive;
    const isOwnLine = (link?.lastKnownFilePath ?? pass.path) === pass.path;
    const task = parseTaskLine(pass.lines[position]);

    if (link !== undefined && isBelow && isOwnLine && task !== undefined && !isDone(task)) {
      found.push(link);
    }
  }

  return found;
}

/** Resolves to how many edits were left unwritten because their lines changed while the pass ran. */
async function writeCollectedEdits(note: SourceNote, pass: SyncPass): Promise<number> {
  const edits = collectedEdits(pass);

  return hasAnyEdit(edits) ? note.applyEdits(edits, pass.indentation) : 0;
}

function logRunStart(scope: RunScope, settings: ScopeDescription): void {
  logger.debug('Sync run started', {
    projectId: scope.project.id,
    projectResolution: scope.project.resolution.kind,
    remoteTasks: scope.project.tasks.length,
    notesInScope: scope.paths.length,
    tasksPluginEnabled: scope.fieldFormat !== undefined,
    ...settings,
  });
}
