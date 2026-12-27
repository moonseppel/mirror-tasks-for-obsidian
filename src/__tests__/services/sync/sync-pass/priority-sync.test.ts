import { TaskLink, TaskLinkStore } from '../../../../services/sync/sync-state/task-links';
import { NewTask, TaskPriority } from '../../../../services/task-provider';
import { TaskFieldFormat } from '../../../../services/tasks-plugin/tasks-fields';
import { fromApiPriority, toApiPriority } from '../../../../services/todoist/todoist-priority';
import { Logger } from '../../../../utils/logger';
import { FakeNote, PROJECT, TASK_ID, makeSync, projectExists, remoteTasks } from '../../../support/sync-harness';

const TASKS_ENABLED = { isTasksPluginEnabled: (): Promise<boolean> => Promise.resolve(true) };
const DATAVIEW = { ...TASKS_ENABLED, readFieldFormat: (): Promise<TaskFieldFormat> => Promise.resolve('dataview') };
const storedPriority = (priority: TaskPriority): TaskPriority => fromApiPriority(toApiPriority(priority)) ?? priority;

function linked(link: Partial<TaskLink> = {}): TaskLinkStore {
  return new TaskLinkStore([{ blockId: 'mt-a1', providerTaskId: TASK_ID, lastSyncedTitle: 'Buy milk', ...link }]);
}

function remoteWith(priority: TaskPriority | undefined, updatedAt?: number): ReturnType<typeof remoteTasks> {
  return remoteTasks({ id: TASK_ID, title: 'Buy milk', embeddedBlockId: 'mt-a1', priority, updatedAt });
}

