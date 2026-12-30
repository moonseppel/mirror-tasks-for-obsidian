import {
  TabContext,
  flushPendingWork,
  makeTab,
  openSettings,
  projectField,
  reconnect,
  selectProject,
  testConnection,
} from './support/settings-harness';

afterEach(() => {
  jest.restoreAllMocks();
});

describe('MirrorTasksSettingTab project list', () => {
  it('refreshes the remembered projects when the settings are opened', async () => {
    const { tab, refreshKnownProjects } = makeTab('');

    openSettings(tab);
    await flushPendingWork();

    expect(refreshKnownProjects).toHaveBeenCalledTimes(1);
  });

  it('does not refresh again while the settings stay open', async () => {
    const { tab, refreshKnownProjects } = makeTab('');

    openSettings(tab);
    await flushPendingWork();
    openSettings(tab);
    openSettings(tab);
    await flushPendingWork();

    expect(refreshKnownProjects).toHaveBeenCalledTimes(1);
  });

  it('refreshes again the next time the settings are opened', async () => {
    const { tab, refreshKnownProjects } = makeTab('');

    openSettings(tab);
    await flushPendingWork();
    tab.hide();
    openSettings(tab);
    await flushPendingWork();

    expect(refreshKnownProjects).toHaveBeenCalledTimes(2);
  });

  it('refreshes after the provider reports new credentials', async () => {
    const { tab, refreshKnownProjects } = makeTab('');
    openSettings(tab);
    await flushPendingWork();
    refreshKnownProjects.mockClear();

    await reconnect(tab);

    expect(refreshKnownProjects).toHaveBeenCalledTimes(1);
  });

  it('refreshes when the connection is tested', async () => {
    const { tab, refreshKnownProjects } = makeTab('');
    openSettings(tab);
    await flushPendingWork();
    refreshKnownProjects.mockClear();

    await testConnection(tab);

    expect(refreshKnownProjects).toHaveBeenCalledTimes(1);
  });
});

describe('MirrorTasksSettingTab choosing a default project', () => {
  it('picks a project as soon as credentials arrive, without waiting for a restart', async () => {
    const { tab, ensureProjectSelected } = makeTab('');

    await reconnect(tab);

    expect(ensureProjectSelected).toHaveBeenCalledTimes(1);
  });

  it('refreshes the list before choosing, so the same list is not fetched twice', async () => {
    const { tab, refreshKnownProjects, ensureProjectSelected } = makeTab('');

    await reconnect(tab);

    expect(refreshKnownProjects.mock.invocationCallOrder[0]).toBeLessThan(
      ensureProjectSelected.mock.invocationCallOrder[0],
    );
  });

  it('also picks a project after the connection is tested', async () => {
    const { tab, ensureProjectSelected } = makeTab('');

    await testConnection(tab);

    expect(ensureProjectSelected).toHaveBeenCalledTimes(1);
  });
});

describe('MirrorTasksSettingTab leaving the project field', () => {
  function openWithProject(): TabContext & { field: ReturnType<typeof projectField> } {
    const context = makeTab('');
    Object.assign(context.plugin.settings, { projectId: 'p1', projectName: 'Work' });

    return { ...context, field: projectField(context.tab) };
  }

  it.each([
    ['emptied', ''],
    ['typed into', 'Wor'],
  ])('shows the selected project again when the field was %s', (_how, leftBehind) => {
    const { plugin, saveSettings, field } = openWithProject();

    field.setValue(leftBehind);
    field.leave();

    expect(field.getValue()).toBe('Work');
    expect(plugin.settings).toMatchObject({ projectId: 'p1', projectName: 'Work' });
    expect(saveSettings).not.toHaveBeenCalled();
  });

  it('keeps a project that was just picked', async () => {
    const { tab, plugin, field } = openWithProject();

    field.setValue('Home');
    await selectProject(tab, { id: 'p2', name: 'Home' });
    field.leave();

    expect(field.getValue()).toBe('Home');
    expect(plugin.settings).toMatchObject({ projectId: 'p2', projectName: 'Home' });
  });
});
