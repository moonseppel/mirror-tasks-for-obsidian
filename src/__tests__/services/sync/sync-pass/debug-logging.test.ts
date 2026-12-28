import { TaskLinkStore } from '../../../../services/sync/sync-state/task-links';
import { setDebugLogging } from '../../../../utils/logger';
import { FakeNote, PROJECT, TASK_ID, makeSync, projectExists, remoteTasks } from '../../../support/sync-harness';
import { VALID_USER, clientReplying } from '../../../support/todoist-client-harness';

const PRIVATE = 'PRIVATE-NOTE-TEXT';
const TOKEN = 'PRIVATE-API-TOKEN';

function everythingLogged(): () => string {
  const levels = ['debug', 'info', 'warn', 'error'] as const;
  const spies = levels.map((level) => jest.spyOn(console, level).mockImplementation());

  return () => JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
}

async function syncTouchingEveryField(): Promise<void> {
  const links = new TaskLinkStore([
    { blockId: 'mt-a1', providerTaskId: TASK_ID, lastSyncedTitle: `${PRIVATE} title` },
  ]);
  const note = new FakeNote(
    [
      `- [ ] ${PRIVATE} title #${PRIVATE}tag ^mt-a1`,
      `\t${PRIVATE} description`,
      `- [ ] ${PRIVATE} brand new`,
    ].join('\n'),
  );
  const sync = makeSync(note, links, {
    listTasks: remoteTasks({
      id: TASK_ID,
      title: `${PRIVATE} renamed`,
      description: [`${PRIVATE} remote description`, '', 'Mirror Tasks ID: ^mt-a1'].join('\n'),
      embeddedBlockId: 'mt-a1',
    }),
    listProjects: projectExists,
    createTask: (task) => Promise.resolve({ id: 'new-task', title: task.title }),
    updateTaskDescription: () => Promise.resolve(),
    updateTaskLabels: () => Promise.resolve(),
  });

  await sync.run(PROJECT);
}

describe('Debug logging', () => {
  beforeEach(() => {
    setDebugLogging(true);
  });

  afterEach(() => {
    setDebugLogging(false);
    jest.restoreAllMocks();
  });

  it('records sync decisions by block id', async () => {
    const logged = everythingLogged();

    await syncTouchingEveryField();

    expect(logged()).toContain('mt-a1');
  });

  it('records the scope settings a run applied when it starts', async () => {
    const logged = everythingLogged();
    const note = new FakeNote('- [ ] Buy milk ^mt-a1');
    const links = new TaskLinkStore([{ blockId: 'mt-a1', providerTaskId: TASK_ID, lastSyncedTitle: 'Buy milk' }]);
    const sync = makeSync(
      note,
      links,
      { listTasks: remoteTasks({ id: TASK_ID, title: 'Buy milk' }) },
      { describeScope: () => ({ location: 'Tasks', wholeVault: false, tagFilter: true, ignorePatterns: '*.conflict.md' }) },
    );

    await sync.run(PROJECT);

    expect(logged()).toContain('"ignorePatterns":"*.conflict.md"');
  });

  it('never records a title, description, tag or any other note text', async () => {
    const logged = everythingLogged();

    await syncTouchingEveryField();

    expect(logged()).not.toContain(PRIVATE);
  });

  it('never records the title of a task up for deletion or deleted on request', async () => {
    const logged = everythingLogged();
    const sync = makeSync(new FakeNote(''), new TaskLinkStore(), {
      listTasks: remoteTasks(
        { id: 'chosen', title: `${PRIVATE} one`, embeddedBlockId: 'mt-1' },
        { id: 'pending', title: `${PRIVATE} two`, embeddedBlockId: 'mt-2' },
      ),
      removeTask: () => Promise.resolve(),
    });

    const { pendingRemovals } = await sync.runForCleanup(PROJECT, new Set(['chosen']));

    expect(pendingRemovals.map(({ title }) => title)).toEqual([`${PRIVATE} two`]);
    expect(logged()).toContain('chosen');
    expect(logged()).not.toContain(PRIVATE);
  });

  it('records each Todoist request with its path and status', async () => {
    const logged = everythingLogged();
    const context = clientReplying(() => Promise.resolve({ status: 200, text: JSON.stringify(VALID_USER) }), TOKEN);

    await context.client.fetchUser();

    expect(logged()).toContain('"path":"/user","status":200');
  });

  it('never records the API token', async () => {
    const logged = everythingLogged();
    const context = clientReplying(() => Promise.resolve({ status: 200, text: JSON.stringify(VALID_USER) }), TOKEN);

    await context.client.fetchUser();

    expect(logged()).not.toContain(TOKEN);
  });
});
