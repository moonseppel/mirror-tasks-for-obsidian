import { App } from 'obsidian';
import { readStoredField } from '../stored-data';
import { Logger } from '../utils/logger';
import { isNonEmptyString } from '../utils/type-guards';
import { announce } from '../views/notices';
import { failureReasonOf } from '../services/task-provider-error';
import { ConfirmMigrationModal } from './confirm-modal';
import { ImportResult, readLegacyData } from './legacy-import';
import { disableLegacyPlugin, isLegacyPluginActive } from './legacy-plugin';
import { COMPLETE_NOTICE, STILL_ACTIVE_NOTICE, disabledNotice } from './migration-text';
import { NoteRewriter } from './note-rewriter';
import { TodoistRewriter } from './todoist-rewriter';

const logger = new Logger('Mirror Tasks:Migration');

export interface MigrationDependencies {
  readonly app: App;
  readonly saveData: (data: unknown) => Promise<void>;
  readonly saveSettings: () => Promise<void>;
  readonly sync: () => Promise<void>;
  readonly linkedTaskIds: () => readonly string[];
  readonly todoist: TodoistRewriter;
  /** Runs when the plugin unloads. */
  readonly onUnload: (cleanUp: () => void) => void;
}

export interface StoredMigration {
  readonly migrationConfirmed: boolean;
  readonly migrationCompleted: boolean;
  /** The linked tasks known to carry nothing of TaskBridge's, so an interrupted migration resumes. */
  readonly migrationCheckedTaskIds: readonly string[];
}

/** Everything the update from TaskBridge needs; the next version drops this whole folder. */
export class Migration {
  private readonly dependencies: MigrationDependencies;
  private importResult: ImportResult = 'has-own-data';
  private confirmed = false;
  private completed = false;
  private checkedTaskIds = new Set<string>();
  private readonly notes: NoteRewriter;
  private reportedFailure: string | undefined;

  constructor(dependencies: MigrationDependencies) {
    this.dependencies = dependencies;
    this.notes = new NoteRewriter(dependencies.app.vault);
  }

  get isConfirmed(): boolean {
    return this.confirmed;
  }

  /** Both plugins syncing the same notes would duplicate or delete tasks. */
  get allowsSyncing(): boolean {
    return this.confirmed && !isLegacyPluginActive(this.dependencies.app);
  }

  /** Loads the settings only once TaskBridge can no longer write its own, then says what became of both. */
  async takeOver(loadSettings: () => Promise<void>): Promise<void> {
    const wasDisabled = await this.disableTaskBridge();
    await loadSettings();

    if (wasDisabled) {
      announce(disabledNotice(this.importResult));
    }

    this.dependencies.app.workspace.onLayoutReady(() => {
      void this.disableLateStarter();
      this.askForConfirmation();
    });
  }

  restore(stored: unknown): void {
    const checkedTaskIds = readStoredField(stored, 'migrationCheckedTaskIds');

    this.confirmed = readStoredField(stored, 'migrationConfirmed') === true;
    this.completed = readStoredField(stored, 'migrationCompleted') === true;
    this.checkedTaskIds = new Set(Array.isArray(checkedTaskIds) ? checkedTaskIds.filter(isNonEmptyString) : []);
  }

  toStored(): StoredMigration {
    return {
      migrationConfirmed: this.confirmed,
      migrationCompleted: this.completed,
      migrationCheckedTaskIds: [...this.checkedTaskIds],
    };
  }

  async confirm(): Promise<void> {
    this.confirmed = true;
    logger.info('The migration from TaskBridge was confirmed');
    await this.dependencies.saveSettings();
    await this.dependencies.sync();
  }

  /** The plugin's own data where it has any, else a copy of TaskBridge's, saved as its own. */
  async importIfMissing(ownData: unknown): Promise<unknown> {
    if (ownData !== null && ownData !== undefined) {
      this.importResult = 'has-own-data';
      return ownData;
    }

    const legacy = await readLegacyData(this.dependencies.app.vault);
    this.importResult = legacy.result;

    if (legacy.data !== undefined) {
      await this.dependencies.saveData(legacy.data);
      logger.info('Imported the settings and task links of TaskBridge');
    }

    return legacy.data;
  }

  /**
   * Rewrites what TaskBridge wrote, once a sync is through with it. A failure is only logged: both
   * spellings are read alike, so nothing depends on when the rest gets rewritten.
   */
  async rewriteAfterSync(projectId: string): Promise<void> {
    const checkedBefore = this.checkedTaskIds.size;
    const completedBefore = this.completed;

    try {
      // Notes are always looked through: a vault-sync tool may still deliver an old one later on.
      const notesAreClean = await this.notes.run();
      const tasksAreClean = this.completed || (await this.rewriteTasks(projectId));

      this.completed ||= notesAreClean && tasksAreClean;
      this.reportedFailure = undefined;
    } catch (error) {
      this.reportFailure(error);
    }

    if (this.completed !== completedBefore || this.checkedTaskIds.size !== checkedBefore) {
      await this.dependencies.saveSettings();
    }

    if (this.completed && !completedBefore) {
      logger.info('The migration from TaskBridge is complete');
      announce(COMPLETE_NOTICE);
    }
  }

  private rewriteTasks(projectId: string): Promise<boolean> {
    return this.dependencies.todoist.run(projectId, this.dependencies.linkedTaskIds(), this.checkedTaskIds);
  }

  private reportFailure(error: unknown): void {
    const reason = failureReasonOf(error);

    if (reason === this.reportedFailure) {
      logger.debug('The migration was interrupted again for the same reason', reason);
      return;
    }

    this.reportedFailure = reason;
    logger.warn('The migration was interrupted; it resumes after the next sync', error);
  }

  private askForConfirmation(): void {
    if (this.confirmed) {
      return;
    }

    const modal = new ConfirmMigrationModal(this.dependencies.app, () => void this.confirm());
    this.dependencies.onUnload(() => modal.dismiss());
    modal.open();
  }

  private async disableLateStarter(): Promise<void> {
    if (await this.disableTaskBridge()) {
      announce(disabledNotice(this.importResult));
    }
  }

  private async disableTaskBridge(): Promise<boolean> {
    try {
      const wasDisabled = await disableLegacyPlugin(this.dependencies.app);

      if (wasDisabled) {
        logger.info('Disabled TaskBridge on this device');
      }

      return wasDisabled;
    } catch (error) {
      logger.error('TaskBridge could not be disabled', error);
      announce(STILL_ACTIVE_NOTICE);
      return false;
    }
  }
}
