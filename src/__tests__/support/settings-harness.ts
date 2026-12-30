import { App, SearchComponent, Setting, TFile } from 'obsidian';
import { DEFAULT_SETTINGS, MirrorTasksSettingTab } from '../../settings';
import { TodoistCredentials } from '../../services/todoist/todoist-credentials';
import type MirrorTasksPlugin from '../../main';
import { ProviderConnection } from '../../services/provider-connection';
import { stubProvider } from './stub-provider';
import { ProviderAccount, ProviderProject } from '../../services/task-provider';
import { TaskProviderError } from '../../services/task-provider-error';

export interface TestEl {
  hasClass(cls: string): boolean;
  dispatch(type: string): void;
}

export function tfile(path: string): TFile {
  const file = new TFile();
  file.path = path;
  file.name = path.split('/').pop() ?? path;
  return file;
}

export interface TabContext {
  tab: MirrorTasksSettingTab;
  plugin: MirrorTasksPlugin;
  saveSettings: jest.Mock;
  connectToTaskProvider: jest.Mock;
  restartSyncSchedule: jest.Mock;
  applyDebugMode: jest.Mock;
  refreshKnownProjects: jest.Mock;
  ensureProjectSelected: jest.Mock;
  knownProjects: ProviderProject[];
  credentials: TodoistCredentials;
  connection: ProviderConnection;
  existingPaths: string[];
}

export function notConfigured(): Promise<ProviderAccount> {
  return Promise.reject(new TaskProviderError('not-configured'));
}

export function makeTab(
  relativeTaskSourcePath: string,
  existingPaths: string[] = [],
  connect: () => Promise<ProviderAccount> = notConfigured,
): TabContext {
  const app = {
    vault: {
      getMarkdownFiles: (): TFile[] => existingPaths.map(tfile),
      getAbstractFileByPath: (path: string): TFile | null =>
        existingPaths.includes(path) ? tfile(path) : null,
    },
  } as unknown as App;

  const saveSettings = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
  const connection = new ProviderConnection(stubProvider({ connect }));
  const connectToTaskProvider = jest.fn().mockImplementation(() => connection.connect());
  const restartSyncSchedule = jest.fn();
  const applyDebugMode = jest.fn();
  const credentials = new TodoistCredentials(app, () => saveSettings());
  const refreshKnownProjects = jest.fn().mockResolvedValue(undefined);
  const ensureProjectSelected = jest.fn().mockResolvedValue(undefined);
  const knownProjects: ProviderProject[] = [];
  const plugin = {
    app,
    settings: { ...DEFAULT_SETTINGS, relativeTaskSourcePath },
    saveSettings,
    connection,
    connectToTaskProvider,
    restartSyncSchedule,
    applyDebugMode,
    refreshKnownProjects,
    ensureProjectSelected,
    knownProjects,
    credentials,
  } as unknown as MirrorTasksPlugin;

  return {
    tab: new MirrorTasksSettingTab(app, plugin),
    plugin,
    saveSettings,
    connectToTaskProvider,
    connection,
    existingPaths,
    restartSyncSchedule,
    applyDebugMode,
    refreshKnownProjects,
    ensureProjectSelected,
    knownProjects,
    credentials,
  };
}

/** Draws every row the way Obsidian does, on the element it already had when `update()` draws it again. */
export function openSettings(tab: MirrorTasksSettingTab): jest.SpyInstance {
  const rows = new Map<string, Setting>();
  const draw = (): void => {
    for (const { name, desc, render } of tab.getSettingDefinitions().flatMap((group) => group.items)) {
      const row = rows.get(name) ?? new Setting(tab.containerEl);
      rows.set(name, row);
      render(row.setName(name).setDesc(desc ?? ''));
    }
  };
  const update = jest.spyOn(tab, 'update').mockImplementation(draw);
  draw();

  return update;
}

export interface TestField {
  setValue(value: string): void;
  getValue(): string;
  leave(): void;
}

