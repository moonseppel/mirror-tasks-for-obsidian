import { Logger } from '../../../utils/logger';
import { TaskProvider } from '../../task-provider';
import { CopiedLineSync } from '../duplicates/copied-line-sync';
import { CrossFileParentSync } from './cross-file-parent-sync';
import { DuplicateAnchors } from '../duplicates/duplicate-anchors';
import { GracePeriod } from '../sync-state/grace-period';
import { indentationOf } from '../task-format/indentation';
import { MissingLineSync } from './missing-line-sync';
import { OrphanHousekeeping, PendingRemoval } from '../orphans/orphan-housekeeping';
import { OrphanTracker } from '../orphans/orphan-tracker';
import { resolveProject } from '../sync-run/project-resolver';
import { runThenCommit } from '../sync-run/run-then-commit';
import { SourceNote } from '../note-access/source-note';
import { SyncOutcome, emptyOutcome, mergeOutcomes } from '../sync-run/sync-outcome';
import { NoteRunScope, NoteSync } from './note-sync';
import { NO_TRAILING_FIELDS, ParsedTaskLine } from '../task-format/task-line';
import { TaskLineCompleter } from '../../tasks-plugin/task-line-completer';
import { TaskFieldFormat, trailingFieldsStart } from '../../tasks-plugin/tasks-fields';
import { TaskLineSync } from './task-line-sync';
import { TaskLinkStore } from '../sync-state/task-links';

const logger = new Logger('Mirror Tasks:Sync');

/** A vault-sync tool can deliver `data.json` behind the note, so neither an unrecognized nor a copied
 * block id is acted on until it has looked that way for this long. */
const CREATION_GRACE_PERIOD_MS = 60_000;
/** Longer, since a deleted task is gone for good while a line cut from one note may yet be pasted into another. */
const DELETION_GRACE_PERIOD_MS = 5 * 60_000;

export interface TaskSyncDependencies {
  /** Every file path currently in scope, resolved fresh at the start of each run. */
  readonly filesInScope: () => readonly string[];
  readonly noteFor: (path: string) => SourceNote;
  readonly provider: TaskProvider;
  readonly links: TaskLinkStore;
  readonly saveLinks: () => Promise<void>;
  readonly getDeviceTag: () => string;
  readonly orphans: OrphanTracker;
  /** A task line not passing this predicate is skipped entirely, as if it were not there. */
  readonly isTagInScope: (task: ParsedTaskLine) => boolean;
  /** Whether a block id anchors a task line in some non-ignored vault file outside this run's
   *  scanned scope — the signal that tells a task merely moved out of scope from one truly gone. */
  readonly existsOutsideIgnoredFiles: (blockId: string) => Promise<boolean>;
  /** The path of the in-scope file currently anchoring a block id, if any — used to relocate a
   *  task whose remote parent lives in a different note than its own line. */
  readonly locateParentFile: (blockId: string) => Promise<string | undefined>;
  /** The editor's configured tab size, read raw: a changed setting takes effect on the next run. */
  readonly readTabSize: () => unknown;
  /** The settings deciding this run's scope, logged at its start so a bug report shows what applied. */
  readonly describeScope: () => ScopeDescription;
  /** Whether the Tasks plugin is enabled, read afresh every run so enabling or disabling it applies at once. */
  readonly isTasksPluginEnabled: () => Promise<boolean>;
  /** The format the Tasks plugin writes its fields in, read afresh every run while it is enabled. */
  readonly readFieldFormat: () => Promise<TaskFieldFormat>;
  /** The tag a task marked for deletion carries, read afresh every run and empty for none. */
  readonly readDeletionTag: () => string;
  /** Completes a line whose recurrence only the Tasks plugin knows, adding its next occurrence. */
  readonly completeTaskLine: TaskLineCompleter;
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
interface RunScope extends NoteRunScope {
  readonly paths: readonly string[];
  readonly removedTaskIds: Set<string>;
  readonly deletionTag: string;
  readonly approvedTaskIds: ReadonlySet<string>;
  readonly outcomes: SyncOutcome[];
}

export class TaskSync {
  private readonly filesInScope: () => readonly string[];
  private readonly provider: TaskProvider;
  private readonly links: TaskLinkStore;
  private readonly saveLinks: () => Promise<void>;
  private readonly readTabSize: () => unknown;
  private readonly describeScope: () => ScopeDescription;
  private readonly isTasksPluginEnabled: () => Promise<boolean>;
  private readonly readFieldFormat: () => Promise<TaskFieldFormat>;
  private readonly readDeletionTag: () => string;
  private readonly noteSync: NoteSync;
  private readonly missingLineSync: MissingLineSync;
  private readonly crossFileParentSync: CrossFileParentSync;
  private readonly orphans: OrphanTracker;
  private readonly orphanHousekeeping: OrphanHousekeeping;
  private readonly duplicates: DuplicateAnchors;
  private readonly copiedLineSync: CopiedLineSync;
  private readonly creationGrace = new GracePeriod(CREATION_GRACE_PERIOD_MS);

  constructor(dependencies: TaskSyncDependencies) {
    const { noteFor, getDeviceTag } = dependencies;
    this.orphans = dependencies.orphans;
    this.filesInScope = dependencies.filesInScope;
    this.provider = dependencies.provider;
    this.links = dependencies.links;
    this.saveLinks = dependencies.saveLinks;
    this.readTabSize = dependencies.readTabSize;
    this.describeScope = dependencies.describeScope;
    this.isTasksPluginEnabled = dependencies.isTasksPluginEnabled;
    this.readFieldFormat = dependencies.readFieldFormat;
    this.readDeletionTag = dependencies.readDeletionTag;
    this.orphanHousekeeping = new OrphanHousekeeping(this.provider, this.links, this.orphans);
    this.missingLineSync = new MissingLineSync({
      provider: this.provider,
      links: this.links,
      grace: new GracePeriod(DELETION_GRACE_PERIOD_MS),
      existsOutsideIgnoredFiles: dependencies.existsOutsideIgnoredFiles,
      orphanHousekeeping: this.orphanHousekeeping,
    });
    this.crossFileParentSync = new CrossFileParentSync({ links: this.links, noteFor });
    this.duplicates = new DuplicateAnchors(this.links, new GracePeriod(CREATION_GRACE_PERIOD_MS));
    const taskLineSync = new TaskLineSync({
      ...dependencies,
      creationGrace: this.creationGrace,
      duplicates: this.duplicates,
      orphanHousekeeping: this.orphanHousekeeping,
    });
    this.noteSync = new NoteSync({ ...dependencies, taskLineSync });
    this.copiedLineSync = new CopiedLineSync({ noteFor, getDeviceTag });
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
   * not stop the run: `NoteSync` reports its own failure and still hands back whatever it got
   * done, so every other note keeps being synced and the missing-line and orphan sweeps still run
   * against everything that succeeded.
   */
  private async syncScope(scope: RunScope): Promise<void> {
    for (const path of scope.paths) {
      scope.outcomes.push(await this.noteSync.run(scope, path));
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