describe('TaskSync syncing the priority', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates a task with the priority of its line and agrees on it', async () => {
    const created: NewTask[] = [];
    const note = new FakeNote('- [ ] Buy milk ⏫');
    const links = new TaskLinkStore();
    const createTask = (task: NewTask): Promise<{ id: string; title: string }> => {
      created.push(task);
      return Promise.resolve({ id: TASK_ID, title: task.title });
    };

    await makeSync(note, links, { listTasks: remoteTasks(), listProjects: projectExists, createTask }, TASKS_ENABLED).run(PROJECT);

    expect(created[0].priority).toBe('high');
    expect([...links.values()][0].lastSyncedPriority).toBe('high');
  });

  it.each([
    ['- [ ] Buy milk 🔼 ^mt-a1', 'medium'],
    ['- [ ] Buy milk ^mt-a1', undefined],
  ])('pushes the priority changed in %s', async (line, priority) => {
    const pushed: Array<TaskPriority | undefined> = [];
    const note = new FakeNote(line);
    const links = linked({ lastSyncedPriority: 'high' });
    const updateTaskPriority = async (_id: string, value: TaskPriority | undefined): Promise<void> => {
      pushed.push(value);
    };

    const sync = makeSync(note, links, { listTasks: remoteWith('high'), storedPriority, updateTaskPriority }, TASKS_ENABLED);

    expect(await sync.run(PROJECT)).toMatchObject({ pushed: 1, pulled: 0 });
    expect(pushed).toEqual([priority]);
    expect(links.get('mt-a1')?.lastSyncedPriority).toBe(priority);
    expect(note.content).toBe(line);
  });

  it.each([
    ['- [ ] Buy milk ^mt-a1', undefined, 'high', TASKS_ENABLED, '- [ ] Buy milk ⏫ ^mt-a1'],
    ['- [ ] Buy milk ^mt-a1', undefined, 'high', DATAVIEW, '- [ ] Buy milk [priority:: high] ^mt-a1'],
    ['- [ ] Buy milk 📅 2026-09-20 🔽 #a ^mt-a1', 'low', 'medium', TASKS_ENABLED, '- [ ] Buy milk 📅 2026-09-20 🔼 #a ^mt-a1'],
    ['- [ ] Buy milk 🔽 ^mt-a1', 'low', undefined, TASKS_ENABLED, '- [ ] Buy milk ^mt-a1'],
  ] as const)('pulls into %s, last %s and now %s', async (line, lastSyncedPriority, remote, options, expected) => {
    const note = new FakeNote(line);
    const links = linked({ lastSyncedPriority, lastSyncedTags: line.includes('#a') ? ['a'] : [] });
    const labels = line.includes('#a') ? ['a'] : [];
    const listTasks = remoteTasks({
      id: TASK_ID,
      title: 'Buy milk',
      priority: remote,
      labels,
    });

    expect(await makeSync(note, links, { listTasks, storedPriority }, options).run(PROJECT)).toMatchObject({ pulled: 1 });
    expect(note.content).toBe(expected);
    expect(links.get('mt-a1')?.lastSyncedPriority).toBe(remote);
  });

  it.each([
    ['🔺', 'highest', 'high'],
    ['⏬', 'lowest', 'low'],
  ] as const)('leaves %s alone while Todoist holds the same level', async (symbol, lastSyncedPriority, remote) => {
    const note = new FakeNote(`- [ ] Buy milk ${symbol} ^mt-a1`);
    const sync = makeSync(note, linked({ lastSyncedPriority }), { listTasks: remoteWith(remote), storedPriority }, TASKS_ENABLED);

    expect(await sync.run(PROJECT)).toMatchObject({ pushed: 0, pulled: 0, conflicted: 0 });
    expect(note.saves).toBe(0);
  });

  it('settles a link of 1.0.1 without writing where both sides already agree', async () => {
    const note = new FakeNote('- [ ] Buy milk 🔺 ^mt-a1');
    const links = linked();

    expect(await makeSync(note, links, { listTasks: remoteWith('high'), storedPriority }, TASKS_ENABLED).run(PROJECT)).toMatchObject({
      pushed: 0,
      pulled: 0,
      conflicted: 0,
    });
    expect(note.saves).toBe(0);
    expect(links.get('mt-a1')?.lastSyncedPriority).toBe('high');
  });

  it.each([
    [2000, 'pulled', '- [ ] Buy milk 🔽 ^mt-a1'],
    [500, 'pushed', '- [ ] Buy milk ⏫ ^mt-a1'],
  ])('gives a conflict to the newer side, the task changed at %d being %s', async (updatedAt, counter, expected) => {
    const note = new FakeNote('- [ ] Buy milk ⏫ ^mt-a1');
    note.modifiedAt = 1000;
    const sync = makeSync(
      note,
      linked({ lastSyncedPriority: 'medium' }),
      { listTasks: remoteWith('low', updatedAt), storedPriority, updateTaskPriority: () => Promise.resolve() },
      TASKS_ENABLED,
    );

    expect(await sync.run(PROJECT)).toMatchObject({ conflicted: 1, [counter]: 1 });
    expect(note.content).toBe(expected);
  });

  it('pulls a title and a priority changed together', async () => {
    const note = new FakeNote('- [ ] Buy milk ^mt-a1');
    const listTasks = remoteTasks({ id: TASK_ID, title: 'Buy oat milk', priority: 'high' });

    await makeSync(note, linked(), { listTasks }, TASKS_ENABLED).run(PROJECT);

    expect(note.content).toBe('- [ ] Buy oat milk ⏫ ^mt-a1');
  });

  it('syncs nothing while the Tasks plugin is off', async () => {
    const note = new FakeNote('- [ ] Buy milk ⏫ ^mt-a1');
    const sync = makeSync(note, linked({ lastSyncedTitle: 'Buy milk ⏫' }), {
      listTasks: remoteTasks({ id: TASK_ID, title: 'Buy milk ⏫', priority: 'low' }),
    });

    expect(await sync.run(PROJECT)).toMatchObject({ pushed: 0, pulled: 0, conflicted: 0 });
    expect(note.saves).toBe(0);
  });

  it('pulls the priority of a sub-task added in Todoist once its line is there', async () => {
    const note = new FakeNote('- [ ] Buy milk ^mt-a1');
    const listTasks = remoteTasks(
      { id: TASK_ID, title: 'Buy milk', embeddedBlockId: 'mt-a1' },
      { id: 'child', title: 'Oat', parentId: TASK_ID, priority: 'high' },
    );
    const sync = makeSync(note, linked(), { listTasks }, TASKS_ENABLED);

    await sync.run(PROJECT);
    await sync.run(PROJECT);

    expect(note.content).toMatch(/^- \[ \] Buy milk \^mt-a1\n\t- \[ \] Oat ⏫ \^mt-\S+$/);
  });
});
