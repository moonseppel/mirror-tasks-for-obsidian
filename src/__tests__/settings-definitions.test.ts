import * as obsidian from 'obsidian';
import { MirrorTasksSettingTab } from '../settings';
import { flushPendingWork, locationDesc, makeTab, settingRow, testConnection } from './support/settings-harness';

afterEach(() => {
  jest.restoreAllMocks();
});

/** Draws every row on the element it already had, as Obsidian does from 1.13 on. */
function drawnByObsidian(tab: MirrorTasksSettingTab): jest.SpyInstance {
  const rows = new Map<string, obsidian.Setting>();

  jest.spyOn(obsidian, 'requireApiVersion').mockReturnValue(true);
  const draw = (): void => {
    for (const { name, desc, render } of tab.getSettingDefinitions().flatMap((group) => group.items)) {
      const row = rows.get(name) ?? new obsidian.Setting(tab.containerEl);
      rows.set(name, row);
      render(row.setName(name).setDesc(desc ?? ''));
    }
  };
  draw();

  return jest.spyOn(tab, 'update').mockImplementation(draw);
}

describe('MirrorTasksSettingTab on Obsidian 1.13 and later', () => {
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

    drawnByObsidian(tab);
    await flushPendingWork();

    expect(refreshKnownProjects).toHaveBeenCalledTimes(1);
  });

  it('is redrawn through update() rather than display()', async () => {
    const { tab } = makeTab('');
    const display = jest.spyOn(tab, 'display');
    const update = drawnByObsidian(tab);

    await testConnection(tab);

    expect(update).toHaveBeenCalled();
    expect(display).not.toHaveBeenCalled();
  });

  it('takes the missing-location warning off the row once the whole vault is synced', () => {
    const { tab, plugin } = makeTab('missing/Note.md');
    drawnByObsidian(tab);
    expect(settingRow(tab).hasClass('mirror-tasks-source-missing')).toBe(true);

    plugin.settings.syncWholeVault = true;
    tab.update();

    expect(settingRow(tab).hasClass('mirror-tasks-source-missing')).toBe(false);
    expect(locationDesc(tab)).toContain('Disabled');
  });
});
