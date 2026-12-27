import { TaskLink, TaskLinkStore } from '../../../../services/sync/sync-state/task-links';
import { TaskSync } from '../../../../services/sync/sync-pass/task-sync';
import { Logger } from '../../../../utils/logger';
import { FIRST_DATE, FakeTodoist, StoredDue, makeTodoistSync, plainDue, recurringDue } from '../../../support/fake-todoist';
import { FakeNote, PROJECT, TASK_ID } from '../../../support/sync-harness';

const FOOTER = 'Mirror Tasks ID: ^mt-a1';
const DAILY: Partial<TaskLink> = { lastSyncedDueDate: '2026-09-20', lastSyncedRecurrence: 'every day' };

interface Scenario {
  readonly note: FakeNote;
  readonly links: TaskLinkStore;
  readonly todoist: FakeTodoist;
  readonly sync: TaskSync;
}

/** One linked line and its task, settled on a daily recurrence unless a test says otherwise. */
function scenario(line: string, due: StoredDue | null, link: Partial<TaskLink> = DAILY): Scenario {
  const note = new FakeNote(line);
  const todoist = new FakeTodoist();
  const links = new TaskLinkStore([{ blockId: 'mt-a1', providerTaskId: TASK_ID, lastSyncedTitle: 'Water', ...link }]);
  todoist.add({ id: TASK_ID, content: 'Water', description: FOOTER, due });

  return { note, links, todoist, sync: makeTodoistSync(note, links, todoist) };
}

/** Runs until a run changes nothing, which every scenario has to reach. */
async function settle(sync: TaskSync): Promise<void> {
  for (let run = 0; run < 5; run += 1) {
    const { pushed, pulled, created } = await sync.run(PROJECT);

    if (pushed + pulled + created === 0) {
      return;
    }
  }

  throw new Error('The sync never settled.');
}

describe('TaskSync syncing the recurrence', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates a recurring task with the due date of its line', async () => {
    const note = new FakeNote('- [ ] Water 🔁 every week on Monday 📅 2026-09-21');
    const todoist = new FakeTodoist();

    await settle(makeTodoistSync(note, new TaskLinkStore(), todoist));

    expect(todoist.titled('Water').due).toMatchObject({ date: '2026-09-21', string: 'every monday', is_recurring: true });
    expect(note.content).toMatch(/^- \[ \] Water 🔁 every week on Monday 📅 2026-09-21 \^mt-\S+$/);
  });

  it('pulls the first date Todoist finds for a rule without a due date', async () => {
    const note = new FakeNote('- [ ] Water 🔁 every day');
    const todoist = new FakeTodoist();

    await settle(makeTodoistSync(note, new TaskLinkStore(), todoist));

    expect(todoist.titled('Water').due).toMatchObject({ string: 'every day', is_recurring: true });
    expect(note.content).toMatch(new RegExp(`^- \\[ \\] Water 🔁 every day 📅 ${FIRST_DATE} \\^mt-\\S+$`));
  });

  it('pushes a changed rule and keeps the date and its time', async () => {
    const { sync, todoist, note } = scenario(
      '- [ ] Water 🔁 every 2 weeks 📅 2026-09-20 ^mt-a1',
      recurringDue('every day', 'en', '2026-09-20T09:00:00'),
    );

    await settle(sync);

    expect(todoist.titled('Water').due).toMatchObject({ date: '2026-09-20T09:00:00', string: 'every 2 weeks' });
    expect(note.saves).toBe(0);
  });

  it('pushes a changed date and keeps the rule as Todoist words it', async () => {
    const { sync, todoist } = scenario(
      '- [ ] Water 🔁 every day 📅 2026-10-01 ^mt-a1',
      recurringDue('ev day at 9', 'en', '2026-09-20T09:00:00'),
    );

    await settle(sync);

    expect(todoist.titled('Water').due).toMatchObject({ date: '2026-10-01T09:00:00', string: 'ev day at 9', is_recurring: true });
  });

  it('keeps a rule that cannot be translated when only the date is pushed', async () => {
    const { sync, todoist } = scenario(
      '- [ ] Water 📅 2026-10-01 ^mt-a1',
      recurringDue('jeden Tag', 'de', '2026-09-20'),
      { lastSyncedDueDate: '2026-09-20' },
    );

    await sync.run(PROJECT);

    expect(todoist.titled('Water').due).toMatchObject({ date: '2026-10-01', string: 'jeden Tag', lang: 'de', is_recurring: true });
  });

  it('pushes both at once with a single write', async () => {
    const { sync, todoist } = scenario('- [ ] Water 🔁 every month 📅 2026-10-01 ^mt-a1', plainDue('2026-09-20'), {
      lastSyncedDueDate: '2026-09-20',
    });

    expect(await sync.run(PROJECT)).toMatchObject({ pushed: 2 });
    expect(todoist.writes).toEqual(['POST /sync']);
    expect(todoist.titled('Water').due).toMatchObject({ date: '2026-10-01', string: 'every month' });
  });

  it('stops a task recurring but keeps its date when the rule is taken out of the line', async () => {
    const { sync, todoist, note } = scenario('- [ ] Water 📅 2026-09-20 ^mt-a1', recurringDue('every day', 'en', '2026-09-20'));

    await settle(sync);

    expect(todoist.titled('Water').due).toMatchObject({ date: '2026-09-20', is_recurring: false });
    expect(note.content).toBe('- [ ] Water 📅 2026-09-20 ^mt-a1');
  });

  it('clears both when both are taken out of the line', async () => {
    const { sync, todoist, note } = scenario('- [ ] Water ^mt-a1', recurringDue('every day', 'en', '2026-09-20'));

    await settle(sync);

    expect(todoist.titled('Water').due).toBeNull();
    expect(note.content).toBe('- [ ] Water ^mt-a1');
  });

  it('gives a line that still recurs a new date when only its date is taken out', async () => {
    const { sync, note } = scenario('- [ ] Water 🔁 every day ^mt-a1', recurringDue('every day', 'en', '2026-09-20'));

    await settle(sync);

    expect(note.content).toBe(`- [ ] Water 🔁 every day 📅 ${FIRST_DATE} ^mt-a1`);
  });

  it.each([
    ['- [ ] Water 🔁 every day 📅 2026-09-20 ^mt-a1', recurringDue('every! monday', 'en', '2026-09-20'), '- [ ] Water 🔁 every week on Monday when done 📅 2026-09-20 ^mt-a1'],
    ['- [ ] Water 🔁 every day 📅 2026-09-20 ^mt-a1', plainDue('2026-09-20'), '- [ ] Water 📅 2026-09-20 ^mt-a1'],
    ['- [ ] Water 🔁 every day 📅 2026-09-20 ^mt-a1', null, '- [ ] Water ^mt-a1'],
  ])('pulls into %s', async (line, due, expected) => {
    const { sync, note, todoist } = scenario(line, due);

    await settle(sync);

    expect(note.content).toBe(expected);
    expect(todoist.writes).toEqual([]);
  });

  it('settles a link of 1.0.1 and leaves the user\'s own wording alone', async () => {
    const line = '- [ ] Water 🔁 every mon 📅 2026-09-21 ^mt-a1';
    const { sync, note, todoist, links } = scenario(line, recurringDue('every monday', 'en', '2026-09-21'), {});

    await settle(sync);

    expect(note.saves).toBe(0);
    expect(todoist.writes).toEqual([]);
    expect(links.get('mt-a1')).toMatchObject({ lastSyncedRecurrence: 'every week on Monday', lastSyncedDueDate: '2026-09-21' });
  });

  it.each([
    [2000, '- [ ] Water 🔁 every month 📅 2026-09-20 ^mt-a1', 'every month'],
    [500, '- [ ] Water 🔁 every week 📅 2026-09-20 ^mt-a1', 'every week'],
  ])('gives a conflict to the newer side, the task changed at %d', async (changedAt, line, rule) => {
    const { sync, note, todoist } = scenario('- [ ] Water 🔁 every week 📅 2026-09-20 ^mt-a1', recurringDue('every month', 'en', '2026-09-20'));
    note.modifiedAt = 1000;
    todoist.titled('Water').updated_at = new Date(changedAt).toISOString();

    expect(await sync.run(PROJECT)).toMatchObject({ conflicted: 1 });
    expect(note.content).toBe(line);
    expect(todoist.titled('Water').due?.string).toBe(rule);
  });
});

