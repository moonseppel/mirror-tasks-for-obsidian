import { App } from 'obsidian';
import { readStoredField } from '../stored-data';
import { Logger } from '../utils/logger';
import { announce } from '../views/notices';
import { ConfirmMigrationModal } from './confirm-modal';
import { ImportResult, readLegacyData } from './legacy-import';
import { disableLegacyPlugin, isLegacyPluginActive } from './legacy-plugin';
import { STILL_ACTIVE_NOTICE, disabledNotice } from './migration-text';

const logger = new Logger('Mirror Tasks:Migration');

export interface MigrationDependencies {
  readonly app: App;
  readonly saveData: (data: unknown) => Promise<void>;
  readonly saveSettings: () => Promise<void>;
  readonly sync: () => Promise<void>;
  /** Runs when the plugin unloads. */
  readonly onUnload: (cleanUp: () => void) => void;
}

export interface StoredMigration {
  readonly migrationConfirmed: boolean;
}

/** Everything the update from TaskBridge needs; the next version drops this whole folder. */
export class Migration {
  private readonly dependencies: MigrationDependencies;
  private importResult: ImportResult = 'has-own-data';
  private confirmed = false;

  constructor(dependencies: MigrationDependencies) {
    this.dependencies = dependencies;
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
    this.confirmed = readStoredField(stored, 'migrationConfirmed') === true;
  }

  toStored(): StoredMigration {
    return { migrationConfirmed: this.confirmed };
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
