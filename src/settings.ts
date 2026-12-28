import { App, PluginSettingTab, requireApiVersion } from 'obsidian';
import type MirrorTasksPlugin from './main';
import { toSyncIntervalMinutes } from './utils/sync-interval';
import { ProviderSettings } from './views/provider-settings';
import { SettingRow, SettingRowGroup, drawSettingRows } from './views/setting-rows';
import * as text from './views/settings-text';
import { SourceScopeSettings } from './views/source-scope-settings';

export interface MirrorTasksSettings {
  relativeTaskSourcePath: string;
  syncWholeVault: boolean;
  sourceTag: string;
  ignoreFilePatterns: string;
  projectId: string;
  projectName: string;
  /** The tag put on tasks marked for deletion, empty for none. */
  deletionTag: string;
  syncIntervalMinutes: number;
  debugMode: boolean;
  /** Epoch ms of the last "fix this on this device" reminder Notice; 0 means never reminded. */
  lastCredentialReminderAt: number;
}

export const DEFAULT_SETTINGS: MirrorTasksSettings = {
  relativeTaskSourcePath: '',
  syncWholeVault: false,
  sourceTag: '',
  ignoreFilePatterns: '',
  projectId: '',
  projectName: '',
  deletionTag: '',
  syncIntervalMinutes: 5,
  debugMode: false,
  lastCredentialReminderAt: 0,
};

export class MirrorTasksSettingTab extends PluginSettingTab {
  private readonly plugin: MirrorTasksPlugin;
  private readonly sourceScope: SourceScopeSettings;
  private readonly providerSettings: ProviderSettings;
  private isOpen = false;

  constructor(app: App, plugin: MirrorTasksPlugin) {
    super(app, plugin);
    this.plugin = plugin;
    this.sourceScope = new SourceScopeSettings(app, plugin, () => this.redraw());
    this.providerSettings = new ProviderSettings(app, plugin, () => this.redraw(), () => this.refreshProjectsOnOpening());
  }

  getSettingDefinitions(): SettingRowGroup[] {
    return [
      this.sourceScope.rows(),
      this.providerSettings.rows(),
      { type: 'group', heading: text.SYNC_DISPLAY_NAME, items: [this.syncIntervalRow(), this.debugRow()] },
    ];
  }

  /** Called only by Obsidian versions before 1.13, which do not know `getSettingDefinitions()`. */
  display(): void {
    this.containerEl.empty();
    drawSettingRows(this.containerEl, this.getSettingDefinitions());
  }

  hide(): void {
    this.isOpen = false;
  }

  /**
   * From 1.13 on Obsidian draws the rows itself, and only `update()` makes it draw them again. The
   * Community directory's review recognizes the version check only with the version written into it.
   */
  private redraw(): void {
    if (requireApiVersion('1.13.0')) {
      this.update();
    } else {
      this.display();
    }
  }

  /** Opening the settings is one of the three moments the project list is refreshed. */
  private refreshProjectsOnOpening(): void {
    if (!this.isOpen) {
      this.isOpen = true;
      void this.refreshProjects();
    }
  }

  private async refreshProjects(): Promise<void> {
    await this.plugin.refreshKnownProjects();
    this.redraw();
  }

  private syncIntervalRow(): SettingRow {
    return {
      name: text.SYNC_INTERVAL_DISPLAY_NAME,
      desc: text.syncIntervalDescription(this.plugin.connection.providerName),
      render: (setting) => {
        setting.addText((input) =>
          input
            .setPlaceholder(String(DEFAULT_SETTINGS.syncIntervalMinutes))
            .setValue(String(this.plugin.settings.syncIntervalMinutes))
            .onChange((value) => {
              void this.saveSyncInterval(value);
            }),
        );
      },
    };
  }

  private async saveSyncInterval(value: string): Promise<void> {
    const minutes = toSyncIntervalMinutes(value, this.plugin.settings.syncIntervalMinutes);

    if (minutes === this.plugin.settings.syncIntervalMinutes) {
      return;
    }

    this.plugin.settings.syncIntervalMinutes = minutes;
    await this.plugin.saveSettings();
    this.plugin.restartSyncSchedule();
  }

  private debugRow(): SettingRow {
    return {
      name: text.DEBUG_DISPLAY_NAME,
      desc: text.DEBUG_DESC,
      render: (setting) => {
        setting.addToggle((toggle) =>
          toggle
            .setValue(this.plugin.settings.debugMode)
            .onChange((enabled) => {
              void this.saveDebugMode(enabled);
            }),
        );
      },
    };
  }

  private async saveDebugMode(enabled: boolean): Promise<void> {
    this.plugin.settings.debugMode = enabled;
    await this.plugin.saveSettings();
    this.plugin.applyDebugMode();
  }
}