describe('TaskSync completing a recurring task', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('completes it for good and makes the line of the next occurrence a task of its own', async () => {
    const { sync, note, todoist } = scenario(
      [
        '- [ ] Water 🔁 every day 📅 2026-09-21',
        '- [x] Water 🔁 every day 📅 2026-09-20 ✅ 2026-09-20 ^mt-a1',
      ].join('\n'),
      recurringDue('every day', 'en', '2026-09-20'),
    );

    await settle(sync);

    expect(todoist.tasks.get(TASK_ID)).toMatchObject({ checked: true, due: { date: '2026-09-20' } });
    const [next] = [...todoist.tasks.values()].filter((task) => task.id !== TASK_ID);
    expect(next).toMatchObject({ content: 'Water', checked: false, due: { date: '2026-09-21', is_recurring: true } });
    expect(note.content.split('\n')[0]).toMatch(/^- \[ \] Water 🔁 every day 📅 2026-09-21 \^mt-\S+$/);
  });

  it('keeps the line open and moves its due date on when it is completed in Todoist', async () => {
    const { sync, note, todoist } = scenario('- [ ] Water 🔁 every day 📅 2026-09-20 ^mt-a1', recurringDue('every day', 'en', '2026-09-20'));
    await todoist.send({ url: `https://api.todoist.com/api/v1/tasks/${TASK_ID}/close`, method: 'POST', headers: {} });

    await settle(sync);

    expect(note.content).toBe('- [ ] Water 🔁 every day 📅 2026-09-21 ^mt-a1');
  });

  it('completes it the way 1.0.1 did while the Tasks plugin is off', async () => {
    const { note, links, todoist } = scenario('- [x] Water ^mt-a1', null, {});

    await makeTodoistSync(note, links, todoist, false).run(PROJECT);

    expect(todoist.writes).toEqual([`POST /tasks/${TASK_ID}/close`]);
  });
});
