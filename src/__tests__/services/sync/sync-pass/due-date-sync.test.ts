import { TaskLink, TaskLinkStore } from '../../../../services/sync/sync-state/task-links';
import { NewTask, ScheduleChange } from '../../../../services/task-provider';
import { Logger } from '../../../../utils/logger';
import { FakeNote, PROJECT, TASK_ID, makeSync, projectExists, remoteTasks } from '../../../support/sync-harness';

const TASKS_ENABLED = { isTasksPluginEnabled: (): Promise<boolean> => Promise.resolve(true) };

function linked(link: Partial<TaskLink> = {}): TaskLinkStore {
  return new TaskLinkStore([{ blockId: 'mt-a1', providerTaskId: TASK_ID, lastSyncedTitle: 'Buy milk', ...link }]);
}

function remoteDue(dueDate: string | undefined, updatedAt?: number): ReturnType<typeof remoteTasks> {
  return remoteTasks({ id: TASK_ID, title: 'Buy milk', embeddedBlockId: 'mt-a1', dueDate, updatedAt });
}

describe('TaskSync syncing the due date', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('creates a task with the due date of its line and agrees on it', async () => {
    const created: NewTask[] = [];
    const links = new TaskLinkStore();
    const createTask = (task: NewTask): Promise<{ id: string; title: string }> => {
      created.push(task);
      return Promise.resolve({ id: TASK_ID, title: task.title });
    };

    await makeSync(new FakeNote('- [ ] Buy milk 📅 2026-09-20'), links, { listTasks: remoteTasks(), listProjects: projectExists, createTask }, TASKS_ENABLED).run(PROJECT);

    expect(created[0].dueDate).toBe('2026-09-20');
    expect([...links.values()][0].lastSyncedDueDate).toBe('2026-09-20');
  });

  it.each([
    ['- [ ] Buy milk 📅 2026-10-01 ^mt-a1', { dueDate: '2026-10-01' }, '2026-10-01'],
    ['- [ ] Buy milk ^mt-a1', { dueDate: null }, undefined],
  ])('pushes the due date changed in %s', async (line, change, agreed) => {
    const pushed: ScheduleChange[] = [];
    const links = linked({ lastSyncedDueDate: '2026-09-20' });
    const updateTaskSchedule = async (_id: string, sent: ScheduleChange): Promise<void> => {
      pushed.push(sent);
    };
    const sync = makeSync(new FakeNote(line), links, { listTasks: remoteDue('2026-09-20'), updateTaskSchedule }, TASKS_ENABLED);

    expect(await sync.run(PROJECT)).toMatchObject({ pushed: 1, pulled: 0 });
    expect(pushed).toEqual([change]);
    expect(links.get('mt-a1')?.lastSyncedDueDate).toBe(agreed);
  });

  it('keeps the old agreement when the push fails, so it is tried again', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const links = linked({ lastSyncedDueDate: '2026-09-20' });
    const updateTaskSchedule = (): Promise<void> => Promise.reject(new Error('offline'));

    await makeSync(new FakeNote('- [ ] Buy milk 📅 2026-10-01 ^mt-a1'), links, { listTasks: remoteDue('2026-09-20'), updateTaskSchedule }, TASKS_ENABLED).run(PROJECT);

    expect(links.get('mt-a1')?.lastSyncedDueDate).toBe('2026-09-20');
  });

  it.each([
    ['- [ ] Buy milk ^mt-a1', undefined, '2026-09-20', '- [ ] Buy milk 📅 2026-09-20 ^mt-a1'],
    ['- [ ] Buy milk 🛫 2026-09-01 📆 2026-09-20 ^mt-a1', '2026-09-20', '2026-10-01', '- [ ] Buy milk 🛫 2026-09-01 📅 2026-10-01 ^mt-a1'],
    ['- [ ] Buy milk 📅 2026-09-20 ^mt-a1', '2026-09-20', undefined, '- [ ] Buy milk ^mt-a1'],
  ])('pulls into %s, last %s and now %s', async (line, lastSyncedDueDate, remote, expected) => {
    const note = new FakeNote(line);
    const sync = makeSync(note, linked({ lastSyncedDueDate }), { listTasks: remoteDue(remote) }, TASKS_ENABLED);

    expect(await sync.run(PROJECT)).toMatchObject({ pulled: 1, pushed: 0 });
    expect(note.content).toBe(expected);
  });

  it('settles a link of 1.0.1 without writing where both sides already agree', async () => {
    const note = new FakeNote('- [ ] Buy milk 📅 2026-09-20 ^mt-a1');
    const links = linked();

    expect(await makeSync(note, links, { listTasks: remoteDue('2026-09-20') }, TASKS_ENABLED).run(PROJECT)).toMatchObject({ pushed: 0, pulled: 0 });
    expect(note.saves).toBe(0);
    expect(links.get('mt-a1')?.lastSyncedDueDate).toBe('2026-09-20');
  });

  it.each([
    [2000, 'pulled', '2026-11-01'],
    [500, 'pushed', '2026-10-01'],
  ])('gives a conflict to the newer side, the task changed at %d being %s', async (updatedAt, counter, dueDate) => {
    const note = new FakeNote('- [ ] Buy milk 📅 2026-10-01 ^mt-a1');
    note.modifiedAt = 1000;
    const provider = { listTasks: remoteDue('2026-11-01', updatedAt), updateTaskSchedule: (): Promise<void> => Promise.resolve() };

    expect(await makeSync(note, linked({ lastSyncedDueDate: '2026-09-20' }), provider, TASKS_ENABLED).run(PROJECT)).toMatchObject({
      conflicted: 1,
      [counter]: 1,
    });
    expect(note.content).toBe(`- [ ] Buy milk 📅 ${dueDate} ^mt-a1`);
  });

  it('leaves a due date that does not exist alone on both sides', async () => {
    const note = new FakeNote('- [ ] Buy milk 📅 2026-02-31 ^mt-a1');
    const sync = makeSync(note, linked({ lastSyncedDueDate: '2026-02-20' }), { listTasks: remoteDue('2026-02-20') }, TASKS_ENABLED);

    expect(await sync.run(PROJECT)).toMatchObject({ pushed: 0, pulled: 0 });
    expect(note.saves).toBe(0);
  });

  it('gives a line restored from its task the due date and priority back', async () => {
    jest.useFakeTimers();
    const note = new FakeNote('Nothing here');
    const links = linked({ lastSyncedDueDate: '2026-09-20', lastSyncedPriority: 'high', lastKnownFilePath: 'Tasks.md' });
    const listTasks = remoteTasks({
      id: TASK_ID,
      title: 'Buy oat milk',
      embeddedBlockId: 'mt-a1',
      updatedAt: 1000,
      dueDate: '2026-09-20',
      priority: 'high',
    });
    const sync = makeSync(note, links, { listTasks }, TASKS_ENABLED);

    await sync.run(PROJECT);
    jest.advanceTimersByTime(60_000);
    await sync.run(PROJECT);
    await sync.run(PROJECT);

    expect(note.content).toBe('Nothing here\n- [ ] Buy oat milk ⏫ 📅 2026-09-20 ^mt-a1');
  });

  it('syncs nothing while the Tasks plugin is off', async () => {
    const note = new FakeNote('- [ ] Buy milk ^mt-a1');

    expect(await makeSync(note, linked(), { listTasks: remoteDue('2026-09-20') }).run(PROJECT)).toMatchObject({ pulled: 0 });
    expect(note.saves).toBe(0);
  });
});
