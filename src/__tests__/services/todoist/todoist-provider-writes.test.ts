import { Logger } from '../../../utils/logger';
import { TodoistApiClient } from '../../../services/todoist/todoist-api-client';
import { NewTodoistTask } from '../../../services/todoist/todoist-payloads';
import { TodoistProvider } from '../../../services/todoist/todoist-provider';
import { todoistTask } from '../../support/todoist-client-harness';

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'info').mockImplementation();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('TodoistProvider changing tasks', () => {
  function providerOver(api: Partial<TodoistApiClient>): TodoistProvider {
    return new TodoistProvider(api as TodoistApiClient);
  }

  it('sends the description on to the API client when creating a task', async () => {
    const created: Array<string | undefined> = [];
    const provider = providerOver({
      createTask: (task: NewTodoistTask) => {
        created.push(task.description);
        return Promise.resolve(todoistTask({ content: task.content, description: task.description ?? '' }));
      },
    });

    await provider.createTask({ title: 'Buy milk', projectId: 'p1', description: '^mt-a1b2c3d4', isCompleted: false });

    expect(created).toEqual(['^mt-a1b2c3d4']);
  });

  it('sends labels on to the API client when creating a task', async () => {
    const created: Array<readonly string[] | undefined> = [];
    const provider = providerOver({
      createTask: (task: NewTodoistTask) => {
        created.push(task.labels);
        return Promise.resolve(todoistTask({ content: task.content, labels: [...(task.labels ?? [])] }));
      },
    });

    await provider.createTask({ title: 'Buy milk', projectId: 'p1', labels: ['errands', 'urgent'], isCompleted: false });

    expect(created).toEqual([['errands', 'urgent']]);
  });

  it('creates a task from a title and a project', async () => {
    const created: Array<[string, string]> = [];
    const provider = providerOver({
      createTask: (task: NewTodoistTask) => {
        created.push([task.content, task.projectId]);
        return Promise.resolve(todoistTask({ content: task.content, projectId: task.projectId }));
      },
    });

    await expect(provider.createTask({ title: 'Buy milk', projectId: 'p1', isCompleted: false })).resolves.toEqual({
      id: 't1',
      title: 'Buy milk',
      isCompleted: false,
      projectId: 'p1',
      description: '',
      labels: [],
    });
    expect(created).toEqual([['Buy milk', 'p1']]);
  });

  it('sends the parent id on to the API client when creating a nested task', async () => {
    const created: Array<string | undefined> = [];
    const provider = providerOver({
      getTask: () => Promise.resolve(todoistTask({ id: 'parent-1', isCompleted: false })),
      createTask: (task: NewTodoistTask) => {
        created.push(task.parentId);
        return Promise.resolve(todoistTask({ content: task.content, parentId: task.parentId }));
      },
    });

    await provider.createTask({ title: 'Buy milk', projectId: 'p1', parentId: 'parent-1', isCompleted: false });

    expect(created).toEqual(['parent-1']);
  });

  it('updates a title without handing the caller the raw response', async () => {
    const provider = providerOver({
      updateTaskContent: (_id: string, content: string) =>
        Promise.resolve({ id: 't1', content, isCompleted: false, projectId: 'p1', description: '', labels: [] }),
    });

    await expect(provider.updateTaskTitle('t1', 'Buy oat milk')).resolves.toBeUndefined();
  });

  it('sends a description update on to the API client', async () => {
    const updated: Array<[string, string]> = [];
    const provider = providerOver({
      getTask: () => Promise.resolve(todoistTask({ id: 't1' })),
      updateTaskDescription: (id: string, description: string) => {
        updated.push([id, description]);
        return Promise.resolve(todoistTask({ id, description }));
      },
    });

    await expect(provider.updateTaskDescription('t1', 'Now orphaned.\n^mt-a1')).resolves.toBeUndefined();
    expect(updated).toEqual([['t1', 'Now orphaned.\n^mt-a1']]);
  });

  it('keeps a child-waiting notice on a description update, carrying it past the overwrite', async () => {
    const updated: Array<[string, string]> = [];
    const notice = 'Mirror Tasks tried to add a child to this task, but that is not supported by Todoist once ' +
      'the parent is completed. Reopening will allow the child to be synced in the next run. Child task title: Child';
    const provider = providerOver({
      getTask: () => Promise.resolve(todoistTask({ id: 't1', description: `Old notes\n${notice}` })),
      updateTaskDescription: (id: string, description: string) => {
        updated.push([id, description]);
        return Promise.resolve(todoistTask({ id, description }));
      },
    });

    await provider.updateTaskDescription('t1', 'New notes');

    expect(updated).toEqual([['t1', `New notes\n${notice}`]]);
  });

  it('sends a labels update on to the API client', async () => {
    const updated: Array<[string, readonly string[]]> = [];
    const provider = providerOver({
      updateTaskLabels: (id: string, labels: readonly string[]) => {
        updated.push([id, labels]);
        return Promise.resolve(todoistTask({ id, labels: [...labels] }));
      },
    });

    await expect(provider.updateTaskLabels('t1', ['errands'])).resolves.toBeUndefined();
    expect(updated).toEqual([['t1', ['errands']]]);
  });

  it('completes a task through the dedicated close action', async () => {
    const closed: string[] = [];
    const provider = providerOver({
      completeTask: (id: string) => {
        closed.push(id);
        return Promise.resolve();
      },
    });

    await expect(provider.completeTask('t1')).resolves.toBeUndefined();
    expect(closed).toEqual(['t1']);
  });

  it('reopens a task through the dedicated reopen action', async () => {
    const reopened: string[] = [];
    const provider = providerOver({
      reopenTask: (id: string) => {
        reopened.push(id);
        return Promise.resolve();
      },
    });

    await expect(provider.reopenTask('t1')).resolves.toBeUndefined();
    expect(reopened).toEqual(['t1']);
  });

  it('reparents a task through the dedicated move action', async () => {
    const moved: Array<[string, string | undefined, string]> = [];
    const provider = providerOver({
      getTask: () => Promise.resolve(todoistTask({ id: 'parent-1' })),
      moveTask: (id: string, parentId: string | undefined, projectId: string) => {
        moved.push([id, parentId, projectId]);
        return Promise.resolve(todoistTask({ id, parentId }));
      },
    });

    await expect(provider.reparentTask('t1', 'parent-1', 'p1')).resolves.toBe(true);
    expect(moved).toEqual([['t1', 'parent-1', 'p1']]);
  });

  it('clears a parent through the same dedicated move action', async () => {
    const moved: Array<string | undefined> = [];
    const provider = providerOver({
      moveTask: (_id: string, parentId: string | undefined) => {
        moved.push(parentId);
        return Promise.resolve(todoistTask({}));
      },
    });

    await expect(provider.reparentTask('t1', undefined, 'p1')).resolves.toBe(true);
    expect(moved).toEqual([undefined]);
  });

  it('removes a task by deleting it, since Todoist offers no trash for tasks', async () => {
    const deleted: string[] = [];
    const provider = providerOver({
      deleteTask: (id: string) => {
        deleted.push(id);
        return Promise.resolve();
      },
    });

    await expect(provider.removeTask('t1')).resolves.toBeUndefined();
    expect(deleted).toEqual(['t1']);
  });
});

