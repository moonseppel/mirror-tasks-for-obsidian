import { TaskSync } from '../../../../services/sync/sync-pass/task-sync';
import { TaskLink, TaskLinkStore } from '../../../../services/sync/sync-state/task-links';
import { Logger } from '../../../../utils/logger';
import { FakeTodoist, StoredDue, makeTodoistSync, plainDue, recurringDue } from '../../../support/fake-todoist';
import { FakeNote, PROJECT, TASK_ID } from '../../../support/sync-harness';

const FOOTER = 'Mirror Tasks ID: ^mt-a1';
const IN_TODOIST = 'Mirror Tasks could not add the recurrence of this task, because Todoist does not support it: ';
const IN_NOTE = 'Mirror Tasks could not add the recurrence of this task, because the Tasks plugin does not support it: ';
const DUE = '2026-09-20';

interface Scenario {
  readonly note: FakeNote;
  readonly todoist: FakeTodoist;
  readonly links: TaskLinkStore;
  readonly sync: TaskSync;
}

function scenario(content: string, due: StoredDue | null, description = FOOTER, link: Partial<TaskLink> = {}): Scenario {
  const note = new FakeNote(content);
  const todoist = new FakeTodoist();
  const links = new TaskLinkStore([
    { blockId: 'mt-a1', providerTaskId: TASK_ID, lastSyncedTitle: 'Water', lastSyncedDueDate: DUE, ...link },
  ]);
  todoist.add({ id: TASK_ID, content: 'Water', description, due });

  return { note, todoist, links, sync: makeTodoistSync(note, links, todoist) };
}

async function settle(sync: TaskSync): Promise<void> {
  for (let run = 0; run < 5; run += 1) {
    const { pushed, pulled, created } = await sync.run(PROJECT);

    if (pushed + pulled + created === 0) {
      return;
    }
  }

  throw new Error('The sync never settled.');
}

