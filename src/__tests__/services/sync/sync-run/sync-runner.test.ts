import { StatusReporter } from '../../../../services/status-reporter';
import { CleanupResult } from '../../../../services/sync/sync-pass/task-sync';
import { emptyOutcome } from '../../../../services/sync/sync-run/sync-outcome';
import { SyncRunner, SyncRunnerDependencies } from '../../../../services/sync/sync-run/sync-runner';
import { Logger } from '../../../../utils/logger';

const NO_NOTES_IN_SCOPE = 'Task sync finished, no changes.';

const OUTCOME = { ...emptyOutcome({ kind: 'configured' }), filesScanned: 1 };
const RESULT: CleanupResult = { outcome: OUTCOME, removedTaskIds: new Set(), pendingRemovals: [] };

function runnerWhile(hasFilesInScope: () => boolean, overrides: Partial<SyncRunnerDependencies> = {}): SyncRunner {
  const logger = new Logger('test');

  return new SyncRunner({
    hasFilesInScope,
    sync: () => Promise.resolve(OUTCOME),
    syncForCleanup: () => Promise.resolve(RESULT),
    adoptProject: () => Promise.resolve(),
    reporter: new StatusReporter(logger, () => undefined, { get: () => 0, set: () => undefined }),
    syncWhenTypingStops: () => undefined,
    logger,
    ...overrides,
  });
}

describe('SyncRunner while no notes are in scope', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('says so at info only the first time a sync is skipped for it', async () => {
    const info = jest.spyOn(Logger.prototype, 'info').mockImplementation();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
    const runner = runnerWhile(() => false);

    await runner.run();
    await runner.run();

    expect(info.mock.calls.filter(([message]) => message === NO_NOTES_IN_SCOPE)).toHaveLength(1);
  });

  it('says so at info again once notes came into scope and left it', async () => {
    const info = jest.spyOn(Logger.prototype, 'info').mockImplementation();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation();
    let inScope = false;
    const runner = runnerWhile(() => inScope);

    await runner.run();
    inScope = true;
    await runner.run();
    inScope = false;
    await runner.run();

    expect(info.mock.calls.filter(([message]) => message === NO_NOTES_IN_SCOPE)).toHaveLength(2);
  });
});

describe('SyncRunner.runForCleanup', () => {
  beforeEach(() => {
    for (const level of ['info', 'debug', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation();
    }
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('answers what the sync found', async () => {
    const runner = runnerWhile(() => true);

    expect(await runner.runForCleanup(new Set())).toEqual({ kind: 'synced', result: RESULT });
  });

  it('syncs nothing while no notes are in scope', async () => {
    const syncForCleanup = jest.fn();
    const runner = runnerWhile(() => false, { syncForCleanup });

    expect(await runner.runForCleanup(new Set(['t1']))).toEqual({ kind: 'no-notes-in-scope' });
    expect(syncForCleanup).not.toHaveBeenCalled();
  });

  it('answers that the sync failed', async () => {
    const runner = runnerWhile(() => true, { syncForCleanup: () => Promise.reject(new Error('offline')) });

    expect(await runner.runForCleanup(new Set())).toEqual({ kind: 'failed' });
  });

  it('waits for a sync already running', async () => {
    const order: string[] = [];
    let finishSync = (): void => undefined;
    const runner = runnerWhile(() => true, {
      sync: async () => {
        await new Promise<void>((resolve) => (finishSync = resolve));
        order.push('sync');
        return OUTCOME;
      },
      syncForCleanup: () => {
        order.push('cleanup');
        return Promise.resolve(RESULT);
      },
    });

    const running = runner.run();
    const cleanup = runner.runForCleanup(new Set());
    finishSync();
    await Promise.all([running, cleanup]);

    expect(order).toEqual(['sync', 'cleanup']);
  });

  it('runs one at a time however many are waiting', async () => {
    let active = 0;
    let mostActive = 0;
    const syncForCleanup = async (): Promise<CleanupResult> => {
      active += 1;
      mostActive = Math.max(mostActive, active);
      await Promise.resolve();
      active -= 1;
      return RESULT;
    };
    const runner = runnerWhile(() => true, { syncForCleanup });

    await Promise.all([1, 2, 3].map(() => runner.runForCleanup(new Set())));

    expect(mostActive).toBe(1);
  });
});
