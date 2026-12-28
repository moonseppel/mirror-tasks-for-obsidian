import { TaskRemovals, promoteChildrenToTopLevel } from '../../../../services/sync/orphans/reparent-children';
import { ProviderTask } from '../../../../services/task-provider';

function task(overrides: Partial<ProviderTask> & { id: string }): ProviderTask {
  return { title: '', isCompleted: false, projectId: 'p1', description: '', labels: [], ...overrides };
}

function removalsIn(tasks: ProviderTask[], removedTaskIds: string[] = []): TaskRemovals {
  return { project: { id: 'p1', tasks }, removedTaskIds: new Set(removedTaskIds) };
}

describe('promoteChildrenToTopLevel', () => {
  it('clears the parent of every direct child of the given task', async () => {
    const reparented: Array<[string, string | undefined, string]> = [];
    const provider = {
      reparentTask: (taskId: string, parentId: string | undefined, projectId: string) => {
        reparented.push([taskId, parentId, projectId]);
        return Promise.resolve(true);
      },
    } as unknown as Parameters<typeof promoteChildrenToTopLevel>[0];

    const tasks = [
      task({ id: 'parent' }),
      task({ id: 'child-1', parentId: 'parent' }),
      task({ id: 'child-2', parentId: 'parent' }),
      task({ id: 'unrelated', parentId: 'someone-else' }),
    ];

    await promoteChildrenToTopLevel(provider, removalsIn(tasks), 'parent');

    expect(reparented).toEqual([
      ['child-1', undefined, 'p1'],
      ['child-2', undefined, 'p1'],
    ]);
  });

  it('does nothing when the task has no children', async () => {
    const reparented: string[] = [];
    const provider = {
      reparentTask: (taskId: string) => {
        reparented.push(taskId);
        return Promise.resolve(true);
      },
    } as unknown as Parameters<typeof promoteChildrenToTopLevel>[0];

    await promoteChildrenToTopLevel(provider, removalsIn([task({ id: 'lonely' })]), 'lonely');

    expect(reparented).toEqual([]);
  });

  it('only reparents direct children, leaving a grandchild to the child it still belongs to', async () => {
    const reparented: string[] = [];
    const provider = {
      reparentTask: (taskId: string) => {
        reparented.push(taskId);
        return Promise.resolve(true);
      },
    } as unknown as Parameters<typeof promoteChildrenToTopLevel>[0];

    const tasks = [
      task({ id: 'parent' }),
      task({ id: 'child', parentId: 'parent' }),
      task({ id: 'grandchild', parentId: 'child' }),
    ];

    await promoteChildrenToTopLevel(provider, removalsIn(tasks), 'parent');

    expect(reparented).toEqual(['child']);
  });
  it('leaves out a child that was already removed in the same run', async () => {
    const reparented: string[] = [];
    const provider = {
      reparentTask: (taskId: string) => {
        reparented.push(taskId);
        return Promise.resolve(true);
      },
    } as unknown as Parameters<typeof promoteChildrenToTopLevel>[0];
    const tasks = [task({ id: 'parent' }), task({ id: 'gone', parentId: 'parent' }), task({ id: 'kept', parentId: 'parent' })];

    await promoteChildrenToTopLevel(provider, removalsIn(tasks, ['gone']), 'parent');

    expect(reparented).toEqual(['kept']);
  });
});