/** Opens the settings and answers the project field, known by the default project it has as placeholder. */
export function projectField(tab: MirrorTasksSettingTab): TestField {
  const setPlaceholder = jest.spyOn(SearchComponent.prototype, 'setPlaceholder');
  openSettings(tab);
  const search = setPlaceholder.mock.contexts[
    setPlaceholder.mock.calls.findIndex(([placeholder]) => placeholder === stubProvider().description.defaultProjectName)
  ] as SearchComponent;

  return {
    setValue: (value) => void search.setValue(value),
    getValue: () => search.getValue(),
    leave: () => (search.inputEl as unknown as TestEl).dispatch('blur'),
  };
}

export function flushPendingWork(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

export function spySettingNames(): () => string[] {
  const spy = jest.spyOn(Setting.prototype, 'setName');
  return () => spy.mock.calls.map(([name]) => (typeof name === 'string' ? name : ''));
}

interface SettingInternals {
  description: string;
  settingEl: TestEl;
}

interface SourceScopeInternals {
  locationSetting: SettingInternals;
  locationInputEl: TestEl;
  ignoreSetting: SettingInternals;
  isSourceLocationMissing(): boolean;
  saveIgnorePatterns(value: string): Promise<void>;
}

interface ProviderInternals {
  connectionSetting: SettingInternals;
  reconnect(): Promise<void>;
  handleTestConnection(): Promise<void>;
  handleProjectSelection(project: { id: string; name: string }): Promise<void>;
}

function sourceScopeOf(tab: MirrorTasksSettingTab): SourceScopeInternals {
  return (tab as unknown as { sourceScope: SourceScopeInternals }).sourceScope;
}

function providerSettingsOf(tab: MirrorTasksSettingTab): ProviderInternals {
  return (tab as unknown as { providerSettings: ProviderInternals }).providerSettings;
}

export function locationDesc(tab: MirrorTasksSettingTab): string {
  return sourceScopeOf(tab).locationSetting.description;
}

export function isSourceLocationMissing(tab: MirrorTasksSettingTab): boolean {
  return sourceScopeOf(tab).isSourceLocationMissing();
}

export function settingRow(tab: MirrorTasksSettingTab): TestEl {
  return sourceScopeOf(tab).locationSetting.settingEl;
}

export function locationInput(tab: MirrorTasksSettingTab): TestEl {
  return sourceScopeOf(tab).locationInputEl;
}

export function ignoreDesc(tab: MirrorTasksSettingTab): string {
  return sourceScopeOf(tab).ignoreSetting.description;
}

export function ignoreRow(tab: MirrorTasksSettingTab): TestEl {
  return sourceScopeOf(tab).ignoreSetting.settingEl;
}

export function saveIgnorePatterns(tab: MirrorTasksSettingTab, value: string): Promise<void> {
  return sourceScopeOf(tab).saveIgnorePatterns(value);
}

export function connectionDesc(tab: MirrorTasksSettingTab): string {
  return providerSettingsOf(tab).connectionSetting.description;
}

export function connectionRow(tab: MirrorTasksSettingTab): TestEl {
  return providerSettingsOf(tab).connectionSetting.settingEl;
}

export function reconnect(tab: MirrorTasksSettingTab): Promise<void> {
  return providerSettingsOf(tab).reconnect();
}

export function testConnection(tab: MirrorTasksSettingTab): Promise<void> {
  return providerSettingsOf(tab).handleTestConnection();
}

export function selectProject(tab: MirrorTasksSettingTab, project: { id: string; name: string }): Promise<void> {
  return providerSettingsOf(tab).handleProjectSelection(project);
}

export interface TestFragment {
  textContent: string;
  links: Array<{ text: string; href: string }>;
}

export function tokenDescription(setDesc: jest.SpyInstance): TestFragment {
  const fragment = setDesc.mock.calls
    .map(([description]: unknown[]) => description)
    .find((value) => typeof value !== 'string');

  return fragment as TestFragment;
}