describe('TaskSync with a recurrence only one side supports', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('a rule Todoist does not support', () => {
    const LINE = `- [ ] Water 🔁 every 2 months on the 15th 📅 ${DUE} ^mt-a1`;

    it('is named in the Todoist description, once, with a warning and nothing written to the note', async () => {
      const { sync, note, todoist } = scenario(`${LINE}\n\tMy notes`, plainDue(DUE), `My notes\n\n${FOOTER}`, {
        lastSyncedDescription: 'My notes',
      });

      await settle(sync);

      expect(todoist.titled('Water')).toMatchObject({
        description: `My notes\n\n${FOOTER}\n${IN_TODOIST}every 2 months on the 15th`,
        due: { is_recurring: false, date: DUE },
      });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(note.saves).toBe(0);
    });

    it('is named on a task just created too, whose other fields are all synced', async () => {
      const note = new FakeNote('- [ ] Water ⏫ 🔁 every 2 months on the 15th 📅 2026-09-20');
      const todoist = new FakeTodoist();

      await settle(makeTodoistSync(note, new TaskLinkStore(), todoist));

      const task = todoist.titled('Water');
      expect(task.description).toContain(`${IN_TODOIST}every 2 months on the 15th`);
      expect(task).toMatchObject({ priority: 4, due: { date: DUE, is_recurring: false } });
    });

    it('takes the place of the rule the task recurred by before', async () => {
      const { sync, todoist, note } = scenario(LINE, recurringDue('every day', 'en', DUE), FOOTER, {
        lastSyncedRecurrence: 'every day',
      });

      await settle(sync);

      expect(todoist.titled('Water').due).toMatchObject({ date: DUE, is_recurring: false });
      expect(note.content).toBe(LINE);
    });

    it('is named anew when it changes', async () => {
      const { sync, todoist } = scenario(LINE, plainDue(DUE), `${FOOTER}\n${IN_TODOIST}every 6 hours`);

      await settle(sync);

      expect(todoist.titled('Water').description).toBe(`${FOOTER}\n${IN_TODOIST}every 2 months on the 15th`);
    });

    it.each([
      [`- [ ] Water 📅 ${DUE} ^mt-a1`, false],
      [`- [ ] Water 🔁 every month 📅 ${DUE} ^mt-a1`, true],
    ])('is no longer named once the line reads %s', async (line, isRecurring) => {
      const { sync, todoist } = scenario(line, plainDue(DUE), `${FOOTER}\n${IN_TODOIST}every 6 hours`);

      await settle(sync);

      expect(todoist.titled('Water')).toMatchObject({ description: FOOTER, due: { is_recurring: isRecurring } });
    });

    it('stays named when the description is changed in the note', async () => {
      const { sync, todoist } = scenario(`${LINE}\n\tNew notes`, plainDue(DUE), `${FOOTER}\n${IN_TODOIST}every 2 months on the 15th`);

      await settle(sync);

      expect(todoist.titled('Water').description).toBe(
        `New notes\n\n${FOOTER}\n${IN_TODOIST}every 2 months on the 15th`,
      );
    });

    it('gives way to a rule set in Todoist afterwards', async () => {
      const { sync, todoist, note } = scenario(LINE, recurringDue('every day', 'en', DUE), `${FOOTER}\n${IN_TODOIST}every 2 months on the 15th`);

      await settle(sync);

      expect(note.content).toBe(`- [ ] Water 🔁 every day 📅 ${DUE} ^mt-a1`);
      expect(todoist.titled('Water').description).toBe(FOOTER);
    });
  });

  describe('a rule the Tasks plugin does not support', () => {
    const LINE = `- [ ] Water 📅 ${DUE} ^mt-a1`;
    const UNSUPPORTED = recurringDue('every 3rd workday', 'en', DUE);

    it('is named below the line, once, with a warning and nothing written to Todoist', async () => {
      const { sync, note, todoist } = scenario(`${LINE}\n\tMy notes\n\t- [ ] Child\nEnd`, UNSUPPORTED, `My notes\n\n${FOOTER}`, {
        lastSyncedDescription: 'My notes',
      });

      await sync.run(PROJECT);
      await settle(sync);

      expect(note.content).toMatch(
        new RegExp(`^${escaped(`${LINE}\n\tMy notes\n\t${IN_NOTE}every 3rd workday\n\t- [ ] Child ^mt-`)}\\S+\nEnd$`),
      );
      expect(todoist.tasks.get(TASK_ID)).toMatchObject({ description: `My notes\n\n${FOOTER}`, due: UNSUPPORTED });
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('takes the place of the rule the line recurred by before', async () => {
      const { sync, note } = scenario(`- [ ] Water 🔁 every day 📅 ${DUE} ^mt-a1`, UNSUPPORTED, FOOTER, {
        lastSyncedRecurrence: 'every day',
      });

      await settle(sync);

      expect(note.content).toBe(`${LINE}\n\t${IN_NOTE}every 3rd workday`);
    });

    it.each([
      ['is named anew when it changes', recurringDue('jeden Tag', 'de', DUE), `${LINE}\n\t${IN_NOTE}jeden Tag`],
      ['is no longer named once the task stops recurring', plainDue(DUE), LINE],
    ])('%s', async (_case, due, expected) => {
      const { sync, note } = scenario(`${LINE}\n\t${IN_NOTE}every 3rd workday`, due);

      await settle(sync);

      expect(note.content).toBe(expected);
    });

    it('stays named when the description is changed in Todoist, both landing in one run', async () => {
      const { sync, note } = scenario(LINE, UNSUPPORTED, `New notes\n\tindented\n\n${FOOTER}`);

      await sync.run(PROJECT);
      expect(note.content).toBe(`${LINE}\n\tNew notes\n\t\tindented\n\t${IN_NOTE}every 3rd workday`);
      await settle(sync);
      expect(note.content).toBe(`${LINE}\n\tNew notes\n\t\tindented\n\t${IN_NOTE}every 3rd workday`);
    });

    it('gives way to a rule set in the note afterwards', async () => {
      const line = `- [ ] Water 🔁 every day 📅 ${DUE} ^mt-a1`;
      const { sync, note, todoist } = scenario(`${line}\n\t${IN_NOTE}every 3rd workday`, UNSUPPORTED);

      await settle(sync);

      expect(todoist.titled('Water').due).toMatchObject({ string: 'every day', date: DUE });
      expect(note.content).toBe(line);
    });
  });

  it('never syncs either sentence while the Tasks plugin is off', async () => {
    const { note, todoist, links } = scenario(
      `- [ ] Water ^mt-a1\n\t${IN_NOTE}every 3rd workday`,
      null,
      `${FOOTER}\n${IN_TODOIST}every 6 hours`,
    );

    await makeTodoistSync(note, links, todoist, false).run(PROJECT);

    expect(todoist.writes).toEqual([]);
    expect(note.saves).toBe(0);
  });
});

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
