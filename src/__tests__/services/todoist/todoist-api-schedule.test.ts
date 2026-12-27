import { HttpRequest, HttpResponse } from '../../../services/http/http-client';
import { ClientContext, clientReplying, respondingWith, sentRequest } from '../../support/todoist-client-harness';

interface SentCommand {
  readonly type: string;
  readonly uuid: string;
  readonly args: Record<string, unknown>;
}

function commandIn(request: HttpRequest): SentCommand {
  return (JSON.parse(request.body ?? '') as { commands: SentCommand[] }).commands[0];
}

function answeringCommandsWith(status: unknown): ClientContext {
  return clientReplying((request): Promise<HttpResponse> => {
    const text = JSON.stringify({ sync_status: { [commandIn(request).uuid]: status } });
    return Promise.resolve({ status: 200, text });
  });
}

function bodyOf(context: ClientContext): unknown {
  return JSON.parse(sentRequest(context).body ?? '');
}

describe('TodoistApiClient reading priority, due date and completion time', () => {
  it('reads all of them off a task', async () => {
    const { client } = respondingWith(200, {
      id: 't1',
      content: 'Buy milk',
      priority: 4,
      due: { date: '2026-09-20T09:00:00Z', string: 'every day at 9', lang: 'en', is_recurring: true, timezone: 'Europe/Berlin' },
      completed_at: '2026-09-21T10:00:00.000000Z',
    });

    await expect(client.getTask('t1')).resolves.toMatchObject({
      priority: 4,
      due: {
        date: '2026-09-20T09:00:00Z',
        string: 'every day at 9',
        lang: 'en',
        isRecurring: true,
        timezone: 'Europe/Berlin',
      },
      completedAt: Date.parse('2026-09-21T10:00:00Z'),
    });
  });

  it.each([null, 'tomorrow', {}, { date: 'tomorrow' }])('reads %j as no due date rather than failing', async (due) => {
    const { client } = respondingWith(200, { id: 't1', content: 'Buy milk', due });

    expect((await client.getTask('t1'))?.due).toBeUndefined();
  });
});

describe('TodoistApiClient writing priority, due date and completion', () => {
  it('creates a task with a priority and a due date', async () => {
    const context = respondingWith(200, { id: 't1', content: 'Buy milk' });

    await context.client.createTask({ content: 'Buy milk', projectId: 'p1', priority: 3, dueDate: '2026-09-20' });

    expect(bodyOf(context)).toEqual({ content: 'Buy milk', project_id: 'p1', priority: 3, due_date: '2026-09-20' });
  });

  it('creates a recurring task from a rule alone', async () => {
    const context = respondingWith(200, { id: 't1', content: 'Buy milk' });

    await context.client.createTask({ content: 'Buy milk', projectId: 'p1', dueString: 'every day' });

    expect(bodyOf(context)).toMatchObject({ due_string: 'every day', due_lang: 'en' });
  });

  it('updates a priority', async () => {
    const context = respondingWith(200, {});

    await context.client.updateTaskPriority('t1', 4);

    expect(bodyOf(context)).toEqual({ priority: 4 });
  });

  it('sends date and recurrence together as one command', async () => {
    const context = answeringCommandsWith('ok');

    await context.client.updateTaskDue('t1', { date: '2026-09-20', string: 'every day', lang: 'en', isRecurring: true });

    expect(sentRequest(context).url).toBe('https://api.todoist.com/api/v1/sync');
    expect(commandIn(sentRequest(context))).toMatchObject({
      type: 'item_update',
      args: { id: 't1', due: { date: '2026-09-20', string: 'every day', lang: 'en', is_recurring: true } },
    });
  });

  it('clears a due date by the wording Todoist understands', async () => {
    const context = respondingWith(200, {});

    await context.client.clearTaskDue('t1');

    expect(bodyOf(context)).toEqual({ due_string: 'no date', due_lang: 'en' });
  });

  it('completes a task for good, with the time it was completed', async () => {
    const context = answeringCommandsWith('ok');

    await context.client.completeTaskForGood('t1', '2026-09-20T22:00:00.000Z');

    expect(commandIn(sentRequest(context))).toMatchObject({
      type: 'item_complete',
      args: { id: 't1', completed_at: '2026-09-20T22:00:00.000Z' },
    });
  });

  it('gives every command a uuid of its own', async () => {
    const context = answeringCommandsWith('ok');

    await context.client.completeTaskForGood('t1');
    await context.client.completeTaskForGood('t1');

    const [first, second] = context.send.mock.calls.map(([request]) => commandIn(request).uuid);
    expect(first).not.toBe(second);
  });

  it.each([
    [{ error: 'Date is invalid', http_code: 400 }, 'unexpected'],
    [{ error: 'Slow down', http_code: 429 }, 'rate-limited'],
    [{ error: 'Oops', http_code: 503 }, 'server-error'],
    [undefined, 'unexpected'],
  ])('reports a command answered with %j as %s, though the request itself succeeded', async (status, failure) => {
    await expect(answeringCommandsWith(status).client.completeTaskForGood('t1')).rejects.toMatchObject({ failure });
  });
});
