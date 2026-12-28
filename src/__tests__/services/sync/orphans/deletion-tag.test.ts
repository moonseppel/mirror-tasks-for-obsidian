import { Logger } from '../../../../utils/logger';
import { HOUR_MS, MarkedTaskScenario, REMOVAL_GRACE_MS } from '../../../support/marked-task';

const TAG = 'to-delete';

async function synced(content = '- [ ] Buy milk #shop'): Promise<MarkedTaskScenario> {
  const scenario = await MarkedTaskScenario.synced(content);
  scenario.deletionTag = TAG;

  return scenario;
}

function labels(scenario: MarkedTaskScenario): string[] {
  return scenario.todoist.titled('Buy milk').labels;
}

describe('The deletion tag', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe('on a task being marked', () => {
    it('is added to the labels it has', async () => {
      const scenario = await synced();

      await scenario.markAll();

      expect(labels(scenario)).toEqual(['shop', TAG]);
    });

    it('is not added before the task is marked', async () => {
      const scenario = await synced();

      scenario.edit('');
      await scenario.run();

      expect(labels(scenario)).toEqual(['shop']);
    });

    it('is not added while none is configured', async () => {
      const scenario = await synced();
      scenario.deletionTag = '';

      await scenario.markAll();

      expect(labels(scenario)).toEqual(['shop']);
    });

    it('is not sent again on a quiet run', async () => {
      const scenario = await synced();
      await scenario.markAll();
      scenario.todoist.writes.length = 0;

      await scenario.run();

      expect(scenario.todoist.writes).toEqual([]);
    });

    it('is added by the next run when adding it failed', async () => {
      const scenario = await synced();
      // The notice is written, and recorded, before the tag.
      scenario.todoist.isFailing = () => scenario.orphans.toStored().some((record) => record.removalDueAt !== undefined);
      await expect(scenario.markAll()).rejects.toThrow();

      scenario.todoist.isFailing = () => false;
      await scenario.run();

      expect(labels(scenario)).toEqual(['shop', TAG]);
    });
  });

  describe('on a task already marked', () => {
    it('is added once it is configured', async () => {
      const scenario = await synced();
      scenario.deletionTag = '';
      await scenario.markAll();

      scenario.deletionTag = TAG;
      await scenario.run();

      expect(labels(scenario)).toEqual(['shop', TAG]);
    });

    it('is replaced once another is configured', async () => {
      const scenario = await synced();
      await scenario.markAll();

      scenario.deletionTag = 'trash';
      await scenario.run();

      expect(labels(scenario)).toEqual(['shop', 'trash']);
    });

    it('is taken off once the setting is emptied', async () => {
      const scenario = await synced();
      await scenario.markAll();

      scenario.deletionTag = '';
      await scenario.run();

      expect(labels(scenario)).toEqual(['shop']);
    });

    it('stays off once the user took it off in Todoist', async () => {
      const scenario = await synced();
      await scenario.markAll();
      scenario.todoist.titled('Buy milk').labels = ['shop'];

      await scenario.run();

      expect(labels(scenario)).toEqual(['shop']);
    });

    it('does not keep the task from being deleted once the user took it off in Todoist', async () => {
      const scenario = await synced();
      await scenario.markAll();
      scenario.todoist.titled('Buy milk').labels = [];

      scenario.pass(REMOVAL_GRACE_MS);
      await scenario.run();

      expect(scenario.todoist.tasks.size).toBe(0);
    });
  });

  describe('on a task whose line comes back', () => {
    it('is taken off, and never reaches the note', async () => {
      const scenario = await synced();

      const content = await scenario.markAll();
      scenario.edit(content);
      await scenario.run();
      await scenario.run();

      expect(labels(scenario)).toEqual(['shop']);
      expect(scenario.note.content).toBe(content);
    });

    it('is taken off although the setting changed meanwhile', async () => {
      const scenario = await synced();
      const content = await scenario.markAll();

      scenario.deletionTag = 'trash';
      scenario.edit(content);
      await scenario.run();
      await scenario.run();

      expect(labels(scenario)).toEqual(['shop']);
      expect(scenario.note.content).toBe(content);
    });

    it('is taken off after a restart as well', async () => {
      const scenario = await synced();
      const content = await scenario.markAll();

      scenario.restart();
      scenario.edit(content);
      await scenario.run();

      expect(labels(scenario)).toEqual(['shop']);
      expect(scenario.note.content).toBe(content);
    });

    it('is left alone where the task had it before', async () => {
      const scenario = await synced(`- [ ] Buy milk #${TAG}`);

      const content = await scenario.markAll();
      scenario.edit(content);
      await scenario.run();
      await scenario.run();

      expect(labels(scenario)).toEqual([TAG]);
      expect(scenario.note.content).toBe(content);
    });

    it('is taken off although the task was moved to another project meanwhile', async () => {
      const scenario = await synced();
      const content = await scenario.markAll();
      scenario.todoist.titled('Buy milk').project_id = 'another-project';
      await scenario.run();

      scenario.edit(content);
      await scenario.run();

      expect(labels(scenario)).toEqual(['shop']);
      expect(scenario.note.content).toBe(content);
    });
  });

  it('has a task moved to another project and back marked anew before it is deleted', async () => {
    const scenario = await synced();
    await scenario.markAll();
    const task = scenario.todoist.titled('Buy milk');
    const { project_id: home } = task;
    task.project_id = 'another-project';
    await scenario.run();

    scenario.pass(REMOVAL_GRACE_MS);
    task.project_id = home;
    await scenario.run();

    expect(scenario.todoist.tasks.size).toBe(1);
    scenario.pass(REMOVAL_GRACE_MS - HOUR_MS);
    await scenario.run();
    expect(scenario.todoist.tasks.size).toBe(1);
    scenario.pass(HOUR_MS);
    await scenario.run();
    expect(scenario.todoist.tasks.size).toBe(0);
  });
});
