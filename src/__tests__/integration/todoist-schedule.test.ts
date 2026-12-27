import { TodoistApiClient, TodoistProject, TodoistTask } from '../../services/todoist/todoist-api-client';
import { NewTodoistTask } from '../../services/todoist/todoist-payloads';
import { recurrenceOf } from '../../services/todoist/todoist-recurrence';
import { apiToken, hasApiToken } from './api-token';
import { FetchHttpClient } from './fetch-http-client';

const DAY_MS = 24 * 60 * 60_000;

/** One of every kind of wording the plugin sends, whose acceptance it cannot check at runtime. */
const SENT_RULES = [
  'every day',
  'every 3 days',
  'every weekday',
  'every 2 weeks',
  'every monday, wednesday',
  'every 2 weeks on monday',
  'every 3 months',
  'every 1st, 22nd, last day',
  'every last day',
  'every 2nd wednesday',
  'every last friday',
  'every 2 years',
  'every january 15th',
  'every! 3 days',
  'every! monday',
];
/**
 * What Todoist makes of the rules it is given, which is the wording the plugin has to read. The
 * meaning of each was checked by the dates it leads to; where that is easily mistaken, a test below
 * checks it again.
 */
const STORED_ENGLISH_RULES: ReadonlyArray<readonly [given: string, stored: string]> = [
  ['daily', 'every day'],
  ['weekly', 'every week'],
  ['monthly', 'every month'],
  ['quarterly', 'every 3 months'],
  ['yearly', 'yearly'],
  ['every quarter', 'every 3 months'],
  ['every other day', 'every other day'],
  ['every other week', 'every 2 weeks'],
  ['every other month', 'every other month'],
  ['every other year', 'every 2 years'],
  ['every other fri', 'every other fri'],
  ['every month on the 27th', 'every 27th'],
  ['every weekend', 'every weekend'],
];
const STORED_GERMAN_RULES: ReadonlyArray<readonly [given: string, stored: string]> = [
  ['täglich', 'jeden Tag'],
  ['wöchentlich', 'jede Woche'],
  ['monatlich', 'jeden Monat'],
  ['vierteljährlich', 'alle 3 Monate'],
  ['jährlich', 'jährlich'],
  ['jeden Werktag', 'jeden Werktag'],
  ['jeden zweiten Tag', 'jeden andere Tag'],
  ['jede zweite Woche', 'jede 2. Woche'],
  ['jeden zweiten Monat', 'alles 2 Monate'],
  ['alle zwei Jahre', 'alle 2 Jahre'],
  ['jedes Quartal', 'jedes 3 Monate'],
  ['alle! 2 Monate', 'alle! 2 Monate'],
  ['jeden Montag um 9 Uhr', 'jeden Montag um 9 Uhr'],
  ['jeden Mo, Di und Fr', 'jeden Mo, Di, Fr'],
  ['jeden zweiten Freitag', 'jeden nächsten Freitag'],
  ['jeden ersten Freitag', 'jeden 1. Freitag'],
  ['jeden letzten Freitag', 'jeden letzten Freitag'],
  ['jeden 2., 15., 27.', 'jeden 2., 15., 27.'],
  ['jeden letzten Tag', 'jeden letzten Tag'],
  ['jeden 15. Januar', 'jeden 15. Januar'],
  ['jedes Wochenende', 'jedes Wochenende'],
];
const describeAgainstTodoist = hasApiToken ? describe : describe.skip;

