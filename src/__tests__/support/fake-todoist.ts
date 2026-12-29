import { HttpClient, HttpRequest, HttpResponse } from '../../services/http/http-client';
import { TaskLinkStore } from '../../services/sync/sync-state/task-links';
import { TaskSync, TaskSyncDependencies } from '../../services/sync/sync-pass/task-sync';
import { TodoistApiClient } from '../../services/todoist/todoist-api-client';
import { TodoistProvider } from '../../services/todoist/todoist-provider';
import { FakeNote, PROJECT, SOLE_PATH } from './sync-harness';
import { newTaskSync } from './task-sync-defaults';

type Payload = Record<string, unknown>;

export interface StoredDue {
  date: string;
  string: string;
  lang: string;
  is_recurring: boolean;
  timezone: string | null;
}

export interface StoredTask {
  id: string;
  content: string;
  description: string;
  project_id: string;
  parent_id: string | null;
  labels: string[];
  priority: number;
  due: StoredDue | null;
  checked: boolean;
  completed_at: string | null;
  updated_at: string;
}

/** The date a rule sent without one starts at, whatever the rule says. */
export const FIRST_DATE = '2026-09-01';

/**
 * Todoist in memory, behaving the way the integration tests show the real one does wherever the sync
 * depends on it, so the real provider and sync engine can be run against it together.
 */
export class FakeTodoist implements HttpClient {
  readonly tasks = new Map<string, StoredTask>();
  /** Every request but the reads, as method and path, so a test can tell that nothing was written. */
  readonly writes: string[] = [];
  /** The id of every task that was read on its own, rather than with its project's list. */
  readonly lookups: string[] = [];
  /** The time a change counts as made at. */
  now = 0;
  /** The recurring tasks whose current occurrence is their last. */
  readonly endingSeries = new Set<string>();
  /** Picks the requests Todoist fails to answer. */
  isFailing: (method: string, path: string) => boolean = () => false;

  async send(request: HttpRequest): Promise<HttpResponse> {
    const url = new URL(request.url);
    const path = url.pathname.replace('/api/v1', '');
    const payload = request.body === undefined ? {} : (JSON.parse(request.body) as Payload);

    if (this.isFailing(request.method, path)) {
      return { status: 503, text: '' };
    }

    if (request.method !== 'GET') {
      this.writes.push(`${request.method} ${path}`);
    }

    const lookedUp = /^\/tasks\/(.+)$/.exec(path)?.[1];

    if (request.method === 'GET' && lookedUp !== undefined) {
      this.lookups.push(lookedUp);
    }

    const answer = this.answer(request.method, path, payload, url.searchParams.get('project_id'));

    return { status: answer === undefined ? 404 : 200, text: JSON.stringify(answer ?? {}) };
  }

  add(task: Partial<StoredTask> & Pick<StoredTask, 'id' | 'content'>): StoredTask {
    const stored: StoredTask = {
      description: '',
      project_id: PROJECT,
      parent_id: null,
      labels: [],
      priority: 1,
      due: null,
      checked: false,
      completed_at: null,
      updated_at: new Date(this.now).toISOString(),
      ...task,
    };
    this.tasks.set(stored.id, stored);

    return stored;
  }

  /** The one task whose title is given. */
  titled(content: string): StoredTask {
    const [found, ...others] = [...this.tasks.values()].filter((task) => task.content === content);

    if (found === undefined || others.length > 0) {
      throw new Error(`Expected exactly one task titled "${content}".`);
    }

    return found;
  }

  private answer(method: string, path: string, payload: Payload, projectId: string | null): unknown {
    const [, resource, id, action] = path.split('/');

    if (resource === 'sync') {
      return this.runCommand((payload.commands as Payload[])[0]);
    }

    if (resource === 'projects') {
      return { results: [{ id: PROJECT, name: 'Inbox', inbox_project: true }], next_cursor: null };
    }

    if (id === undefined) {
      return method === 'POST'
        ? this.create(payload)
        : { results: this.activeTasksIn(projectId), next_cursor: null };
    }

    const task = this.tasks.get(id);

    if (method === 'DELETE') {
      return this.delete(id);
    }

    return task === undefined || method === 'GET' ? task : this.change(task, action, payload);
  }

  private activeTasksIn(projectId: string | null): StoredTask[] {
    return [...this.tasks.values()].filter((task) => !task.checked && task.project_id === projectId);
  }

