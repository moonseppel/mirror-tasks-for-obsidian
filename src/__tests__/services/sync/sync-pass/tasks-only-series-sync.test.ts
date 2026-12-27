import { TaskLink, TaskLinkStore } from '../../../../services/sync/sync-state/task-links';
import { TaskSync, TaskSyncDependencies } from '../../../../services/sync/sync-pass/task-sync';
import { TaskLineCompleter } from '../../../../services/tasks-plugin/task-line-completer';
import { Logger } from '../../../../utils/logger';
import { FakeTodoist, StoredDue, StoredTask, makeTodoistSync, plainDue, recurringDue, settle } from '../../../support/fake-todoist';
import { FakeNote, PROJECT, TASK_ID } from '../../../support/sync-harness';

const RULE = 'every 2 months on the 15th';
const FOOTER = 'Mirror Tasks ID: ^mt-a1';
const DESCRIPTION = `${FOOTER}\nMirror Tasks could not add the recurrence of this task, because Todoist does not support it: ${RULE}`;
const LINE = `- [ ] Water 🔁 ${RULE} 📅 2026-09-15 ^mt-a1`;
const DONE = `- [x] Water 🔁 ${RULE} 📅 2026-09-15 ✅ 2026-09-14 ^mt-a1`;
const NEXT = `- [ ] Water 🔁 ${RULE} 📅 2026-11-15`;
/** Noon, so it is the same day in every time zone the tests may run in. */
const COMPLETED_AT = '2026-09-14T12:00:00Z';

/** Completes a line as the Tasks plugin does on 20 September 2026, the next occurrence above it. */
const completeAsTasksPlugin: TaskLineCompleter = (line) => {
  const indent = /^\s*/.exec(line)?.[0] ?? '';
  const isDataview = line.includes('[due::');
  const done = isDataview ? ' [completion:: 2026-09-20] ^' : ' ✅ 2026-09-20 ^';

  return [
    indent + line.trim().replace('2026-09-15', '2026-11-15').replace(/ \^\S+$/, ''),
    indent + line.trim().replace('[ ]', '[x]').replace(' ^', done),
  ];
};

interface Scenario {
  readonly note: FakeNote;
  readonly todoist: FakeTodoist;
  readonly task: StoredTask;
  readonly links: TaskLinkStore;
  readonly sync: TaskSync;
}

function scenario(
  content: string,
  completeTaskLine: TaskLineCompleter | undefined,
  options: { due?: StoredDue; link?: Partial<TaskLink>; overrides?: Partial<TaskSyncDependencies> } = {},
): Scenario {
  const note = new FakeNote(content);
  const todoist = new FakeTodoist();
  const links = new TaskLinkStore([
    {
      blockId: 'mt-a1',
      providerTaskId: TASK_ID,
      lastSyncedTitle: 'Water',
      lastSyncedDueDate: '2026-09-15',
      ...options.link,
    },
  ]);
  const task = todoist.add({
    id: TASK_ID,
    content: 'Water',
    description: DESCRIPTION,
    due: options.due ?? plainDue('2026-09-15'),
    checked: true,
    completed_at: COMPLETED_AT,
  });

  return { note, todoist, task, links, sync: makeTodoistSync(note, links, todoist, true, { completeTaskLine, ...options.overrides }) };
}

