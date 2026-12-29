import { PendingRemoval } from '../../../../services/sync/orphans/orphan-housekeeping';
import { emptyOutcome } from '../../../../services/sync/sync-run/sync-outcome';
import { CleanupSync } from '../../../../services/sync/sync-run/sync-runner';
import { TaskCleanup } from '../../../../services/sync/sync-run/task-cleanup';

const MARKED: PendingRemoval = { taskId: 'm1', title: 'Marked' };
const UNMARKED: PendingRemoval = { taskId: 'u1', title: 'Unmarked' };

function synced(pendingRemovals: PendingRemoval[], removed: string[] = []): CleanupSync {
  return {
    kind: 'synced',
    result: { outcome: emptyOutcome({ kind: 'configured' }), pendingRemovals, removedTaskIds: new Set(removed) },
  };
}

interface Cleanup {
  readonly cleanup: TaskCleanup;
  readonly sync: jest.Mock<Promise<CleanupSync>, [ReadonlySet<string>]>;
  readonly confirm: jest.Mock<Promise<boolean>, [readonly PendingRemoval[]]>;
  readonly notices: string[];
}

/** Answers the syncs in turn. */
function cleanupWith(isConfirmed: boolean, ...syncs: CleanupSync[]): Cleanup {
  const answers = [...syncs];
  const sync = jest.fn<Promise<CleanupSync>, [ReadonlySet<string>]>(() => Promise.resolve(answers.shift()!));
  const confirm = jest.fn<Promise<boolean>, [readonly PendingRemoval[]]>(() => Promise.resolve(isConfirmed));
  const notices: string[] = [];
  const cleanup = new TaskCleanup({ sync, confirm, inform: (message) => notices.push(message), providerName: 'Todoist' });

  return { cleanup, sync, confirm, notices };
}

describe('TaskCleanup', () => {
  it('approves nothing before the user was asked', async () => {
    const { cleanup, sync, confirm } = cleanupWith(false, synced([MARKED, UNMARKED]));

    await cleanup.run();

    expect(sync.mock.calls).toEqual([[new Set()]]);
    expect(confirm).toHaveBeenCalledWith([MARKED, UNMARKED]);
  });

  it('has every task it showed deleted, marked or not', async () => {
    const { cleanup, sync } = cleanupWith(true, synced([MARKED, UNMARKED]), synced([], ['m1', 'u1']));

    await cleanup.run();

    expect(sync).toHaveBeenLastCalledWith(new Set(['m1', 'u1']));
  });

  it('says how many tasks were deleted', async () => {
    const { cleanup, notices } = cleanupWith(true, synced([MARKED, UNMARKED]), synced([], ['m1', 'u1', 'other']));

    await cleanup.run();

    expect(notices).toEqual(['deleted 2 tasks from Todoist.']);
  });

  it('says how many tasks were left out for having come back', async () => {
    const { cleanup, notices } = cleanupWith(true, synced([MARKED, UNMARKED]), synced([], ['u1']));

    await cleanup.run();

    expect(notices).toEqual(['deleted 1 task from Todoist. Left out 1 task no longer up for deletion.']);
  });

  it('deletes and says nothing when cancelled', async () => {
    const { cleanup, sync, notices } = cleanupWith(false, synced([MARKED]));

    await cleanup.run();

    expect(sync).toHaveBeenCalledTimes(1);
    expect(notices).toEqual([]);
  });

  it('asks nothing when there is nothing to delete, and says so', async () => {
    const { cleanup, confirm, notices } = cleanupWith(true, synced([]));

    await cleanup.run();

    expect(confirm).not.toHaveBeenCalled();
    expect(notices).toEqual(['there are no orphaned tasks to delete.']);
  });

  it('asks nothing while no notes are in scope, and says so', async () => {
    const { cleanup, confirm, notices } = cleanupWith(true, { kind: 'no-notes-in-scope' });

    await cleanup.run();

    expect(confirm).not.toHaveBeenCalled();
    expect(notices).toEqual([expect.stringContaining('no notes to sync')]);
  });

  it('asks nothing when the first sync failed, and says so', async () => {
    const { cleanup, confirm, notices } = cleanupWith(true, { kind: 'failed' });

    await cleanup.run();

    expect(confirm).not.toHaveBeenCalled();
    expect(notices).toEqual([expect.stringContaining('failed')]);
  });

  it('says so when the sync deleting the tasks failed', async () => {
    const { cleanup, notices } = cleanupWith(true, synced([MARKED]), { kind: 'failed' });

    await cleanup.run();

    expect(notices).toEqual([expect.stringContaining('failed')]);
  });

  it('ignores being run again while the user is still asked', async () => {
    const { cleanup, sync, confirm } = cleanupWith(false, synced([MARKED]), synced([MARKED]));

    await Promise.all([cleanup.run(), cleanup.run()]);
    expect(confirm).toHaveBeenCalledTimes(1);

    await cleanup.run();
    expect(sync).toHaveBeenCalledTimes(2);
  });
});