/** Runs in a project of its own, so it can run beside the other integration suite. */
describeAgainstTodoist('Todoist priority, due date, recurrence and completion time', () => {
  const client = new TodoistApiClient(new FetchHttpClient(), () => apiToken);
  let project: TodoistProject;

  beforeAll(async () => {
    project = await client.createProject(`mirror-tasks schedule test ${Date.now()}`);
  });

  afterAll(async () => {
    if (project !== undefined) {
      await client.deleteProject(project.id);
    }
  });

  function create(task: Partial<NewTodoistTask> = {}): Promise<TodoistTask> {
    return client.createTask({ content: 'Temporary', projectId: project.id, ...task });
  }

  it('stores a priority on creation and on update', async () => {
    const created = await create({ priority: 4 });
    expect(created.priority).toBe(4);

    await client.updateTaskPriority(created.id, 2);

    await expect(client.getTask(created.id)).resolves.toMatchObject({ priority: 2 });
  });

  it('stores a due date, and clears it again', async () => {
    const created = await create({ dueDate: '2027-01-04' });
    expect(created.due).toMatchObject({ date: '2027-01-04', isRecurring: false });

    await client.clearTaskDue(created.id);

    expect((await client.getTask(created.id))?.due).toBeUndefined();
  });

  it('keeps both the date and the recurrence when they are sent together', async () => {
    const created = await create();

    await client.updateTaskDue(created.id, { date: '2027-01-05', string: 'every monday', lang: 'en', isRecurring: true });

    await expect(client.getTask(created.id)).resolves.toMatchObject({
      due: { date: '2027-01-05', string: 'every monday', isRecurring: true },
    });
  });

  it('keeps a time of day and a fixed time zone', async () => {
    const created = await create();

    await client.updateTaskDue(created.id, {
      date: '2027-01-05T08:00:00Z',
      string: '',
      lang: 'en',
      isRecurring: false,
      timezone: 'Europe/Berlin',
    });

    await expect(client.getTask(created.id)).resolves.toMatchObject({
      due: { date: '2027-01-05T08:00:00Z', timezone: 'Europe/Berlin' },
    });
  });

  it('finds the first date of a rule sent without one', async () => {
    const created = await create({ dueString: 'every day' });

    expect(created.due).toMatchObject({ isRecurring: true, date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) as unknown });
  });

  it('understands every kind of rule the plugin sends', async () => {
    const tasks = await Promise.all(SENT_RULES.map((dueString) => create({ dueString })));

    expect(tasks.map((task) => task.due?.isRecurring)).toEqual(SENT_RULES.map(() => true));
  });

  it.each([
    ['English', 'en', STORED_ENGLISH_RULES],
    ['German', 'de', STORED_GERMAN_RULES],
  ])('stores the %s rules in wordings the plugin reads', async (_language, lang, rules) => {
    const stored = await Promise.all(
      rules.map(async ([given]) => {
        const { id } = await create();
        await client.updateTaskDueString(id, given, lang);
        return (await client.getTask(id))?.due;
      }),
    );

    expect(stored.map((due) => [due?.string, due?.lang, due?.isRecurring])).toEqual(
      rules.map(([, wording]) => [wording, lang, true]),
    );
    expect(stored.map(recurrenceOf).filter((read) => read.recurrence === undefined)).toEqual([]);
  });

  it.each([
    ['every other fri', 'en'],
    ['jeden zweiten Freitag', 'de'],
  ])('takes "%s" for every second Friday, not the second one of a month', async (rule, lang) => {
    const { id } = await create();
    await client.updateTaskDueString(id, rule, lang);
    const first = (await client.getTask(id))?.due?.date ?? '';

    await client.completeTask(id);

    const next = (await client.getTask(id))?.due?.date ?? '';
    expect((Date.parse(next) - Date.parse(first)) / DAY_MS).toBe(14);
  });

  // Against its own wording, which is why the plugin neither sends nor reads such a rule.
  it('repeats a rule skipping weeks every week once it names several weekdays', async () => {
    const { id } = await create();
    const string = 'every 2 weeks on monday, thursday';
    await client.updateTaskDue(id, { date: '2027-01-07', string, lang: 'en', isRecurring: true });

    await client.completeTask(id);

    await expect(client.getTask(id)).resolves.toMatchObject({ due: { date: '2027-01-11' } });
  });

  it('moves a recurring task to its next date on close, but completes it for good on item_complete', async () => {
    const created = await create();
    await client.updateTaskDue(created.id, { date: '2027-01-05', string: 'every day', lang: 'en', isRecurring: true });

    await client.completeTask(created.id);
    await expect(client.getTask(created.id)).resolves.toMatchObject({ isCompleted: false, due: { date: '2027-01-06' } });

    await client.completeTaskForGood(created.id);
    await expect(client.getTask(created.id)).resolves.toMatchObject({ isCompleted: true });
  });

  it('keeps the completion time it is given, and drops it on reopening', async () => {
    const created = await create();

    await client.completeTaskForGood(created.id, '2026-12-01T23:00:00.000Z');
    await expect(client.getTask(created.id)).resolves.toMatchObject({ completedAt: Date.parse('2026-12-01T23:00:00Z') });

    await client.reopenTask(created.id);
    expect((await client.getTask(created.id))?.completedAt).toBeUndefined();
  });

  it('takes a new due date on a completed task', async () => {
    const created = await create({ dueDate: '2027-01-04' });
    await client.completeTaskForGood(created.id);

    await client.updateTaskDue(created.id, { date: '2027-01-09', string: '', lang: 'en', isRecurring: false });

    await expect(client.getTask(created.id)).resolves.toMatchObject({ due: { date: '2027-01-09' }, isCompleted: true });
  });

  it('reports a failed command, though the request itself is answered with OK', async () => {
    await expect(client.completeTaskForGood('nope')).rejects.toMatchObject({ failure: 'unexpected' });
  });
});
