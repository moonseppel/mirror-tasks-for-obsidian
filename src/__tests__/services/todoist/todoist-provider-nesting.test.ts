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

describe('TodoistProvider creating a task nested under a completed parent', () => {
  function providerOver(api: Partial<TodoistApiClient>): TodoistProvider {
    return new TodoistProvider(api as TodoistApiClient);
  }

  it('never looks the parent up when the task has none', async () => {
    const getTask = jest.fn();
    const provider = providerOver({
      getTask,
      createTask: (task: NewTodoistTask) => Promise.resolve(todoistTask({ content: task.content })),
    });

    await provider.createTask({ title: 'Buy milk', projectId: 'p1', isCompleted: false });

    expect(getTask).not.toHaveBeenCalled();
  });

  it('creates a checked task under an open parent in one call, then completes it', async () => {
    const completed: string[] = [];
    const created: Array<string | undefined> = [];
    const provider = providerOver({
      getTask: () => Promise.resolve(todoistTask({ id: 'parent-1', isCompleted: false })),
      createTask: (task: NewTodoistTask) => {
        created.push(task.parentId);
        return Promise.resolve(todoistTask({ id: 'child-1', content: task.content, parentId: task.parentId }));
      },
      completeTask: (id: string) => {
        completed.push(id);
        return Promise.resolve();
      },
    });

    const result = await provider.createTask({
      title: 'Buy milk',
      projectId: 'p1',
      parentId: 'parent-1',
      isCompleted: true,
    });

    expect(created).toEqual(['parent-1']);
    expect(completed).toEqual(['child-1']);
    expect(result).toMatchObject({ parentId: 'parent-1', isCompleted: true });
  });

  it('creates a checked task under a completed parent top-level, completes it, then moves it under the parent', async () => {
    const calls: string[] = [];
    const provider = providerOver({
      getTask: () => Promise.resolve(todoistTask({ id: 'parent-1', isCompleted: true })),
      createTask: (task: NewTodoistTask) => {
        calls.push(`create:${task.parentId ?? 'none'}`);
        return Promise.resolve(todoistTask({ id: 'child-1', content: task.content, parentId: task.parentId }));
      },
      completeTask: (id: string) => {
        calls.push(`complete:${id}`);
        return Promise.resolve();
      },
      moveTask: (id: string, parentId: string | undefined) => {
        calls.push(`move:${id}:${parentId}`);
        return Promise.resolve(todoistTask({ id, isCompleted: true, parentId }));
      },
    });

    const result = await provider.createTask({
      title: 'Buy milk',
      projectId: 'p1',
      parentId: 'parent-1',
      isCompleted: true,
    });

    expect(calls).toEqual(['create:none', 'complete:child-1', 'move:child-1:parent-1']);
    expect(result).toMatchObject({ parentId: 'parent-1', isCompleted: true });
  });

  it('returns the task as it stands, warning rather than throwing, when completing it after creation fails', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const provider = providerOver({
      getTask: () => Promise.resolve(todoistTask({ id: 'parent-1', isCompleted: false })),
      createTask: (task: NewTodoistTask) => Promise.resolve(todoistTask({ id: 'child-1', content: task.content })),
      completeTask: () => Promise.reject(new Error('offline')),
    });

    const result = await provider.createTask({
      title: 'Buy milk',
      projectId: 'p1',
      parentId: 'parent-1',
      isCompleted: true,
    });

    expect(result).toMatchObject({ id: 'child-1', isCompleted: false });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('returns the completed task as it stands, warning rather than throwing, when the move under the completed parent fails', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const provider = providerOver({
      getTask: () => Promise.resolve(todoistTask({ id: 'parent-1', isCompleted: true })),
      createTask: (task: NewTodoistTask) => Promise.resolve(todoistTask({ id: 'child-1', content: task.content })),
      completeTask: () => Promise.resolve(),
      moveTask: () => Promise.reject(new Error('offline')),
    });

    const result = await provider.createTask({
      title: 'Buy milk',
      projectId: 'p1',
      parentId: 'parent-1',
      isCompleted: true,
    });

    expect(result).toMatchObject({ id: 'child-1', isCompleted: true, parentId: undefined });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('creates nothing at all for an open task under a completed parent, noting it there instead', async () => {
    const createTask = jest.fn();
    const updated: Array<[string, string]> = [];
    const provider = providerOver({
      getTask: () => Promise.resolve(todoistTask({ id: 'parent-1', isCompleted: true, description: 'Notes' })),
      createTask,
      updateTaskDescription: (id: string, description: string) => {
        updated.push([id, description]);
        return Promise.resolve(todoistTask({ id, description }));
      },
    });

    const result = await provider.createTask({
      title: 'Buy milk',
      projectId: 'p1',
      parentId: 'parent-1',
      isCompleted: false,
    });

    expect(result).toBeUndefined();
    expect(createTask).not.toHaveBeenCalled();
    expect(updated).toEqual([
      [
        'parent-1',
        'Notes\nMirror Tasks tried to add a child to this task, but that is not supported by Todoist once the ' +
          'parent is completed. Reopening will allow the child to be synced in the next run. Child task title: ' +
          'Buy milk',
      ],
    ]);
  });

  it('removes a stale notice once the same child creates normally under a reopened parent', async () => {
    const notice =
      'Mirror Tasks tried to add a child to this task, but that is not supported by Todoist once the parent is ' +
      'completed. Reopening will allow the child to be synced in the next run. Child task title: Buy milk';
    const updated: Array<[string, string]> = [];
    const provider = providerOver({
      getTask: () => Promise.resolve(todoistTask({ id: 'parent-1', isCompleted: false, description: `Notes\n${notice}` })),
      createTask: (task: NewTodoistTask) => Promise.resolve(todoistTask({ id: 'child-1', content: task.content, parentId: task.parentId })),
      updateTaskDescription: (id: string, description: string) => {
        updated.push([id, description]);
        return Promise.resolve(todoistTask({ id, description }));
      },
    });

    const result = await provider.createTask({
      title: 'Buy milk',
      projectId: 'p1',
      parentId: 'parent-1',
      isCompleted: false,
    });

    expect(result).toMatchObject({ id: 'child-1', parentId: 'parent-1' });
    expect(updated).toEqual([['parent-1', 'Notes']]);
  });
});

describe('TodoistProvider reparenting a task onto a completed parent', () => {
  function providerOver(api: Partial<TodoistApiClient>): TodoistProvider {
    return new TodoistProvider(api as TodoistApiClient);
  }

  it('resolves to true and clears any stale notice once an open task lands under an open parent', async () => {
    const updated: Array<[string, string]> = [];
    const provider = providerOver({
      moveTask: (id: string, parentId: string | undefined) => Promise.resolve(todoistTask({ id, parentId })),
      getTask: () =>
        Promise.resolve(
          todoistTask({
            id: 'parent-1',
            isCompleted: false,
            description:
              'Notes\nMirror Tasks tried to add a child to this task, but that is not supported by Todoist once ' +
              'the parent is completed. Reopening will allow the child to be synced in the next run. Child task ' +
              'title: Buy milk',
          }),
        ),
      updateTaskDescription: (id: string, description: string) => {
        updated.push([id, description]);
        return Promise.resolve(todoistTask({ id, description }));
      },
    });

    const landed = await provider.reparentTask('child-1', 'parent-1', 'p1');

    expect(landed).toBe(true);
    expect(updated).toEqual([['parent-1', 'Notes']]);
  });

  it('resolves to false and notes the parent when the move under a completed parent is refused', async () => {
    const updated: Array<[string, string]> = [];
    const provider = providerOver({
      // Todoist answers OK but silently ignores the parent for an open task.
      moveTask: (id: string) => Promise.resolve(todoistTask({ id, content: 'Buy milk', parentId: undefined })),
      getTask: () => Promise.resolve(todoistTask({ id: 'parent-1', isCompleted: true, description: 'Notes' })),
      updateTaskDescription: (id: string, description: string) => {
        updated.push([id, description]);
        return Promise.resolve(todoistTask({ id, description }));
      },
    });

    const landed = await provider.reparentTask('child-1', 'parent-1', 'p1');

    expect(landed).toBe(false);
    expect(updated).toEqual([
      [
        'parent-1',
        'Notes\nMirror Tasks tried to add a child to this task, but that is not supported by Todoist once the ' +
          'parent is completed. Reopening will allow the child to be synced in the next run. Child task title: ' +
          'Buy milk',
      ],
    ]);
  });

  it('always resolves to true when clearing a parent, without looking anything up', async () => {
    const getTask = jest.fn();
    const provider = providerOver({
      getTask,
      moveTask: (id: string) => Promise.resolve(todoistTask({ id })),
    });

    await expect(provider.reparentTask('child-1', undefined, 'p1')).resolves.toBe(true);
    expect(getTask).not.toHaveBeenCalled();
  });
});