describe('TodoistProvider creating a task with Tasks plugin fields', () => {
  const NEW_TASK = { title: 'Water', projectId: 'p1', isCompleted: true, dueDate: '2026-09-20', recurrence: 'every day' };

  function providerOver(api: Partial<TodoistApiClient>): TodoistProvider {
    return new TodoistProvider({
      createTask: (task: NewTodoistTask) =>
        Promise.resolve(todoistTask({ content: task.content, due: { date: task.dueDate ?? '', string: '', lang: 'en', isRecurring: false } })),
      ...api,
    } as TodoistApiClient);
  }

  it('completes a recurring one for good, on the day its line names', async () => {
    const completeTaskForGood = jest.fn(() => Promise.resolve());
    const provider = providerOver({ updateTaskDue: () => Promise.resolve(), completeTaskForGood });

    const created = await provider.createTask({ ...NEW_TASK, completionDate: '2026-09-21' });

    expect(completeTaskForGood).toHaveBeenCalledWith('t1', new Date(2026, 8, 21).toISOString());
    expect(created).toMatchObject({ isCompleted: true, dueDate: '2026-09-20', recurrence: 'every day' });
  });

  it('answers without the recurrence, warning rather than throwing, when adding it fails', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const provider = providerOver({ updateTaskDue: () => Promise.reject(new Error('offline')) });

    const created = await provider.createTask({ ...NEW_TASK, isCompleted: false });

    expect(created).toMatchObject({ id: 't1', dueDate: '2026-09-20' });
    expect(created?.recurrence).toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
