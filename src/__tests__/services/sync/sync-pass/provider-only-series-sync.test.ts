import { TaskLink, TaskLinkStore } from '../../../../services/sync/sync-state/task-links';
import { TaskSync } from '../../../../services/sync/sync-pass/task-sync';
import { Logger } from '../../../../utils/logger';
import { FakeTodoist, StoredDue, StoredTask, makeTodoistSync, plainDue, recurringDue, settle } from '../../../support/fake-todoist';
import { FakeNote, PROJECT, TASK_ID } from '../../../support/sync-harness';

const FOOTER = 'Mirror Tasks ID: ^mt-a1';
const IN_NOTE = 'Mirror Tasks could not add the recurrence of this task, because it could not read the rule set in Todoist: ';
const DUE = '2026-09-20';
const NEXT_DUE = '2026-09-21';
const UNSUPPORTED = recurringDue('every 3rd workday', 'en', DUE);
const SUPPORTED = recurringDue('every day', 'en', DUE);
const CLOSE = `POST /tasks/${TASK_ID}/close`;
const NOTICE = `\n\t${IN_NOTE}every 3rd workday`;

interface Scenario {
  readonly note: FakeNote;
  readonly todoist: FakeTodoist;
  readonly task: StoredTask;
  readonly links: TaskLinkStore;
  readonly sync: TaskSync;
}

function scenario(content: string, due: StoredDue, link: Partial<TaskLink> = {}): Scenario {
  const note = new FakeNote(content);
  const todoist = new FakeTodoist();
  const links = new TaskLinkStore([
    { blockId: 'mt-a1', providerTaskId: TASK_ID, lastSyncedTitle: 'Water', lastSyncedDueDate: DUE, ...link },
  ]);
  const task = todoist.add({ id: TASK_ID, content: 'Water', description: FOOTER, due });

  return { note, todoist, task, links, sync: makeTodoistSync(note, links, todoist) };
}

function closesOf(todoist: FakeTodoist): string[] {
  return todoist.writes.filter((write) => write === CLOSE);
}

describe('TaskSync completing a line whose recurrence only Todoist knows', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['done', `- [x] Water 📅 ${DUE} ✅ ${DUE} ^mt-a1`],
    ['cancelled', `- [-] Water 📅 ${DUE} ❌ ${DUE} ^mt-a1`],
    ['in progress', `- [/] Water 📅 ${DUE} ^mt-a1`],
  ])('moves the task on once and opens a line marked %s again with the next date', async (_mark, line) => {
    const { sync, note, todoist, task } = scenario(line + NOTICE, UNSUPPORTED);

    await settle(sync);

    expect(note.content).toBe(`- [ ] Water 📅 ${NEXT_DUE} ^mt-a1${NOTICE}`);
    expect(task).toMatchObject({ checked: false, due: { date: NEXT_DUE, string: 'every 3rd workday' } });
    expect(todoist.writes).toEqual([CLOSE]);
  });

  it('does all of it in a single run', async () => {
    const { sync, note } = scenario(`- [x] Water 📅 ${DUE} ✅ ${DUE} ^mt-a1${NOTICE}`, UNSUPPORTED);

    await sync.run(PROJECT);

    expect(note.content).toBe(`- [ ] Water 📅 ${NEXT_DUE} ^mt-a1${NOTICE}`);
  });

  it('keeps the Dataview format of the line', async () => {
    const { note, links, todoist } = scenario(
      `- [x] Water [due:: ${DUE}] [completion:: ${DUE}] ^mt-a1${NOTICE}`,
      UNSUPPORTED,
    );
    const sync = makeTodoistSync(note, links, todoist, true, { readFieldFormat: () => Promise.resolve('dataview') });

    await settle(sync);

    expect(note.content).toBe(`- [ ] Water [due:: ${NEXT_DUE}] ^mt-a1${NOTICE}`);
  });

  it('keeps a series going whose rule the line only gets in the same run', async () => {
    const { sync, note, todoist, task } = scenario(`- [x] Water 📅 ${DUE} ✅ ${DUE} ^mt-a1`, SUPPORTED);

    await settle(sync);

    expect(note.content).toBe(`- [ ] Water 🔁 every day 📅 ${NEXT_DUE} ^mt-a1`);
    expect(task.checked).toBe(false);
    expect(closesOf(todoist)).toHaveLength(1);
  });

  it('completes a task for good whose rule was taken out of the line along with completing it', async () => {
    const line = `- [x] Water 📅 ${DUE} ✅ ${DUE} ^mt-a1`;
    const { sync, note, todoist, task } = scenario(line, SUPPORTED, { lastSyncedRecurrence: 'every day' });

    await settle(sync);

    expect(note.content).toBe(line);
    expect(task).toMatchObject({ checked: true, due: { is_recurring: false } });
    expect(closesOf(todoist)).toEqual([]);
  });

  it.each([
    ['both sides know', 'every day', SUPPORTED, { lastSyncedRecurrence: 'every day' }],
    ['Todoist does not support', 'every 2 months on the 15th', plainDue(DUE), {}],
    ['neither side can read on the other', 'every 2 months on the 15th', UNSUPPORTED, {}],
  ])('still completes a line for good that has a rule %s', async (_case, rule, due, link) => {
    const { sync, note, todoist, task } = scenario(`- [x] Water 🔁 ${rule} 📅 ${DUE} ✅ ${DUE} ^mt-a1`, due, link);

    await sync.run(PROJECT);

    expect(note.content.split('\n')[0]).toBe(`- [x] Water 🔁 ${rule} 📅 ${DUE} ✅ ${DUE} ^mt-a1`);
    expect(task.checked).toBe(true);
    expect(closesOf(todoist)).toEqual([]);
  });

  it('leaves the line checked once the series has ended', async () => {
    const line = `- [x] Water 📅 ${DUE} ✅ ${DUE} ^mt-a1${NOTICE}`;
    const { sync, note, todoist, task, links } = scenario(line, UNSUPPORTED);
    todoist.endingSeries.add(TASK_ID);

    await settle(sync);

    expect(note.content).toBe(line);
    expect(task.checked).toBe(true);
    expect(links.get('mt-a1')?.lastSyncedDone).toBe(true);
  });

  it('never completes a second occurrence when the task cannot be read after the first', async () => {
    const { sync, note, todoist } = scenario(`- [x] Water 📅 ${DUE} ✅ ${DUE} ^mt-a1${NOTICE}`, UNSUPPORTED);
    todoist.isFailing = (method, path) => method === 'GET' && path === `/tasks/${TASK_ID}`;

    await sync.run(PROJECT);
    todoist.isFailing = () => false;
    await settle(sync);

    expect(closesOf(todoist)).toHaveLength(1);
    expect(note.content).toBe(`- [ ] Water 📅 ${NEXT_DUE} ^mt-a1${NOTICE}`);
  });

  it('works for a task living in another project too', async () => {
    const { sync, note, todoist, task } = scenario(`- [x] Water 📅 ${DUE} ✅ ${DUE} ^mt-a1${NOTICE}`, UNSUPPORTED);
    task.project_id = 'elsewhere';

    await settle(sync);

    expect(note.content).toBe(`- [ ] Water 📅 ${NEXT_DUE} ^mt-a1${NOTICE}`);
    expect(closesOf(todoist)).toHaveLength(1);
  });
});
