import { Logger } from '../../../../utils/logger';
import { CleanupResult } from '../../../../services/sync/sync-pass/task-sync';
import { PROJECT } from '../../../support/sync-harness';
import { DELETION_GRACE_MS, MarkedTaskScenario } from '../../../support/marked-task';

function titles(scenario: MarkedTaskScenario): string[] {
  return [...scenario.todoist.tasks.values()].map((task) => task.content);
}

/** Has the tasks with the given titles deleted, as if the user had been shown and chosen them. */
function removeChosen(scenario: MarkedTaskScenario, ...chosen: string[]): Promise<CleanupResult> {
  const ids = chosen.map((title) => scenario.todoist.titled(title).id);

  return scenario.sync.runForCleanup(PROJECT, new Set(ids));
}

describe('TaskSync.runForCleanup', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  /** One task marked, one whose line was only just deleted, and one still synced. */
  async function oneOfEach(): Promise<MarkedTaskScenario> {
    const scenario = await MarkedTaskScenario.synced('- [ ] Marked\n- [ ] Unmarked\n- [ ] Synced');
    const [, unmarked, synced] = scenario.note.content.split('\n');

    scenario.edit([unmarked, synced].join('\n'));
    await scenario.run();
    scenario.pass(60 * 60_000);
    await scenario.run();
    scenario.edit(synced);

    return scenario;
  }

  it('names every task up for deletion, whether it is marked or not', async () => {
    const scenario = await oneOfEach();

    const { pendingRemovals } = await removeChosen(scenario);

    expect(pendingRemovals).toEqual([
      { taskId: scenario.todoist.titled('Marked').id, title: 'Marked' },
      { taskId: scenario.todoist.titled('Unmarked').id, title: 'Unmarked' },
    ]);
  });

  it('names a task whose line was deleted 4 minutes ago', async () => {
    const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk');
    scenario.isLineElsewhere = false;
    scenario.edit('');
    await scenario.run();
    scenario.pass(4 * 60_000);

    const { pendingRemovals } = await removeChosen(scenario);

    expect(pendingRemovals.map((task) => task.title)).toEqual(['Buy milk']);
  });

  it('deletes nothing that was not chosen', async () => {
    const scenario = await oneOfEach();

    await removeChosen(scenario, 'Marked');

    expect(titles(scenario)).toEqual(['Unmarked', 'Synced']);
  });

  it('deletes every chosen task, a line deleted seconds ago included', async () => {
    const scenario = await oneOfEach();

    const { outcome, pendingRemovals } = await removeChosen(scenario, 'Marked', 'Unmarked');

    expect(titles(scenario)).toEqual(['Synced']);
    expect(outcome).toMatchObject({ removedOrphans: 2, removedTask: 0 });
    expect(pendingRemovals).toEqual([]);
  });

  it('deletes a chosen task once although its line is gone past the grace period', async () => {
    const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk');
    scenario.sync = scenario.newSync({ existsOutsideIgnoredFiles: () => Promise.resolve(false) });
    scenario.edit('');
    await scenario.run();
    scenario.pass(DELETION_GRACE_MS);
    scenario.todoist.writes.length = 0;

    const { outcome } = await removeChosen(scenario, 'Buy milk');

    expect(scenario.todoist.writes).toHaveLength(1);
    expect(outcome).toMatchObject({ removedOrphans: 1, removedTask: 0 });
  });

  it('keeps a chosen task whose line came back', async () => {
    const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk');
    const content = await scenario.markAll();
    scenario.edit(content);

    const { removedTaskIds } = await removeChosen(scenario, 'Buy milk');

    expect(titles(scenario)).toEqual(['Buy milk']);
    expect(removedTaskIds.size).toBe(0);
    expect(scenario.note.content).toBe(content);
  });

  it('keeps a chosen task that is still synced', async () => {
    const scenario = await oneOfEach();

    await removeChosen(scenario, 'Synced');

    expect(titles(scenario)).toContain('Synced');
  });

  it('deletes a chosen task although it was edited in Todoist', async () => {
    const scenario = await oneOfEach();
    scenario.pass(1_000);
    Object.assign(scenario.todoist.titled('Marked'), {
      content: 'Edited',
      updated_at: new Date(Date.now()).toISOString(),
    });

    await removeChosen(scenario, 'Edited');

    expect(titles(scenario)).toEqual(['Unmarked', 'Synced']);
  });

  it('keeps the sub-tasks of a chosen task that are still synced', async () => {
    const scenario = await MarkedTaskScenario.synced('- [ ] Parent\n\t- [ ] Child');
    scenario.edit(scenario.note.content.split('\n')[1].trim());
    await scenario.run();

    await removeChosen(scenario, 'Parent');

    expect(titles(scenario)).toEqual(['Child']);
  });

  it('keeps what was done when it fails partway, so nothing is left behind', async () => {
    const scenario = await oneOfEach();
    const { id } = scenario.todoist.titled('Unmarked');
    scenario.todoist.isFailing = (method, path) => method === 'DELETE' && path.endsWith(id);

    await expect(removeChosen(scenario, 'Marked', 'Unmarked')).rejects.toThrow();
    scenario.restart();

    expect(titles(scenario)).toEqual(['Unmarked', 'Synced']);
    expect([...scenario.links.values()].map((link) => link.lastSyncedTitle)).toEqual(['Unmarked', 'Synced']);
  });
});
