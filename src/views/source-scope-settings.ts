import { App, SearchComponent, Setting, TFile, TFolder, normalizePath } from 'obsidian';
import type MirrorTasksPlugin from '../main';
import { matchesIgnorePattern } from '../utils/ignore-pattern';
import { toTagName } from '../utils/tag-name';
import * as text from './settings-text';
import { SettingRow, SettingRowGroup } from './setting-rows';
import { SourceLocationSuggest } from './source-location-suggest';
import { TagSuggest } from './tag-suggest';

const MISSING_ROW_CLASS = 'mirror-tasks-source-missing';
const INVALID_INPUT_CLASS = 'mirror-tasks-source-invalid';
const IGNORE_INEFFECTIVE_CLASS = 'mirror-tasks-ignore-ineffective';

/** The rows deciding which tasks are synced: the whole vault or a note or folder, a tag, and ignore patterns. */
export class SourceScopeSettings {
  private readonly app: App;
  private readonly plugin: MirrorTasksPlugin;
  private readonly redraw: () => void;
  private locationSetting?: Setting;
  private locationInputEl?: HTMLInputElement;
  private ignoreSetting?: Setting;

  constructor(app: App, plugin: MirrorTasksPlugin, redraw: () => void) {
    this.app = app;
    this.plugin = plugin;
    this.redraw = redraw;
  }

  rows(): SettingRowGroup {
    return {
      type: 'group',
      items: [this.wholeVaultRow(), this.sourceLocationRow(), this.sourceTagRow(), this.ignorePatternsRow()],
    };
  }

  private wholeVaultRow(): SettingRow {
    return {
      name: text.WHOLE_VAULT_DISPLAY_NAME,
      desc: text.WHOLE_VAULT_DESC,
      render: (setting) => {
        setting.addToggle((toggle) =>
          toggle.setValue(this.plugin.settings.syncWholeVault).onChange((enabled) => {
            void this.saveWholeVault(enabled);
          }),
        );
      },
    };
  }

  private async saveWholeVault(enabled: boolean): Promise<void> {
    this.plugin.settings.syncWholeVault = enabled;
    await this.plugin.saveSettings();
    this.redraw();
  }

  private sourceLocationRow(): SettingRow {
    const disabled = this.plugin.settings.syncWholeVault;

    return {
      name: text.SOURCE_LOCATION_DISPLAY_NAME,
      desc: disabled ? text.SOURCE_LOCATION_DISABLED_DESC : text.SOURCE_LOCATION_DESC,
      render: (setting) => {
        // From Obsidian 1.13 on a redraw reuses the row, so an earlier warning has to be taken off it.
        setting.settingEl.toggleClass(MISSING_ROW_CLASS, false);
        this.locationSetting = setting.addSearch((search) => this.configureLocationSearch(search));
        this.displayWarningOnMissingLocation();
      },
    };
  }

  private configureLocationSearch(search: SearchComponent): void {
    this.locationInputEl = search.inputEl;
    new SourceLocationSuggest(this.app, search.inputEl, (path) => {
      void this.handleSourceLocationSelection(path);
    });
    search
      .setPlaceholder(text.SOURCE_LOCATION_PLACEHOLDER)
      .setValue(this.plugin.settings.relativeTaskSourcePath)
      .setDisabled(this.plugin.settings.syncWholeVault)
      .onChange((value) => {
        void this.saveSourceLocationPath(value);
      });
    // Attached to the input itself, which every redraw rebuilds, so the listener never outlives it.
    search.inputEl.addEventListener('blur', () => this.displayWarningOnMissingLocation());
  }

  private async handleSourceLocationSelection(path: string): Promise<void> {
    await this.saveSourceLocationPath(path);
    this.redraw();
  }

  private async saveSourceLocationPath(rawPath: string): Promise<void> {
    const trimmed = rawPath.trim();
    const nextPath = trimmed.length > 0 ? normalizePath(trimmed) : '';

    if (nextPath === this.plugin.settings.relativeTaskSourcePath) {
      return;
    }

    this.plugin.settings.relativeTaskSourcePath = nextPath;
    await this.plugin.saveSettings();
  }