describe('TaskSync pulling the completion of a line whose recurrence only the Tasks plugin knows', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('adds the next occurrence, with the day the task was completed on in the completed line', async () => {
    const { sync, note } = scenario(LINE, completeAsTasksPlugin);

    await sync.run(PROJECT);

    expect(note.content).toBe(`${NEXT}\n${DONE}`);
  });

  it('adds it once and makes it a task of its own', async () => {
    const { sync, note, todoist } = scenario(LINE, completeAsTasksPlugin);

    await settle(sync);

    expect(note.content).toMatch(/^- \[ \] Water 🔁 every 2 months on the 15th 📅 2026-11-15 \^mt-\S+\n- \[x\] [^\n]+$/);
    expect([...todoist.tasks.values()].filter((task) => !task.checked)).toMatchObject([
      { content: 'Water', due: { date: '2026-11-15' } },
    ]);
  });

  it('puts it below the completed line where the Tasks plugin is set to', async () => {
    const { sync, note } = scenario(LINE, (line, path) => [...(completeAsTasksPlugin(line, path) ?? [])].reverse());

    await sync.run(PROJECT);

    expect(note.content).toBe(`${DONE}\n${NEXT}`);
  });

  it('works with fields in the Dataview format', async () => {
    const line = `- [ ] Water [repeat:: ${RULE}] [due:: 2026-09-15] ^mt-a1`;
    const { sync, note } = scenario(line, completeAsTasksPlugin, {
      overrides: { readFieldFormat: () => Promise.resolve('dataview') },
    });

    await sync.run(PROJECT);

    expect(note.content).toBe(
      [
        `- [ ] Water [repeat:: ${RULE}] [due:: 2026-11-15]`,
        `- [x] Water [repeat:: ${RULE}] [due:: 2026-09-15] [completion:: 2026-09-14] ^mt-a1`,
      ].join('\n'),
    );
  });

  it('leaves the description and the sub-tasks with the completed line', async () => {
    const below = '\n\tMy notes\n\t- [x] Child\nEnd';
    const { sync, note, task } = scenario(`Start\n${LINE}${below}`, completeAsTasksPlugin, {
      link: { lastSyncedDescription: 'My notes' },
    });
    task.description = `My notes\n\n${DESCRIPTION}`;

    await sync.run(PROJECT);

    expect(note.content).toBe(`Start\n${NEXT}\n${DONE}${below}`);
  });

  it('copies what was changed in Todoist in the meantime into the next occurrence', async () => {
    const { sync, note, task } = scenario(LINE, completeAsTasksPlugin);
    Object.assign(task, { content: 'Water all', labels: ['garden'] });

    await sync.run(PROJECT);

    expect(note.content.split('\n')[0]).toBe(`- [ ] Water all #garden 🔁 ${RULE} 📅 2026-11-15`);
  });

  it('only checks the line where the Tasks plugin cannot be asked', async () => {
    const { sync, note } = scenario(LINE, () => undefined);

    await settle(sync);

    expect(note.content).toBe(DONE);
  });

  it('never asks for a task that recurs in Todoist and was completed for good there', async () => {
    const complete = jest.fn(completeAsTasksPlugin);
    const { sync, note } = scenario('- [ ] Water 🔁 every day 📅 2026-09-15 ^mt-a1', complete, {
      due: recurringDue('every day', 'en', '2026-09-15'),
      link: { lastSyncedRecurrence: 'every day' },
    });

    await settle(sync);

    expect(complete).not.toHaveBeenCalled();
    expect(note.content).toBe('- [x] Water 🔁 every day 📅 2026-09-15 ✅ 2026-09-14 ^mt-a1');
  });

  it('never asks for a line that does not recur', async () => {
    const complete = jest.fn(completeAsTasksPlugin);
    const { sync } = scenario('- [ ] Water 📅 2026-09-15 ^mt-a1', complete);

    await settle(sync);

    expect(complete).not.toHaveBeenCalled();
  });

  it('hands the description of a line that is to be deleted to the next occurrence', async () => {
    const { sync, note, task } = scenario(`${LINE}\n\tMy notes`, () => [NEXT], {
      link: { lastSyncedDescription: 'My notes' },
    });
    task.description = `My notes\n\n${DESCRIPTION}`;

    await sync.run(PROJECT);

    expect(note.content).toBe(`${NEXT}\n\tMy notes`);
  });

  it.each([
    ['the next occurrence in its place', [NEXT], `Start\n${NEXT}\nEnd`],
    ['nothing', [], 'Start\nEnd'],
  ])('removes a completed line that is to be deleted, leaving %s and the task in Todoist', async (_case, lines, expected) => {
    const { sync, note, links, todoist } = scenario(`Start\n${LINE}\nEnd`, () => lines);

    await sync.run(PROJECT);

    expect(note.content).toBe(expected);
    expect(links.get('mt-a1')).toBeUndefined();
    expect(todoist.writes).toEqual([]);
  });
});
