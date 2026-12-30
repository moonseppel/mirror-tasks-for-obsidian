import { SearchComponent, Setting, ToggleComponent } from 'obsidian';
import { DEFAULT_SETTINGS, MirrorTasksSettingTab } from '../settings';
import { toSettings } from '../stored-data';
import { MAX_SYNC_INTERVAL_MINUTES, SYNC_DISABLED_MINUTES } from '../utils/sync-interval';
import { makeTab, openSettings, selectProject, spySettingNames } from './support/settings-harness';

afterEach(() => {
  jest.restoreAllMocks();
});

describe('MirrorTasksSettingTab sync section', () => {
  it('offers a project row and a sync interval row', () => {
    const names = spySettingNames();
    openSettings(makeTab('').tab);

    expect(names()).toEqual(expect.arrayContaining(['Project', 'Check for changes every']));
  });

  it('says that the project defaults to the Inbox', () => {
    const setDesc = jest.spyOn(Setting.prototype, 'setDesc');
    openSettings(makeTab('').tab);

    expect(setDesc.mock.calls.map(([description]) => description)).toEqual(
      expect.arrayContaining([expect.stringContaining('Defaults to the Inbox')]),
    );
  });

  it('offers the Inbox as the placeholder before a project has been stored', () => {
    const setPlaceholder = jest.spyOn(SearchComponent.prototype, 'setPlaceholder');
    openSettings(makeTab('').tab);

    expect(setPlaceholder.mock.calls.map((call) => String(call[0]))).toContain('Inbox');
  });

  it('gives the project field no change handler, so it can never be emptied', () => {
    const { tab, plugin, saveSettings } = makeTab('');
    plugin.settings.projectId = 'p1';
    plugin.settings.projectName = 'Errands';

    openSettings(tab);

    expect(saveSettings).not.toHaveBeenCalled();
    expect(plugin.settings.projectId).toBe('p1');
  });

  it('shows the stored project name once one is chosen', () => {
    const { tab, plugin } = makeTab('');
    plugin.settings.projectId = 'p1';
    plugin.settings.projectName = 'Errands';
    const setValue = jest.spyOn(SearchComponent.prototype, 'setValue');

    openSettings(tab);

    expect(setValue.mock.calls.map((call) => String(call[0]))).toContain('Errands');
  });

  it('stores both the id and the name when a project is picked', async () => {
    const { tab, plugin, saveSettings } = makeTab('');
    openSettings(tab);

    await selectProject(tab, { id: 'p1', name: 'Errands' });

    expect(plugin.settings.projectId).toBe('p1');
    expect(plugin.settings.projectName).toBe('Errands');
    expect(saveSettings).toHaveBeenCalled();
  });

  it('reschedules the poll when the interval changes', async () => {
    const { tab, plugin, restartSyncSchedule } = makeTab('');
    openSettings(tab);

    await saveInterval(tab, '15');

    expect(plugin.settings.syncIntervalMinutes).toBe(15);
    expect(restartSyncSchedule).toHaveBeenCalledTimes(1);
  });

  it('does not reschedule when the typed interval is unchanged', async () => {
    const { tab, plugin, restartSyncSchedule } = makeTab('');
    openSettings(tab);

    await saveInterval(tab, String(plugin.settings.syncIntervalMinutes));

    expect(restartSyncSchedule).not.toHaveBeenCalled();
  });

  it.each([
    ['0', SYNC_DISABLED_MINUTES],
    ['-5', SYNC_DISABLED_MINUTES],
    ['99999', MAX_SYNC_INTERVAL_MINUTES],
    ['7.6', 8],
  ])('clamps a typed interval of %s to %s', async (typed, expected) => {
    const { tab, plugin } = makeTab('');
    openSettings(tab);

    await saveInterval(tab, typed);

    expect(plugin.settings.syncIntervalMinutes).toBe(expected);
  });

  it('reschedules when the interval is turned off, so the running poll stops', async () => {
    const { tab, plugin, restartSyncSchedule } = makeTab('');
    openSettings(tab);

    await saveInterval(tab, '0');

    expect(plugin.settings.syncIntervalMinutes).toBe(SYNC_DISABLED_MINUTES);
    expect(restartSyncSchedule).toHaveBeenCalledTimes(1);
  });

  it('says that 0 leaves the command as the only way to sync', () => {
    const setDesc = jest.spyOn(Setting.prototype, 'setDesc');
    openSettings(makeTab('').tab);

    expect(setDesc.mock.calls.map(([description]) => description)).toEqual(
      expect.arrayContaining([expect.stringContaining('Set it to 0 to stop syncing automatically')]),
    );
  });

  it.each(['soon', '', '   '])('keeps the previous interval when the field reads %s', async (typed) => {
    const { tab, plugin } = makeTab('');
    openSettings(tab);

    await saveInterval(tab, typed);

    expect(plugin.settings.syncIntervalMinutes).toBe(DEFAULT_SETTINGS.syncIntervalMinutes);
  });
});