  private displayWarningOnMissingLocation(): void {
    if (this.locationSetting === undefined || this.plugin.settings.syncWholeVault) {
      return;
    }

    const missing = this.isSourceLocationMissing();
    const path = this.plugin.settings.relativeTaskSourcePath;

    this.locationSetting.setDesc(missing ? text.missingLocationWarning(path) : text.SOURCE_LOCATION_DESC);
    this.locationSetting.settingEl.toggleClass(MISSING_ROW_CLASS, missing);
    this.locationInputEl?.toggleClass(INVALID_INPUT_CLASS, missing);
  }

  private isSourceLocationMissing(): boolean {
    const path = this.plugin.settings.relativeTaskSourcePath;

    if (path.length === 0) {
      return false;
    }

    const file = this.app.vault.getAbstractFileByPath(path);
    return !(file instanceof TFile) && !(file instanceof TFolder);
  }

  private sourceTagRow(): SettingRow {
    return {
      name: text.SOURCE_TAG_DISPLAY_NAME,
      desc: text.SOURCE_TAG_DESC,
      render: (setting) => {
        setting.addSearch((search) => this.configureTagSearch(search));
      },
    };
  }

  private configureTagSearch(search: SearchComponent): void {
    new TagSuggest(this.app, search.inputEl, (tag) => {
      void this.handleSourceTagSelection(tag);
    });
    search
      .setPlaceholder(text.SOURCE_TAG_PLACEHOLDER)
      .setValue(this.plugin.settings.sourceTag)
      .onChange((value) => {
        void this.saveSourceTag(value);
      });
  }

  private async handleSourceTagSelection(tag: string): Promise<void> {
    await this.saveSourceTag(tag);
    this.redraw();
  }

  private async saveSourceTag(rawTag: string): Promise<void> {
    const nextTag = toTagName(rawTag);

    if (nextTag === this.plugin.settings.sourceTag) {
      return;
    }

    this.plugin.settings.sourceTag = nextTag;
    await this.plugin.saveSettings();
  }

  private ignorePatternsRow(): SettingRow {
    return {
      name: text.IGNORE_PATTERNS_DISPLAY_NAME,
      desc: text.IGNORE_PATTERNS_DESC,
      render: (setting) => {
        this.ignoreSetting = setting.addText((input) =>
          input
            .setPlaceholder(text.IGNORE_PATTERNS_PLACEHOLDER)
            .setValue(this.plugin.settings.ignoreFilePatterns)
            .onChange((value) => {
              void this.saveIgnorePatterns(value);
            }),
        );
        this.displayIgnorePatternsWarning();
      },
    };
  }

  private async saveIgnorePatterns(rawPatterns: string): Promise<void> {
    if (rawPatterns === this.plugin.settings.ignoreFilePatterns) {
      return;
    }

    this.plugin.settings.ignoreFilePatterns = rawPatterns;
    await this.plugin.saveSettings();
    this.displayIgnorePatternsWarning();
  }

  /** An ignore pattern never excludes a note the user explicitly picked as the single source. */
  private displayIgnorePatternsWarning(): void {
    if (this.ignoreSetting === undefined) {
      return;
    }

    const ineffective = this.isIgnorePatternIneffective();
    const warning = ineffective ? ` ${text.IGNORE_PATTERNS_INEFFECTIVE_WARNING}` : '';

    this.ignoreSetting.setDesc(`${text.IGNORE_PATTERNS_DESC}${warning}`);
    this.ignoreSetting.settingEl.toggleClass(IGNORE_INEFFECTIVE_CLASS, ineffective);
  }

  private isIgnorePatternIneffective(): boolean {
    const note = this.selectedSourceNote();

    if (note === undefined || this.plugin.settings.ignoreFilePatterns.trim().length === 0) {
      return false;
    }

    return matchesIgnorePattern(note.name, this.plugin.settings.ignoreFilePatterns);
  }

  /** The selected single note, when the field names one that actually exists as a file. */
  private selectedSourceNote(): TFile | undefined {
    if (this.plugin.settings.syncWholeVault) {
      return undefined;
    }

    const file = this.app.vault.getAbstractFileByPath(this.plugin.settings.relativeTaskSourcePath);
    return file instanceof TFile ? file : undefined;
  }
}
