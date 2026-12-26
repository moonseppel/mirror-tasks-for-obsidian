import * as obsidian from 'obsidian';
import { TodoistCredentials } from '../../services/todoist/todoist-credentials';
import { Logger } from '../../utils/logger';
import { makePlugin, tfile } from '../support/plugin-harness';

const PROJECT = { id: 'p1', name: 'Errands', inbox_project: false };
const CHILD_NOTICE_REST =
  'tried to add a child to this task, but that is not supported by Todoist once the parent is ' +
  'completed. Reopening will allow the child to be synced in the next run. Child task title: Call';
const TASKBRIDGE_DATA = {
  relativeTaskSourcePath: 'Tasks.md',
  projectId: 'p1',
  syncIntervalMinutes: 0,
  taskLinks: [
    { blockId: 'tb-a1', providerTaskId: 't1', lastSyncedTitle: 'Buy milk', lastSyncedDescription: 'Oat', lastKnownFilePath: 'Tasks.md' },
    { blockId: 'tb-b2', providerTaskId: 't2', lastSyncedTitle: 'Done', lastSyncedDone: true, lastKnownFilePath: 'Tasks.md' },
  ],
};

interface RemoteTask {
  id: string;
  content: string;
  description: string;
  checked: boolean;
}

/** Answers the few Todoist endpoints a migration touches, out of memory. */
function fakeTodoist(tasks: RemoteTask[]): { requests: string[] } {
  const requests: string[] = [];
  const answer = (status: number, body: unknown) => ({ status, text: JSON.stringify(body) }) as obsidian.RequestUrlResponse;
  const payload = (task: RemoteTask) => ({ ...task, project_id: 'p1', labels: [], updated_at: '2026-01-01T00:00:00Z' });

  jest.spyOn(obsidian, 'requestUrl').mockImplementation(((request: obsidian.RequestUrlParam) => {
    const path = request.url.replace('https://api.todoist.com/api/v1', '').split('?')[0];
    const task = tasks.find(({ id }) => path === `/tasks/${id}`);
    requests.push(`${request.method} ${path}`);

    if (path === '/tasks') {
      return Promise.resolve(answer(200, { results: tasks.filter(({ checked }) => !checked).map(payload), next_cursor: null }));
    }

    if (path === '/projects') {
      return Promise.resolve(answer(200, { results: [PROJECT], next_cursor: null }));
    }

    if (task !== undefined && request.method === 'POST') {
      Object.assign(task, JSON.parse(String(request.body)));
    }

    return Promise.resolve(task === undefined ? answer(404, {}) : answer(200, payload(task)));
  }) as unknown as typeof obsidian.requestUrl);

  return { requests };
}

async function migratablePlugin(contents: Record<string, string>) {
  const context = makePlugin();
  const files = new Map(Object.keys(contents).map((path) => [path, tfile(path)]));

  Object.assign(context.vault, {
    getMarkdownFiles: () => [...files.values()],
    getAbstractFileByPath: (path: string) => files.get(path) ?? null,
    read: async (file: obsidian.TFile) => contents[file.path],
    cachedRead: async (file: obsidian.TFile) => contents[file.path],
    process: async (file: obsidian.TFile, revise: (content: string) => string) => {
      contents[file.path] = revise(contents[file.path]);
      file.stat = { ...file.stat, mtime: file.stat.mtime + 1 };
    },
  });
  context.loadData.mockResolvedValue(TASKBRIDGE_DATA);
  await context.plugin.onload();

  return context;
}

let notice: jest.SpyInstance;

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'info').mockImplementation();
  jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  jest.spyOn(TodoistCredentials.prototype, 'readToken').mockReturnValue('token');
  notice = jest.spyOn(obsidian, 'Notice').mockImplementation(() => undefined as unknown as obsidian.Notice);
});

afterEach(() => {
  jest.restoreAllMocks();
});

function vaultNotes(): Record<string, string> {
  return {
    'Tasks.md': '- [ ] Buy milk ^tb-a1\n\tOat\n- [x] Done ^tb-b2',
    'Elsewhere.md': 'See [[Tasks#^tb-a1]]',
  };
}

function remoteTasks(): RemoteTask[] {
  return [
    { id: 't1', content: 'Buy milk', description: 'Oat\n\nTaskBridge ID: ^tb-a1', checked: false },
    { id: 't2', content: 'Done', description: `TaskBridge ID: ^tb-b2\nTaskBridge ${CHILD_NOTICE_REST}`, checked: true },
  ];
}

describe('migrating a vault TaskBridge synced', () => {
  it('touches nothing until it is confirmed', async () => {
    const contents = vaultNotes();
    const { requests } = fakeTodoist(remoteTasks());

    const { plugin } = await migratablePlugin(contents);
    await plugin.syncTasks();

    expect(contents).toEqual(vaultNotes());
    expect(requests.filter((request) => request.startsWith('POST'))).toEqual([]);
  });

  it('rewrites every note and every task, open or completed, with one sync', async () => {
    const contents = vaultNotes();
    const tasks = remoteTasks();
    fakeTodoist(tasks);
    const { plugin } = await migratablePlugin(contents);

    await plugin.migration.confirm();

    expect(contents).toEqual({
      'Tasks.md': '- [ ] Buy milk ^mt-a1\n\tOat\n- [x] Done ^mt-b2',
      'Elsewhere.md': 'See [[Tasks#^mt-a1]]',
    });
    expect(tasks.map(({ description }) => description)).toEqual([
      'Oat\n\nMirror Tasks ID: ^mt-a1',
      `Mirror Tasks ID: ^mt-b2\nMirror Tasks ${CHILD_NOTICE_REST}`,
    ]);
  });

  it('reads none of its own changes back as an edit', async () => {
    const contents = vaultNotes();
    const { requests } = fakeTodoist(remoteTasks());
    const { plugin } = await migratablePlugin(contents);
    await plugin.migration.confirm();
    const migrated = { ...contents };
    requests.length = 0;

    await plugin.syncTasks();

    expect(contents).toEqual(migrated);
    expect(requests).toEqual(['GET /tasks']);
    expect([...plugin.taskLinks.values()].map(({ blockId, providerTaskId }) => [blockId, providerTaskId])).toEqual([
      ['mt-a1', 't1'],
      ['mt-b2', 't2'],
    ]);
  });

  it('says once that it is complete, and remembers having said so', async () => {
    fakeTodoist(remoteTasks());
    const { plugin, saveData } = await migratablePlugin(vaultNotes());

    await plugin.migration.confirm();
    await plugin.syncTasks();

    const complete = notice.mock.calls.filter(([text]) => String(text).includes('migration from TaskBridge is complete'));
    expect(complete).toHaveLength(1);
    expect(saveData).toHaveBeenLastCalledWith(expect.objectContaining({ migrationCompleted: true }));
  });
});
