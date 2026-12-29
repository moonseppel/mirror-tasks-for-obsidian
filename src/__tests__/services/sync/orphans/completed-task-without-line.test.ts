import { Logger } from '../../../../utils/logger';
import { StoredTask } from '../../../support/fake-todoist';
import { HOUR_MS, MarkedTaskScenario, REMOVAL_GRACE_MS } from '../../../support/marked-task';
import { PROJECT } from '../../../support/sync-harness';

const NOTICE = 'It is now orphaned';
const DELETION_GRACE_MS = 60_000;

const checked = (content: string): string => content.replaceAll('[ ]', '[x]');

/** Completes or reopens a task in Todoist, as the user would there. */
function setCompleted(scenario: MarkedTaskScenario, title: string, isCompleted: boolean): void {
  const at = new Date(Date.now()).toISOString();

  Object.assign(scenario.todoist.titled(title), {
    checked: isCompleted,
    completed_at: isCompleted ? at : null,
    updated_at: at,
  });
}

/** Runs once the wait before a deletion is over, and once more to see that nothing follows. */
async function waitOutDeletionGrace(scenario: MarkedTaskScenario): Promise<void> {
  await scenario.run();
  scenario.pass(DELETION_GRACE_MS);
  await scenario.run();
  await scenario.run();
}

/** A task completed by checking its line, which is synced. */
async function completedInNote(content = '- [ ] Buy milk'): Promise<MarkedTaskScenario> {
  const scenario = await MarkedTaskScenario.synced(content);
  scenario.pass(1_000);
  scenario.edit(checked(scenario.note.content));
  await scenario.run();
  expect(scenario.todoist.titled('Buy milk').checked).toBe(true);

  return scenario;
}

/** A task completed in Todoist while its line was already deleted, and the line. */
async function completedWithoutLine(): Promise<{ scenario: MarkedTaskScenario; content: string }> {
  const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk');
  const { content } = scenario.note;
  scenario.isLineElsewhere = false;
  scenario.edit('');
  await scenario.run();
  setCompleted(scenario, 'Buy milk', true);
  await waitOutDeletionGrace(scenario);

  return { scenario, content };
}

function buyMilk(scenario: MarkedTaskScenario): StoredTask {
  return scenario.todoist.titled('Buy milk');
}

