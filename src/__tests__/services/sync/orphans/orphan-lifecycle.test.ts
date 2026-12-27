import { orphanNoticeDescription } from '../../../../services/sync/orphans/orphan-notice';
import { OrphanTracker } from '../../../../services/sync/orphans/orphan-tracker';
import { TaskLinkStore } from '../../../../services/sync/sync-state/task-links';
import {
  FakeNote,
  PROJECT,
  TASK_ID,
  bareBlockIdDescription,
  makeSync,
  remoteTasks,
} from '../../../support/sync-harness';

import { Logger } from '../../../../utils/logger';

describe('TaskSync orphan lifecycle', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('tracks a task that carries this plugin\'s block id but has no live link to it', async () => {
    const orphans = new OrphanTracker();
    const sync = makeSync(
      new FakeNote(''),
      new TaskLinkStore(),
      { listTasks: remoteTasks({ id: TASK_ID, title: 'Buy milk', embeddedBlockId: 'mt-orphan' }) },
      { orphans },
    );

    await sync.run(PROJECT);

    expect(orphans.get(TASK_ID)).toBeDefined();
  });

  it('never tracks a task whose link legitimately exists', async () => {
    const orphans = new OrphanTracker();
    const links = new TaskLinkStore([
      { blockId: 'mt-a1', providerTaskId: TASK_ID, lastSyncedTitle: 'Buy milk' },
    ]);
    const sync = makeSync(
      new FakeNote('- [ ] Buy milk ^mt-a1'),
      links,
      { listTasks: remoteTasks({ id: TASK_ID, title: 'Buy milk', embeddedBlockId: 'mt-a1' }) },
      { orphans },
    );

    await sync.run(PROJECT);

    expect(orphans.get(TASK_ID)).toBeUndefined();
  });

  it('drops tracking for a task that is no longer orphaned after being re-linked', async () => {
    const orphans = new OrphanTracker();
    orphans.track(TASK_ID, 1_000);
    const links = new TaskLinkStore([
      { blockId: 'mt-a1', providerTaskId: TASK_ID, lastSyncedTitle: 'Buy milk' },
    ]);
    const sync = makeSync(
      new FakeNote('- [ ] Buy milk ^mt-a1'),
      links,
      { listTasks: remoteTasks({ id: TASK_ID, title: 'Buy milk', embeddedBlockId: 'mt-a1' }) },
      { orphans },
    );

    await sync.run(PROJECT);

    expect(orphans.get(TASK_ID)).toBeUndefined();
  });

  it('does not flag an orphan before it has been orphaned for 60 minutes', async () => {
    jest.useFakeTimers();
    const orphans = new OrphanTracker();
    const updateTaskDescription = jest.fn().mockResolvedValue(undefined);
    const sync = makeSync(
      new FakeNote(''),
      new TaskLinkStore(),
      {
        listTasks: remoteTasks({ id: TASK_ID, title: 'Buy milk', embeddedBlockId: 'mt-orphan' }),
        updateTaskDescription,
      },
      { orphans },
    );

    await sync.run(PROJECT);
    jest.advanceTimersByTime(59 * 60_000);
    await sync.run(PROJECT);

    expect(updateTaskDescription).not.toHaveBeenCalled();
    expect(orphans.get(TASK_ID)?.removalDueAt).toBeUndefined();
  });

  it('flags an orphan once it has been orphaned for 60 minutes, recording a removal date', async () => {
    jest.useFakeTimers();
    const orphans = new OrphanTracker();
    const updateTaskDescription = jest.fn().mockResolvedValue(undefined);
    const sync = makeSync(
      new FakeNote(''),
      new TaskLinkStore(),
      {
        listTasks: remoteTasks({ id: TASK_ID, title: 'Buy milk', embeddedBlockId: 'mt-orphan' }),
        updateTaskDescription,
      },
      { orphans },
    );

    await sync.run(PROJECT);
    jest.advanceTimersByTime(60 * 60_000);
    await sync.run(PROJECT);

    expect(updateTaskDescription).toHaveBeenCalledTimes(1);
    const [calledTaskId, description] = updateTaskDescription.mock.calls[0] as [string, string];
    expect(calledTaskId).toBe(TASK_ID);
    expect(description).toContain('^mt-orphan');
    expect(description.toLowerCase()).toContain('orphaned');
    expect(description.toLowerCase()).toContain('removed');

    expect(orphans.get(TASK_ID)?.removalDueAt).toBe(Date.now() + 2 * 24 * 60 * 60_000);
  });

  it('preserves the task\'s existing user-authored description when flagging it as an orphan', async () => {
    jest.useFakeTimers();
    const orphans = new OrphanTracker();
    const updateTaskDescription = jest.fn().mockResolvedValue(undefined);
    const sync = makeSync(
      new FakeNote(''),
      new TaskLinkStore(),
      {
        listTasks: remoteTasks({
          id: TASK_ID,
          title: 'Buy milk',
          embeddedBlockId: 'mt-orphan',
          description: bareBlockIdDescription('mt-orphan', 'Oat milk, not regular'),
        }),
        updateTaskDescription,
      },
      { orphans },
    );

    await sync.run(PROJECT);
    jest.advanceTimersByTime(60 * 60_000);
    await sync.run(PROJECT);

    const [, description] = updateTaskDescription.mock.calls[0] as [string, string];
    expect(description).toContain('Oat milk, not regular');
    expect(description.toLowerCase()).toContain('orphaned');
  });

  it('does nothing when a flagged orphan\'s removal date is still in the future', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(10_000);
    const orphans = new OrphanTracker();
    orphans.track(TASK_ID, 0);
    orphans.flag(TASK_ID, 20_000);
    const removeTask = jest.fn().mockResolvedValue(undefined);
    const sync = makeSync(
      new FakeNote(''),
      new TaskLinkStore(),
      {
        listTasks: remoteTasks({ id: TASK_ID, title: 'Buy milk', embeddedBlockId: 'mt-orphan' }),
        removeTask,
      },
      { orphans },
    );

    await sync.run(PROJECT);

    expect(removeTask).not.toHaveBeenCalled();
    expect(orphans.get(TASK_ID)).toBeDefined();
  });

  it('removes a flagged orphan once its removal date has passed, and clears its tracking', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(20_000);
    const orphans = new OrphanTracker();
    orphans.track(TASK_ID, 0);
    orphans.flag(TASK_ID, 20_000);
    const removeTask = jest.fn().mockResolvedValue(undefined);
    const sync = makeSync(
      new FakeNote(''),
      new TaskLinkStore(),
      {
        listTasks: remoteTasks({ id: TASK_ID, title: 'Buy milk', embeddedBlockId: 'mt-orphan' }),
        removeTask,
      },
      { orphans },
    );

    await sync.run(PROJECT);

    expect(removeTask).toHaveBeenCalledWith(TASK_ID);
    expect(orphans.get(TASK_ID)).toBeUndefined();
  });

  it('un-flags an orphan that becomes properly linked before its removal date, reverting its description', async () => {
    const orphans = new OrphanTracker();
    orphans.track(TASK_ID, 0);
    orphans.flag(TASK_ID, 999_999_999);
    const links = new TaskLinkStore([
      { blockId: 'mt-a1', providerTaskId: TASK_ID, lastSyncedTitle: 'Buy milk' },
    ]);
    const updateTaskDescription = jest.fn().mockResolvedValue(undefined);
    const sync = makeSync(
      new FakeNote('- [ ] Buy milk ^mt-a1'),
      links,
      {
        listTasks: remoteTasks({ id: TASK_ID, title: 'Buy milk', embeddedBlockId: 'mt-a1' }),
        updateTaskDescription,
      },
      { orphans },
    );

    await sync.run(PROJECT);

    expect(updateTaskDescription).toHaveBeenCalledWith(TASK_ID, 'Mirror Tasks ID: ^mt-a1');
    expect(orphans.get(TASK_ID)).toBeUndefined();
  });

  it('restores the task\'s user-authored description when un-flagging it, not just the bare footer', async () => {
    const orphans = new OrphanTracker();
    orphans.track(TASK_ID, 0);
    orphans.flag(TASK_ID, 999_999_999);
    const links = new TaskLinkStore([
      { blockId: 'mt-a1', providerTaskId: TASK_ID, lastSyncedTitle: 'Buy milk' },
    ]);
    const updateTaskDescription = jest.fn().mockResolvedValue(undefined);
    const sync = makeSync(
      new FakeNote('- [ ] Buy milk ^mt-a1'),
      links,
      {
        listTasks: remoteTasks({
          id: TASK_ID,
          title: 'Buy milk',
          embeddedBlockId: 'mt-a1',
          description: orphanNoticeDescription('mt-a1', 999_999_999, 'Oat milk, not regular'),
        }),
        updateTaskDescription,
      },
      { orphans },
    );

    await sync.run(PROJECT);

    expect(updateTaskDescription).toHaveBeenCalledWith(
      TASK_ID,
      bareBlockIdDescription('mt-a1', 'Oat milk, not regular'),
    );
    expect(orphans.get(TASK_ID)).toBeUndefined();
  });

  it('shows one notice, with the new date, on a task marked again after the stored data was lost', async () => {
    jest.useFakeTimers();
    const marked = orphanNoticeDescription('mt-orphan', Date.now(), 'My notes');
    const orphans = new OrphanTracker();
    const updateTaskDescription = jest.fn().mockResolvedValue(undefined);
    const sync = makeSync(
      new FakeNote(''),
      new TaskLinkStore(),
      {
        listTasks: remoteTasks({ id: TASK_ID, title: 'Buy milk', embeddedBlockId: 'mt-orphan', description: marked }),
        updateTaskDescription,
      },
      { orphans },
    );

    await sync.run(PROJECT);
    jest.advanceTimersByTime(60 * 60_000);
    await sync.run(PROJECT);

    const removalDueAt = orphans.get(TASK_ID)?.removalDueAt ?? 0;
    expect(updateTaskDescription).toHaveBeenCalledTimes(1);
    expect(updateTaskDescription).toHaveBeenCalledWith(
      TASK_ID,
      orphanNoticeDescription('mt-orphan', removalDueAt, 'My notes'),
    );
  });

  it('saves what it marked at once, even when marking the next task fails, and nothing on a quiet run', async () => {
    jest.useFakeTimers();
    const orphans = new OrphanTracker();
    const saved: Array<number | undefined> = [];
    const sync = makeSync(
      new FakeNote(''),
      new TaskLinkStore(),
      {
        listTasks: remoteTasks(
          { id: 'first', title: 'Buy milk', embeddedBlockId: 'mt-1' },
          { id: 'second', title: 'Call Sam', embeddedBlockId: 'mt-2' },
        ),
        updateTaskDescription: (id) => (id === 'first' ? Promise.resolve() : Promise.reject(new Error('offline'))),
      },
      { orphans, onSave: () => saved.push(orphans.get('first')?.removalDueAt) },
    );

    await sync.run(PROJECT);
    expect(saved).toHaveLength(2);
    await sync.run(PROJECT);
    expect(saved).toHaveLength(3);

    jest.advanceTimersByTime(60 * 60_000);
    await expect(sync.run(PROJECT)).rejects.toThrow('offline');

    expect(saved.at(-1)).toBe(orphans.get('first')?.removalDueAt);
    expect(saved.at(-1)).toBeDefined();
  });
});
