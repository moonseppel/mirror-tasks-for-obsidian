import { TodoistApiClient, TodoistProject, TodoistTask } from '../../services/todoist/todoist-api-client';
import { NewTodoistTask } from '../../services/todoist/todoist-payloads';
import { apiToken, hasApiToken } from './api-token';
import { FetchHttpClient } from './fetch-http-client';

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