describe('A completed task whose line is gone', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe('stays in Todoist, unmarked and without a request for it', () => {
    async function expectLeftAlone(scenario: MarkedTaskScenario): Promise<void> {
      scenario.todoist.writes.length = 0;
      scenario.todoist.lookups.length = 0;

      await waitOutDeletionGrace(scenario);
      scenario.pass(HOUR_MS);
      await scenario.run();
      scenario.pass(REMOVAL_GRACE_MS);
      await scenario.run();

      expect(buyMilk(scenario).checked).toBe(true);
      expect(scenario.todoist.writes).toEqual([]);
      expect(scenario.todoist.lookups).toEqual([]);
    }

    it('when its line is deleted', async () => {
      const scenario = await completedInNote();
      scenario.isLineElsewhere = false;
      scenario.edit('');

      await expectLeftAlone(scenario);
    });

    it('when its line is moved to a note that is not synced', async () => {
      const scenario = await completedInNote();
      scenario.edit('');

      await expectLeftAlone(scenario);
    });

    it('when its line loses the filter tag', async () => {
      const scenario = await completedInNote();
      scenario.sync = scenario.newSync({ isTagInScope: () => false });

      await expectLeftAlone(scenario);
    });

    it('when it was completed in Todoist after its line was deleted', async () => {
      const { scenario } = await completedWithoutLine();

      expect(scenario.todoist.lookups).toHaveLength(1);
      await expectLeftAlone(scenario);
    });

    it('when it was completed in another project after its line was deleted', async () => {
      const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk');
      scenario.isLineElsewhere = false;
      scenario.edit('');
      buyMilk(scenario).project_id = 'another-project';
      setCompleted(scenario, 'Buy milk', true);
      await waitOutDeletionGrace(scenario);

      await expectLeftAlone(scenario);
    });

    it('when Obsidian was restarted since', async () => {
      const { scenario } = await completedWithoutLine();
      scenario.restart();

      await expectLeftAlone(scenario);
    });
  });

  it('keeps a completed sub-task when the line of its completed parent is deleted', async () => {
    const scenario = await completedInNote('- [ ] Buy milk\n\t- [ ] Compare prices');
    scenario.isLineElsewhere = false;
    scenario.edit(scenario.note.content.split('\n')[1].trim());

    await waitOutDeletionGrace(scenario);

    expect(buyMilk(scenario).checked).toBe(true);
    expect(scenario.todoist.titled('Compare prices').checked).toBe(true);
  });

  describe('once it is reopened in Todoist', () => {
    it.each<[string, () => Promise<MarkedTaskScenario>]>([
      ['completed in the note', async () => {
        const scenario = await completedInNote();
        scenario.isLineElsewhere = false;
        scenario.edit('');
        await waitOutDeletionGrace(scenario);
        return scenario;
      }],
      ['completed in Todoist', async () => (await completedWithoutLine()).scenario],
    ])('is marked after 1 hour and deleted 2 days later, if it was %s', async (_where, start) => {
      const scenario = await start();
      setCompleted(scenario, 'Buy milk', false);

      await waitOutDeletionGrace(scenario);
      scenario.pass(HOUR_MS - DELETION_GRACE_MS - 1);
      await scenario.run();
      expect(buyMilk(scenario).description).not.toContain(NOTICE);

      scenario.pass(1);
      await scenario.run();
      expect(buyMilk(scenario).description).toContain(NOTICE);

      scenario.pass(REMOVAL_GRACE_MS - 1);
      await scenario.run();
      expect(scenario.todoist.tasks.size).toBe(1);

      scenario.pass(1);
      await scenario.run();
      expect(scenario.todoist.tasks.size).toBe(0);
    });
  });

  describe('when its line comes back', () => {
    it('gets no second task if the line is checked', async () => {
      const scenario = await completedInNote();
      const { content } = scenario.note;
      scenario.isLineElsewhere = false;
      scenario.edit('');
      await waitOutDeletionGrace(scenario);

      scenario.edit(content);
      await scenario.waitOutCreationGrace();

      expect(scenario.note.content).toBe(content);
      expect(scenario.todoist.tasks.size).toBe(1);
      expect(buyMilk(scenario).checked).toBe(true);
    });

    it('has an unchecked line checked rather than being reopened', async () => {
      const { scenario, content } = await completedWithoutLine();

      scenario.pass(1_000);
      scenario.edit(content);
      await scenario.waitOutCreationGrace();

      expect(scenario.note.content).toBe(checked(content));
      expect(scenario.todoist.tasks.size).toBe(1);
      expect(buyMilk(scenario).checked).toBe(true);
    });

    it('is deleted fast again once the line was reopened and then deleted', async () => {
      const { scenario, content } = await completedWithoutLine();
      scenario.edit(content);
      await scenario.run();
      scenario.pass(1_000);
      scenario.edit(content);
      await scenario.run();
      expect(buyMilk(scenario).checked).toBe(false);

      scenario.edit('');
      await waitOutDeletionGrace(scenario);

      expect(scenario.todoist.tasks.size).toBe(0);
    });
  });

  describe('if it was marked before it was completed', () => {
    async function marked(labels: string[]): Promise<MarkedTaskScenario> {
      const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk\n\tOat milk');
      scenario.deletionTag = 'orphaned';
      buyMilk(scenario).labels = labels;
      await scenario.markAll();
      expect(buyMilk(scenario)).toMatchObject({
        labels: expect.arrayContaining(['orphaned']) as unknown,
        description: expect.stringContaining(NOTICE) as unknown,
      });

      return scenario;
    }

    function expectUnmarked(scenario: MarkedTaskScenario, labels: string[]): void {
      expect(buyMilk(scenario)).toMatchObject({ checked: true, labels });
      expect(buyMilk(scenario).description).toMatch(/^Oat milk\n\nMirror Tasks ID: \^mt-\S+$/);
      expect(scenario.orphans.size).toBe(0);
    }

    it('loses its notice and tag', async () => {
      const scenario = await marked(['errands']);

      setCompleted(scenario, 'Buy milk', true);
      await scenario.run();

      expectUnmarked(scenario, ['errands']);
    });

    it('keeps the tag if it had it before', async () => {
      const scenario = await marked(['orphaned']);

      setCompleted(scenario, 'Buy milk', true);
      await scenario.run();

      expectUnmarked(scenario, ['orphaned']);
    });

    it('loses its notice even without a deletion tag, after a restart', async () => {
      const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk\n\tOat milk');
      await scenario.markAll();
      scenario.restart();

      setCompleted(scenario, 'Buy milk', true);
      await waitOutDeletionGrace(scenario);

      expectUnmarked(scenario, []);
    });

    it('loses its notice and tag again if it had been completed and reopened before', async () => {
      const scenario = await marked([]);
      setCompleted(scenario, 'Buy milk', true);
      await scenario.run();
      setCompleted(scenario, 'Buy milk', false);
      await scenario.run();
      scenario.pass(HOUR_MS);
      await scenario.run();
      expect(buyMilk(scenario).labels).toEqual(['orphaned']);

      setCompleted(scenario, 'Buy milk', true);
      await scenario.run();
      expectUnmarked(scenario, []);

      scenario.todoist.lookups.length = 0;
      await scenario.run();
      expect(scenario.todoist.lookups).toEqual([]);
    });
  });

  it('is listed by the cleanup command only once it is reopened', async () => {
    const { scenario } = await completedWithoutLine();
    const listed = async (): Promise<string[]> =>
      (await scenario.sync.runForCleanup(PROJECT, new Set())).pendingRemovals.map((task) => task.title);

    expect(await listed()).toEqual([]);

    setCompleted(scenario, 'Buy milk', false);
    expect(await listed()).toEqual(['Buy milk']);
  });
});