  private create(payload: Payload): StoredTask {
    const task = this.add({ id: `task-${this.tasks.size + 1}`, content: '' });

    return this.update(task, payload);
  }

  /** Deleting a task takes everything nested under it along. */
  private delete(id: string): unknown {
    const deleted = this.tasks.delete(id);
    const children = [...this.tasks.values()].filter((task) => task.parent_id === id);

    children.forEach((child) => this.delete(child.id));
    return deleted ? {} : undefined;
  }

  private change(task: StoredTask, action: string | undefined, payload: Payload): StoredTask {
    switch (action) {
      case 'close':
        return this.close(task);
      case 'move':
        return this.touch(task, movedTo(payload));
      case 'reopen':
        return this.touch(task, { checked: false, completed_at: null });
      default:
        return this.update(task, payload);
    }
  }

  private close(task: StoredTask): StoredTask {
    return task.due?.is_recurring === true && !this.endingSeries.has(task.id)
      ? this.touch(task, { due: { ...task.due, date: dayAfter(task.due.date) } })
      : this.complete(task, new Date(this.now).toISOString());
  }

  private complete(task: StoredTask, completedAt: string): StoredTask {
    return this.touch(task, { checked: true, completed_at: completedAt });
  }

  private update(task: StoredTask, payload: Payload): StoredTask {
    const { due_string: dueString, due_date: dueDate, due_lang: lang, description, ...rest } = payload;
    const changes: Partial<StoredTask> = { ...rest };

    if (typeof description === 'string') {
      changes.description = description.trim();
    }

    if (typeof dueDate === 'string') {
      changes.due = plainDue(dueDate);
    } else if (typeof dueString === 'string') {
      changes.due = dueString === 'no date' ? null : recurringDue(dueString, String(lang));
    }

    return this.touch(task, changes);
  }

  private runCommand(command: Payload): unknown {
    const args = command.args as Payload;
    const task = this.tasks.get(String(args.id));
    const uuid = String(command.uuid);

    if (task === undefined) {
      return { sync_status: { [uuid]: { error: 'Item not found', http_code: 400 } } };
    }

    if (command.type === 'item_complete') {
      this.complete(task, typeof args.completed_at === 'string' ? args.completed_at : new Date(this.now).toISOString());
    } else {
      this.touch(task, { due: { timezone: null, ...(args.due as Omit<StoredDue, 'timezone'>) } });
    }

    return { sync_status: { [uuid]: 'ok' } };
  }

  private touch(task: StoredTask, changes: Partial<StoredTask>): StoredTask {
    return Object.assign(task, changes, { updated_at: new Date(this.now).toISOString() });
  }
}

function movedTo({ parent_id: parentId, project_id: projectId }: Payload): Partial<StoredTask> {
  return typeof parentId === 'string'
    ? { parent_id: parentId }
    : { parent_id: null, project_id: String(projectId) };
}

export function plainDue(date: string): StoredDue {
  return { date, string: date, lang: 'en', is_recurring: false, timezone: null };
}

export function recurringDue(rule: string, lang = 'en', date = FIRST_DATE): StoredDue {
  return { date, string: rule, lang, is_recurring: true, timezone: null };
}

export function dayAfter(date: string): string {
  const next = new Date(`${date.slice(0, 10)}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);

  return next.toISOString().slice(0, 10) + date.slice(10);
}

/** The real sync engine and Todoist provider over a note and Todoist in memory. */
export function makeTodoistSync(
  note: FakeNote,
  links: TaskLinkStore,
  todoist: FakeTodoist,
  isTasksPluginEnabled = true,
  overrides: Partial<TaskSyncDependencies> = {},
): TaskSync {
  return newTaskSync({
    filesInScope: () => [SOLE_PATH],
    noteFor: () => note,
    provider: new TodoistProvider(new TodoistApiClient(todoist, () => 'token')),
    links,
    isTasksPluginEnabled: () => Promise.resolve(isTasksPluginEnabled),
    ...overrides,
  });
}

/** Runs until a run changes nothing, which every scenario has to reach. */
export async function settle(sync: TaskSync): Promise<void> {
  for (let run = 0; run < 5; run += 1) {
    const { pushed, pulled, created, removedLine, recreatedTask } = await sync.run(PROJECT);

    if (pushed + pulled + created + removedLine + recreatedTask === 0) {
      return;
    }
  }

  throw new Error('The sync never settled.');
}
