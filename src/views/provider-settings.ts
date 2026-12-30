import type { App, Setting } from 'obsidian';
import type MirrorTasksPlugin from '../main';
import { ConnectionStatus } from '../services/provider-connection';
import { ProviderProject } from '../services/task-provider';
import { describeConnectionStatus } from '../utils/connection-status-text';
import { toTagName } from '../utils/tag-name';
import { ProjectSuggest } from './project-suggest';
import { SettingRow, SettingRowGroup } from './setting-rows';
import * as text from './settings-text';

const CONNECTION_FAILED_CLASS = 'mirror-tasks-connection-failed';

/** The rows for the task provider: its own credentials, the connection check, and the project tasks go to. */
export class ProviderSettings {
  private readonly app: App;
  private readonly plugin: MirrorTasksPlugin;
  private readonly redraw: () => void;
  private readonly onShown: () => void;
  private connectionSetting?: Setting;

  constructor(app: App, plugin: MirrorTasksPlugin, redraw: () => void, onShown: () => void) {
    this.app = app;
    this.plugin = plugin;
    this.redraw = redraw;
    this.onShown = onShown;
  }

  rows(): SettingRowGroup {
    return {
      type: 'group',
      heading: this.plugin.connection.providerName,
      items: [
        ...this.plugin.credentials.settingRows({ onCredentialsChanged: () => this.reconnect() }),
        this.connectionRow(),
        this.projectRow(),
        this.deletionTagRow(),
      ],
    };
  }

  private connectionRow(): SettingRow {
    return {
      name: text.CONNECTION_DISPLAY_NAME,
      desc: describeConnectionStatus(this.connectionStatus, this.plugin.connection.description),
      render: (setting) => this.renderConnection(setting),
    };
  }

  private renderConnection(setting: Setting): void {
    const unavailableReason = this.describeWhyTestingIsUnavailable();

    this.connectionSetting = setting.addButton((button) =>
      button
        .setButtonText(text.TEST_CONNECTION_LABEL)
        .setTooltip(unavailableReason)
        .setDisabled(unavailableReason.length > 0)
        .onClick(() => {
          void this.handleTestConnection();
        }),
    );

    this.connectionSetting.settingEl.toggleClass(CONNECTION_FAILED_CLASS, this.connectionStatus.state === 'failed');
  }

  private projectRow(): SettingRow {
    return {
      name: text.PROJECT_DISPLAY_NAME,
      desc: text.projectDescription(this.defaultProjectName),
      render: (setting) => {
        this.renderProject(setting);
        this.onShown();
      },
    };
  }

  private renderProject(setting: Setting): void {
    setting.addSearch((search) => {
      new ProjectSuggest(this.app, search.inputEl, {
        readProjects: () => this.plugin.knownProjects,
        onSelect: (project) => {
          void this.handleProjectSelection(project);
        },
      });
      // No `onChange`: picking a suggestion is the only way to change this, so it can
      // never be left empty and a sync can never stall for want of a project.
      search.setPlaceholder(this.defaultProjectName).setValue(this.plugin.settings.projectName);
      // An emptied or half-typed name would otherwise look like the project in use.
      search.inputEl.addEventListener('blur', () => {
        search.setValue(this.plugin.settings.projectName);
      });
    });
  }

  private async handleProjectSelection(project: ProviderProject): Promise<void> {
    this.plugin.settings.projectId = project.id;
    this.plugin.settings.projectName = project.name;
    await this.plugin.saveSettings();
    this.redraw();
  }

  private deletionTagRow(): SettingRow {
    return {
      name: text.DELETION_TAG_DISPLAY_NAME,
      desc: text.deletionTagDescription(this.plugin.connection.providerName),
      render: (setting) => {
        setting.addText((input) => {
          input
            .setPlaceholder(text.DELETION_TAG_PLACEHOLDER)
            .setValue(this.plugin.settings.deletionTag)
            .onChange((value) => {
              void this.saveDeletionTag(value);
            });

          const { maxLabelLength } = this.plugin.connection.description;

          // A tag the provider cuts off would not be recognized later, and so never be taken off again.
          if (maxLabelLength !== undefined) {
            input.inputEl.maxLength = maxLabelLength;
          }
        });
      },
    };
  }

  private async saveDeletionTag(rawTag: string): Promise<void> {
    const nextTag = toTagName(rawTag);

    if (nextTag === this.plugin.settings.deletionTag) {
      return;
    }

    this.plugin.settings.deletionTag = nextTag;
    await this.plugin.saveSettings();
  }

  private describeWhyTestingIsUnavailable(): string {
    if (this.connectionStatus.state === 'connecting') {
      return text.CONNECTION_BUSY;
    }

    return this.plugin.credentials.describeWhatIsMissing();
  }

  private get defaultProjectName(): string {
    return this.plugin.connection.defaultProjectName;
  }

  private get connectionStatus(): ConnectionStatus {
    return this.plugin.connection.status;
  }

  private async reconnect(): Promise<void> {
    // Refreshed first, so choosing the default below does not ask for the same list twice.
    await this.plugin.refreshKnownProjects();
    await this.plugin.connectToTaskProvider();
    await this.plugin.ensureProjectSelected();
    this.redraw();
  }

  private async handleTestConnection(): Promise<void> {
    const attempt = this.plugin.connectToTaskProvider();
    this.redraw();

    await attempt;
    await this.plugin.refreshKnownProjects();
    await this.plugin.ensureProjectSelected();
    this.redraw();
  }
}
