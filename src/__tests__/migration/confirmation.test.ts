import * as obsidian from 'obsidian';
import { emptyOutcome } from '../../services/sync/sync-run/sync-outcome';
import { Logger } from '../../utils/logger';
import { CONFIRM_LABEL, EXPLANATION, NOT_NOW_LABEL } from '../../migration/migration-text';
import { FINISHED_MIGRATION, PluginContext, makePlugin } from '../support/plugin-harness';
import { makeTab } from '../support/settings-harness';

const UNCONFIRMED = { relativeTaskSourcePath: 'Tasks.md', projectId: 'p1' };

let open: jest.SpyInstance;
let buttons: Map<string, () => void>;

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(Logger.prototype, 'info').mockImplementation();
  jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  jest.spyOn(Logger.prototype, 'error').mockImplementation();
  open = jest.spyOn(obsidian.Modal.prototype, 'open');
  buttons = recordButtons();
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

function recordButtons(): Map<string, () => void> {
  const recorded = new Map<string, () => void>();
  const labels = new Map<obsidian.ButtonComponent, string>();

  jest.spyOn(obsidian.ButtonComponent.prototype, 'setButtonText').mockImplementation(function (this: obsidian.ButtonComponent, label) {
    labels.set(this, label);
    return this;
  });
  jest.spyOn(obsidian.ButtonComponent.prototype, 'onClick').mockImplementation(function (this: obsidian.ButtonComponent, handler) {
    recorded.set(labels.get(this) ?? '', () => void handler({} as MouseEvent));
    return this;
  });

  return recorded;
}

function press(label: string): void {
  buttons.get(label)?.();
}

async function loadedWith(stored: unknown): Promise<PluginContext & { run: jest.Mock }> {
  const context = makePlugin(() => Promise.resolve({ id: 'u1', displayName: 'Jan' }));
  const run = jest.fn().mockResolvedValue(emptyOutcome({ kind: 'configured' }));

  (context.plugin as unknown as { taskSync: { run: jest.Mock } }).taskSync = { run };
  context.loadData.mockResolvedValue(stored);
  await context.plugin.onload();
  await jest.advanceTimersByTimeAsync(0);

  return { ...context, run };
}

describe('asking for confirmation', () => {
  it('opens a modal explaining why, on every start until it is given', async () => {
    const createEl = jest.spyOn((new obsidian.Modal({} as obsidian.App)).contentEl.constructor.prototype, 'createEl');

    await loadedWith(UNCONFIRMED);

    expect(open).toHaveBeenCalledTimes(1);
    expect(createEl).toHaveBeenCalledWith('p', { text: EXPLANATION });
    expect([...buttons.keys()]).toEqual([CONFIRM_LABEL, NOT_NOW_LABEL]);
  });

  it('opens again when closed without pressing a button', async () => {
    await loadedWith(UNCONFIRMED);

    (open.mock.contexts[0] as obsidian.Modal).close();
    await jest.advanceTimersByTimeAsync(0);

    expect(open).toHaveBeenCalledTimes(2);
  });

  it('is not asked for once data.json records it, on whichever device it was given', async () => {
    const { run } = await loadedWith({ ...UNCONFIRMED, ...FINISHED_MIGRATION });

    expect(open).not.toHaveBeenCalled();
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe('waiting for confirmation', () => {
  it('syncs neither on its own nor on command', async () => {
    const { plugin, run } = await loadedWith(UNCONFIRMED);

    await plugin.syncTasks();

    expect(run).not.toHaveBeenCalled();
  });

  it('goes on after "Not now", without the modal coming back', async () => {
    const { plugin } = await loadedWith(UNCONFIRMED);

    press(NOT_NOW_LABEL);
    await jest.advanceTimersByTimeAsync(0);

    expect(open).toHaveBeenCalledTimes(1);
    expect(plugin.migration.isConfirmed).toBe(false);
  });
});

describe('confirming', () => {
  it('is recorded and starts syncing right away', async () => {
    const { saveData, run } = await loadedWith(UNCONFIRMED);

    press(CONFIRM_LABEL);
    await jest.advanceTimersByTimeAsync(0);

    expect(saveData).toHaveBeenCalledWith(expect.objectContaining({ migrationConfirmed: true }));
    expect(run).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('is offered in the settings tab while it is still missing', () => {
    const { tab, plugin } = makeTab('Tasks.md');
    const confirm = jest.fn().mockResolvedValue(undefined);
    Object.assign(plugin, { migration: { isConfirmed: false, confirm } });

    tab.display();
    press(CONFIRM_LABEL);

    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('is no longer offered in the settings tab afterwards', () => {
    makeTab('Tasks.md').tab.display();

    expect(buttons.has(CONFIRM_LABEL)).toBe(false);
  });
});
