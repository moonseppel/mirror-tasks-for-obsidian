import { flushPendingWork, locationDesc, makeTab, openSettings, settingRow, testConnection } from './support/settings-harness';

afterEach(() => {
  jest.restoreAllMocks();
});

describe('MirrorTasksSettingTab setting definitions', () => {
  it('describes every row for the settings search', () => {
    const groups = makeTab('').tab.getSettingDefinitions();

    expect(groups.map(({ heading, items }) => [heading, items.map((row) => row.name)])).toEqual([
      [undefined, ['Sync the whole vault', 'Note or folder', 'Tag', 'Ignore file patterns']],
      ['Todoist', ['API token', 'Connection', 'Project', 'Deletion tag']],
      ['Sync', ['Check for changes every', 'Debug mode']],
    ]);
  });

  it('refreshes no projects while Obsidian only indexes the rows', async () => {
    const { tab, refreshKnownProjects } = makeTab('');

    tab.getSettingDefinitions();
    await flushPendingWork();

    expect(refreshKnownProjects).not.toHaveBeenCalled();
  });

  it('refreshes the remembered projects once when the settings are opened', async () => {
    const { tab, refreshKnownProjects } = makeTab('');

    openSettings(tab);
    await flushPendingWork();

    expect(refreshKnownProjects).toHaveBeenCalledTimes(1);
  });

  it('is redrawn through update()', async () => {
    const { tab } = makeTab('');
    const update = openSettings(tab);

    await testConnection(tab);

    expect(update).toHaveBeenCalled();
  });

  it('takes the missing-location warning off the row once the whole vault is synced', () => {
    const { tab, plugin } = makeTab('missing/Note.md');
    openSettings(tab);
    expect(settingRow(tab).hasClass('mirror-tasks-source-missing')).toBe(true);

    plugin.settings.syncWholeVault = true;
    tab.update();

    expect(settingRow(tab).hasClass('mirror-tasks-source-missing')).toBe(false);
    expect(locationDesc(tab)).toContain('Disabled');
  });
});