function saveInterval(tab: MirrorTasksSettingTab, value: string): Promise<void> {
  return (tab as unknown as { saveSyncInterval(value: string): Promise<void> }).saveSyncInterval(value);
}

describe('MirrorTasksSettingTab debug section', () => {
  it('offers a debug mode row', () => {
    const names = spySettingNames();
    openSettings(makeTab('').tab);

    expect(names()).toContain('Debug mode');
  });

  it('gives the debug row a description', () => {
    const setDesc = jest.spyOn(Setting.prototype, 'setDesc');
    openSettings(makeTab('').tab);

    expect(setDesc.mock.calls.map(([description]) => description)).toEqual(
      expect.arrayContaining([expect.stringContaining('diagnosing')]),
    );
  });

  it('shows the stored choice in the toggle', () => {
    const { tab, plugin } = makeTab('');
    plugin.settings.debugMode = true;
    const setValue = jest.spyOn(ToggleComponent.prototype, 'setValue');

    openSettings(tab);

    expect(setValue).toHaveBeenCalledWith(true);
  });

  it('persists the change', async () => {
    const { tab, plugin, saveSettings } = makeTab('');
    openSettings(tab);

    await (tab as unknown as { saveDebugMode(enabled: boolean): Promise<void> }).saveDebugMode(true);

    expect(saveSettings).toHaveBeenCalledWith();
    expect(plugin.settings.debugMode).toBe(true);
  });

  it('applies the change without waiting for a restart', async () => {
    const { tab, applyDebugMode } = makeTab('');
    openSettings(tab);

    await (tab as unknown as { saveDebugMode(enabled: boolean): Promise<void> }).saveDebugMode(true);

    expect(applyDebugMode).toHaveBeenCalledTimes(1);
  });
});

describe('MirrorTasksSettingTab deletion tag', () => {
  it('is empty by default', () => {
    expect(DEFAULT_SETTINGS.deletionTag).toBe('');
  });

  it('is saved trimmed and without a leading #', async () => {
    const setPlaceholder = jest.spyOn(SearchComponent.prototype, 'setPlaceholder');
    const onChange = jest.spyOn(SearchComponent.prototype, 'onChange');
    const { tab, plugin, saveSettings } = makeTab('');
    openSettings(tab);
    const field: unknown = setPlaceholder.mock.contexts[
      setPlaceholder.mock.calls.findIndex(([placeholder]) => placeholder === 'Example: to-delete')
    ];
    const change = onChange.mock.calls[onChange.mock.contexts.findIndex((context) => context === field)][0];

    await change(' #to-delete ');

    expect(plugin.settings.deletionTag).toBe('to-delete');
    expect(saveSettings).toHaveBeenCalledTimes(1);
  });

  it('accepts no more characters than the provider keeps', () => {
    const setPlaceholder = jest.spyOn(SearchComponent.prototype, 'setPlaceholder');
    const { tab } = makeTab('');
    openSettings(tab);
    const field = setPlaceholder.mock.contexts[
      setPlaceholder.mock.calls.findLastIndex(([placeholder]) => placeholder === 'Example: to-delete')
    ] as SearchComponent;

    expect(field.inputEl.maxLength).toBe(128);
  });

  it.each([
    ['#to-delete ', 'to-delete'],
    [42, ''],
    [undefined, ''],
  ])('is read from stored data %p as %p', (stored, expected) => {
    expect(toSettings({ deletionTag: stored }).deletionTag).toBe(expected);
  });
});
