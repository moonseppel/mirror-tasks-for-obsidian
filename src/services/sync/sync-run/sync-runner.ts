import { Logger } from '../../../utils/logger';
import { StatusReporter } from '../../status-reporter';
import { CleanupResult } from '../sync-pass/task-sync';
import { ProjectResolution } from './project-resolver';
import { SyncOutcome } from './sync-outcome';

export interface SyncRunnerDependencies {
  readonly hasFilesInScope: () => boolean;
  readonly sync: () => Promise<SyncOutcome>;
  /** Syncs, deleting the given tasks where they are still up for deletion. */
  readonly syncForCleanup: (approvedTaskIds: ReadonlySet<string>) => Promise<CleanupResult>;
  readonly adoptProject: (resolution: ProjectResolution) => Promise<void>;
  readonly reporter: StatusReporter;
  readonly syncWhenTypingStops: () => void;
  readonly logger: Logger;
}

export type CleanupSync =
  | { readonly kind: 'synced'; readonly result: CleanupResult }
  | { readonly kind: 'no-notes-in-scope' }
  | { readonly kind: 'failed' };

/**
 * Runs one sync at a time. An edit made while a sync is running would otherwise wait for the poll,
 * which can be a day away, so it earns one follow-up pass instead. The plugin's own write raises the
 * same event; rather than telling the two apart, the extra pass is allowed to run and find nothing
 * to do. It writes nothing, so it raises no event of its own and the chain always ends.
 */
export class SyncRunner {
  private readonly hasFilesInScope: () => boolean;
  private readonly sync: () => Promise<SyncOutcome>;
  private readonly syncForCleanup: (approvedTaskIds: ReadonlySet<string>) => Promise<CleanupResult>;
  private readonly adoptProject: (resolution: ProjectResolution) => Promise<void>;
  private readonly reporter: StatusReporter;
  private readonly syncWhenTypingStops: () => void;
  private readonly logger: Logger;
  /** The sync running now, which never rejects. */
  private currentSync: Promise<unknown> | undefined = undefined;
  private changedWhileSyncing = false;
  private reportedNoNotesInScope = false;

  constructor(dependencies: SyncRunnerDependencies) {
    this.hasFilesInScope = dependencies.hasFilesInScope;
    this.sync = dependencies.sync;
    this.syncForCleanup = dependencies.syncForCleanup;
    this.adoptProject = dependencies.adoptProject;
    this.reporter = dependencies.reporter;
    this.syncWhenTypingStops = dependencies.syncWhenTypingStops;
    this.logger = dependencies.logger;
  }

  async run(): Promise<void> {
    if (this.shouldSkip()) {
      return;
    }

    await this.perform(async () => ({ outcome: await this.sync() }));
  }

  /**
   * Waits for a sync already running rather than being skipped, since the user is waiting for it. With
   * no notes in scope nothing is synced at all: every task would look as if its line were gone.
   */
  async runForCleanup(approvedTaskIds: ReadonlySet<string>): Promise<CleanupSync> {
    while (this.currentSync !== undefined) {
      await this.currentSync;
    }

    if (!this.hasFilesInScope()) {
      this.reportNoNotesInScope();
      return { kind: 'no-notes-in-scope' };
    }

    const result = await this.perform(() => this.syncForCleanup(approvedTaskIds));

    return result === undefined ? { kind: 'failed' } : { kind: 'synced', result };
  }

  handleRelevantChange(): void {
    if (this.currentSync !== undefined) {
      this.changedWhileSyncing = true;
      return;
    }

    this.syncWhenTypingStops();
  }

  /** Resolves to nothing when the sync failed, which is reported here. */
  private async perform<T extends { outcome: SyncOutcome }>(sync: () => Promise<T>): Promise<T | undefined> {
    this.changedWhileSyncing = false;
    this.reportedNoNotesInScope = false;

    const running = this.syncAndReport(sync);
    this.currentSync = running;
    const result = await running;
    this.currentSync = undefined;

    this.followUpIfChangedWhileSyncing();
    return result;
  }

  private async syncAndReport<T extends { outcome: SyncOutcome }>(sync: () => Promise<T>): Promise<T | undefined> {
    try {
      const result = await sync();
      await this.adoptProject(result.outcome.projectResolution);
      this.reporter.reportSyncOutcome(result.outcome);
      return result;
    } catch (error) {
      this.reporter.reportSyncFailure(error);
      return undefined;
    }
  }

  private shouldSkip(): boolean {
    if (this.currentSync !== undefined) {
      this.logger.debug('Task sync skipped', 'a sync is already running');
      return true;
    }

    if (!this.hasFilesInScope()) {
      this.reportNoNotesInScope();
      return true;
    }

    return false;
  }

  /** Said once at info, since it holds until the settings change, and only at debug after that. */
  private reportNoNotesInScope(): void {
    if (this.reportedNoNotesInScope) {
      this.logger.debug('Task sync skipped', 'no notes are in scope');
      return;
    }

    this.reportedNoNotesInScope = true;
    this.logger.info('Task sync finished, no changes.');
  }

  private followUpIfChangedWhileSyncing(): void {
    if (!this.changedWhileSyncing) {
      return;
    }

    this.changedWhileSyncing = false;
    this.logger.debug('A note in scope changed while syncing; running another pass');
    this.syncWhenTypingStops();
  }
}
