import { TaskLink, TaskLinkStore } from '../../../../services/sync/sync-state/task-links';
import { TaskSync } from '../../../../services/sync/sync-pass/task-sync';
import { Logger } from '../../../../utils/logger';
import { FakeTodoist, StoredTask, makeTodoistSync, settle } from '../../../support/fake-todoist';
import { FakeNote, PROJECT } from '../../../support/sync-harness';

const LINE = '- [ ] Water #garden ⏫ 🔁 every day 📅 2026-09-20 ^mt-a1\n\tMy notes';
const AGREED: TaskLink = {
  blockId: 'mt-a1',
  providerTaskId: 'deleted',
  lastSyncedTitle: 'Water',
  lastSyncedDone: false,
  lastSyncedDescription: 'My notes',
  lastSyncedTags: ['garden'],
  lastSyncedPriority: 'high',
  lastSyncedDueDate: '2026-09-20',
  lastSyncedRecurrence: 'every day',
};

interface Scenario {
  readonly note: FakeNote;
  readonly todoist: FakeTodoist;
  readonly sync: TaskSync;
}

/** A line whose task is gone from Todoist, agreed on as given and reading as given now. */
function scenario(content: string, link: TaskLink = AGREED, isTasksPluginEnabled = true): Scenario {
  const note = new FakeNote(content);
  const todoist = new FakeTodoist();

  return { note, todoist, sync: makeTodoistSync(note, new TaskLinkStore([link]), todoist, isTasksPluginEnabled) };
}

function soleTask(todoist: FakeTodoist): StoredTask {
  expect(todoist.tasks.size).toBe(1);
  return [...todoist.tasks.values()][0];
}

describe('TaskSync with a task deleted in Todoist', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const UNCHANGED = {
    content: 'Water',
    description: 'My notes\n\nMirror Tasks ID: ^mt-a1',
    labels: ['garden'],
    priority: 4,
    checked: false,
    due: { date: '2026-09-20', string: 'every day', is_recurring: true },
  };

  const CHANGES: ReadonlyArray<readonly [string, string, object]> = [
    ['title', LINE.replace('Water', 'Water all'), { content: 'Water all' }],
    ['checkbox', LINE.replace('[ ]', '[x]'), { checked: true }],
    ['description', LINE.replace('My notes', 'New notes'), { description: 'New notes\n\nMirror Tasks ID: ^mt-a1' }],
    ['tags', LINE.replace('#garden', '#garden #home'), { labels: ['garden', 'home'] }],
    ['priority', LINE.replace('⏫', '🔽'), { priority: 2 }],
    ['due date', LINE.replace('2026-09-20', '2026-10-01'), { due: { ...UNCHANGED.due, date: '2026-10-01' } }],
    ['recurrence', LINE.replace('every day', 'every week'), { due: { ...UNCHANGED.due, string: 'every week' } }],
  ];

  it.each(CHANGES)('creates it again with every field of a line whose %s changed', async (_field, content, changed) => {
    const { sync, note, todoist } = scenario(content);

    expect(await sync.run(PROJECT)).toMatchObject({ recreatedTask: 1, removedLine: 0 });
    await settle(sync);

    expect(note.content).toBe(content);
    expect(soleTask(todoist)).toMatchObject({ ...UNCHANGED, ...changed });
  });

  it.each(CHANGES)('completes the new task later when a request for a changed %s fails', async (_field, content, changed) => {
    const { sync, note, todoist } = scenario(content);
    todoist.isFailing = (_method, path) => path === '/sync' || path.endsWith('/close');

    await sync.run(PROJECT);
    todoist.isFailing = () => false;
    await settle(sync);

    expect(note.content).toBe(content);
    expect(soleTask(todoist)).toMatchObject({ ...UNCHANGED, ...changed });
  });

  it.each<[string, string, TaskLink]>([
    ['nothing changed', LINE, AGREED],
    ['highest and high are the same to Todoist', LINE.replace('⏫', '🔺'), AGREED],
    ['Todoist strips the description', LINE.replace('My notes', '\tMy notes'), {
      ...AGREED,
      lastSyncedDescription: 'My notes',
    }],
    ['Todoist does not support the rule', LINE.replace('every day', 'every 2 months on the 15th'), {
      ...AGREED,
      lastSyncedRecurrence: undefined,
    }],
    ['nothing but the title was ever agreed on', '- [ ] Water ^mt-a1', {
      blockId: 'mt-a1',
      providerTaskId: 'deleted',
      lastSyncedTitle: 'Water',
    }],
  ])('removes the line when %s', async (_case, content, link) => {
    const { sync, note, todoist } = scenario(content, link);

    expect(await sync.run(PROJECT)).toMatchObject({ recreatedTask: 0, removedLine: 1 });

    expect(note.content).not.toContain('Water');
    expect(todoist.tasks.size).toBe(0);
  });

  it('ignores the fields of the Tasks plugin while it is off', async () => {
    const line = '- [ ] Water 📅 2026-10-01 ^mt-a1';
    const { sync } = scenario(line, { blockId: 'mt-a1', providerTaskId: 'deleted', lastSyncedTitle: 'Water 📅 2026-10-01', lastSyncedDueDate: '2026-09-20' }, false);

    expect(await sync.run(PROJECT)).toMatchObject({ recreatedTask: 0, removedLine: 1 });
  });
});
