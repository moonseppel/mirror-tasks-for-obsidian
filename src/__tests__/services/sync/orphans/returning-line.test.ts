import { Logger } from '../../../../utils/logger';
import { PROJECT } from '../../../support/sync-harness';
import { DELETION_GRACE_MS, MarkedTaskScenario, REMOVAL_GRACE_MS } from '../../../support/marked-task';

const NOTICE = 'It is now orphaned';

describe('A line coming back into scope', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe('while its task is marked', () => {
    it('keeps the notice out of the note', async () => {
      const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk\n\tOat milk');
      const content = await scenario.markAll();
      expect(scenario.todoist.titled('Buy milk').description).toContain(NOTICE);

      scenario.edit(content);
      await scenario.run();
      await scenario.run();

      expect(scenario.note.content).toBe(content);
      expect(scenario.todoist.titled('Buy milk').description).toMatch(/^Oat milk\n\nMirror Tasks ID: \^mt-\S+$/);
    });

    it('keeps the notice out of the note when the line has to be re-linked', async () => {
      const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk\n\tOat milk');
      const content = await scenario.markAll();
      [...scenario.links.values()].forEach(({ blockId }) => scenario.links.delete(blockId));

      scenario.edit(content);
      await scenario.run();
      await scenario.run();

      expect(scenario.note.content).toBe(content);
      expect(scenario.todoist.tasks.size).toBe(1);
      expect(scenario.todoist.titled('Buy milk').description).not.toContain(NOTICE);
    });

    it('keeps the notice out of the note although the record of the mark was lost', async () => {
      const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk\n\tOat milk');
      const content = await scenario.markAll();
      scenario.orphans.replaceAll([]);

      scenario.edit(content);
      await scenario.run();

      expect(scenario.note.content).toBe(content);
      expect(scenario.todoist.titled('Buy milk').description).not.toContain(NOTICE);
    });

    it('keeps the notice out of the note although the task was moved to another project meanwhile', async () => {
      const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk\n\tOat milk');
      const content = await scenario.markAll();
      scenario.todoist.titled('Buy milk').project_id = 'another-project';
      await scenario.run();

      scenario.edit(content);
      await scenario.run();

      expect(scenario.note.content).toBe(content);
      expect(scenario.todoist.titled('Buy milk').description).not.toContain(NOTICE);
    });

    it('pushes an edit made in the description meanwhile', async () => {
      const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk\n\tOat milk');
      const edited = (await scenario.markAll()).replace('Oat milk', 'Soy milk');

      scenario.edit(edited);
      await scenario.run();
      await scenario.run();

      expect(scenario.note.content).toBe(edited);
      expect(scenario.todoist.titled('Buy milk').description).toMatch(/^Soy milk\n\nMirror Tasks ID/);
    });

    it('sends nothing more once the mark is taken off', async () => {
      const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk\n\tOat milk');
      scenario.edit(await scenario.markAll());
      await scenario.run();
      scenario.todoist.writes.length = 0;

      await scenario.run();

      expect(scenario.todoist.writes).toEqual([]);
    });
  });

  describe('after its task was removed', () => {
    async function removed(): Promise<{ scenario: MarkedTaskScenario; content: string }> {
      const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk\n\tOat milk');
      const content = await scenario.markAll();
      scenario.pass(REMOVAL_GRACE_MS);
      await scenario.run();
      expect(scenario.todoist.tasks.size).toBe(0);

      return { scenario, content };
    }

    it('stays in the note, and becomes a new task', async () => {
      const { scenario, content } = await removed();

      scenario.edit(content);
      await scenario.waitOutCreationGrace();

      expect(scenario.note.content).toBe(content);
      expect(scenario.todoist.titled('Buy milk').description).toContain('Oat milk');
    });

    it('stays in the note after a restart as well', async () => {
      const { scenario, content } = await removed();

      scenario.restart();
      scenario.edit(content);
      await scenario.waitOutCreationGrace();

      expect(scenario.note.content).toBe(content);
      expect(scenario.todoist.tasks.size).toBe(1);
    });
  });
});

describe('Removing tasks nested in each other', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('asks nothing of a sub-task removed before its parent', async () => {
    const scenario = new MarkedTaskScenario('');
    const footer = (blockId: string): string => `Mirror Tasks ID: ^${blockId}`;
    // Listed before its parent, and so removed first.
    scenario.todoist.add({ id: 'child', content: 'Child', parent_id: 'parent', description: footer('mt-c') });
    scenario.todoist.add({ id: 'parent', content: 'Parent', description: footer('mt-p') });
    await scenario.markAll();
    scenario.pass(REMOVAL_GRACE_MS);
    scenario.todoist.writes.length = 0;

    await scenario.run();

    expect(scenario.todoist.writes).toEqual(['DELETE /tasks/child', 'DELETE /tasks/parent']);
  });

  it('does not track a task the same run removed for its deleted line', async () => {
    const scenario = await MarkedTaskScenario.synced('- [ ] Buy milk');
    const sync = scenario.newSync({ existsOutsideIgnoredFiles: () => Promise.resolve(false) });
    scenario.edit('');
    await sync.run(PROJECT);
    scenario.pass(DELETION_GRACE_MS);

    await sync.run(PROJECT);

    expect(scenario.links.size).toBe(0);
    expect(scenario.orphans.size).toBe(0);
  });
});
