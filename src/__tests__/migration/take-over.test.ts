import * as obsidian from 'obsidian';
import { Logger } from '../../utils/logger';
import { PluginContext, makePlugin } from '../support/plugin-harness';

const LEGACY_DATA_PATH = '.obsidian/plugins/task-bridge/data.json';
const LEGACY_DATA = {
  relativeTaskSourcePath: 'Tasks.md',
  taskLinks: [{ blockId: 'tb-a1', providerTaskId: 't1', lastSyncedTitle: 'Buy milk' }],
  orphanedTasks: [{ providerTaskId: 't2', firstSeenOrphanedAt: 1 }],
};

let notice: jest.SpyInstance;

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'info').mockImplementation();
  jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  jest.spyOn(Logger.prototype, 'error').mockImplementation();
  notice = jest.spyOn(obsidian, 'Notice').mockImplementation(() => undefined as unknown as obsidian.Notice);
});

afterEach(() => {
  jest.restoreAllMocks();
});

function withLegacyFile({ vault }: PluginContext, content: string): void {
  vault.adapter = { exists: async (path) => path === LEGACY_DATA_PATH, read: async () => content };
}

interface PluginManagerDouble {
  readonly enabledPlugins: Set<string>;
  readonly plugins: Record<string, unknown>;
  readonly disablePluginAndSave: jest.Mock;
}

function withTaskBridgeEnabled({ plugin }: PluginContext): PluginManagerDouble {
  const manager: PluginManagerDouble = {
    enabledPlugins: new Set(['task-bridge', 'mirror-tasks']),
    plugins: { 'task-bridge': {} },
    disablePluginAndSave: jest.fn(async (id: string) => {
      manager.enabledPlugins.delete(id);
      delete manager.plugins[id];
    }),
  };
  (plugin.app as unknown as { plugins: PluginManagerDouble }).plugins = manager;

  return manager;
}

function noticeTexts(): string[] {
  return notice.mock.calls.map(([text]) => String(text));
}

describe('importing TaskBridge\'s data', () => {
  it('takes over its settings, links and orphan tracking', async () => {
    const context = makePlugin();
    context.loadData.mockResolvedValue(null);
    withLegacyFile(context, JSON.stringify(LEGACY_DATA));

    await context.plugin.onload();

    expect(context.plugin.settings.relativeTaskSourcePath).toBe('Tasks.md');
    expect(context.plugin.taskLinks.get('mt-a1')?.providerTaskId).toBe('t1');
    expect(context.plugin.orphanedTasks.get('t2')).toBeDefined();
  });

  it('saves them as its own', async () => {
    const context = makePlugin();
    context.loadData.mockResolvedValue(null);
    withLegacyFile(context, JSON.stringify(LEGACY_DATA));

    await context.plugin.onload();

    expect(context.saveData).toHaveBeenCalledWith(LEGACY_DATA);
  });

  it('imports nothing once it has data of its own', async () => {
    const context = makePlugin();
    context.loadData.mockResolvedValue({ relativeTaskSourcePath: 'Own.md' });
    withLegacyFile(context, JSON.stringify(LEGACY_DATA));

    await context.plugin.onload();

    expect(context.plugin.settings.relativeTaskSourcePath).toBe('Own.md');
    expect(context.plugin.taskLinks.size).toBe(0);
  });

  it.each(['{ broken', '"not an object"'])('starts with defaults where the file reads %s', async (content) => {
    const context = makePlugin();
    context.loadData.mockResolvedValue(null);
    withLegacyFile(context, content);

    await context.plugin.onload();

    expect(context.plugin.settings.relativeTaskSourcePath).toBe('');
    expect(context.addSettingTab).toHaveBeenCalled();
  });
});

describe('disabling TaskBridge', () => {
  it('happens before anything is loaded', async () => {
    const context = makePlugin();
    const { disablePluginAndSave } = withTaskBridgeEnabled(context);

    await context.plugin.onload();

    expect(disablePluginAndSave).toHaveBeenCalledWith('task-bridge');
    expect(disablePluginAndSave.mock.invocationCallOrder[0]).toBeLessThan(context.loadData.mock.invocationCallOrder[0]);
  });

  it('is announced together with a successful import', async () => {
    const context = makePlugin();
    context.loadData.mockResolvedValue(null);
    withTaskBridgeEnabled(context);
    withLegacyFile(context, JSON.stringify(LEGACY_DATA));

    await context.plugin.onload();

    expect(noticeTexts()).toContainEqual(expect.stringMatching(/TaskBridge was disabled.*were imported/));
  });

  it('is announced together with data of its own having kept TaskBridge\'s out', async () => {
    const context = makePlugin();
    context.loadData.mockResolvedValue({ relativeTaskSourcePath: 'Own.md' });
    withTaskBridgeEnabled(context);

    await context.plugin.onload();

    expect(noticeTexts()).toContainEqual(expect.stringMatching(/TaskBridge was disabled.*were not imported/));
  });

  it('is not announced where TaskBridge was not enabled', async () => {
    await makePlugin().plugin.onload();

    expect(noticeTexts()).not.toContainEqual(expect.stringContaining('TaskBridge was disabled'));
  });

  it('is repeated for a TaskBridge that Obsidian still started afterwards', async () => {
    const context = makePlugin();
    const manager = withTaskBridgeEnabled(context);
    let layoutReady = (): void => undefined;
    context.plugin.app.workspace.onLayoutReady = (callback) => {
      layoutReady = callback;
    };
    await context.plugin.onload();

    manager.plugins['task-bridge'] = {};
    layoutReady();

    expect(manager.disablePluginAndSave).toHaveBeenCalledTimes(2);
  });

  it('holds syncing back for as long as TaskBridge is still active', async () => {
    const context = makePlugin();
    withTaskBridgeEnabled(context).disablePluginAndSave.mockResolvedValue(undefined);

    await context.plugin.onload();

    expect(context.plugin.migration.allowsSyncing).toBe(false);
    expect(noticeTexts()).toContainEqual(expect.stringContaining('could not be disabled'));
  });
});
