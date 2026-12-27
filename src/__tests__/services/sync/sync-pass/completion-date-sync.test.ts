import { TaskSync } from '../../../../services/sync/sync-pass/task-sync';
import { TaskLink, TaskLinkStore } from '../../../../services/sync/sync-state/task-links';
import { Logger } from '../../../../utils/logger';
import { FakeTodoist, StoredTask, makeTodoistSync } from '../../../support/fake-todoist';
import { FakeNote, PROJECT, TASK_ID } from '../../../support/sync-harness';

/** Late in the evening on this device, where a day taken from UTC would often be another one. */
const COMPLETED_AT = new Date(2026, 8, 20, 23, 30).toISOString();
const MIDNIGHT = new Date(2026, 8, 20).toISOString();

interface Scenario {
  readonly note: FakeNote;
  readonly todoist: FakeTodoist;
  readonly links: TaskLinkStore;
  readonly sync: TaskSync;
}

function scenario(line: string, task: Partial<StoredTask>, link: Partial<TaskLink> = {}): Scenario {
  const note = new FakeNote(line);
  const todoist = new FakeTodoist();
  const links = new TaskLinkStore([{ blockId: 'mt-a1', providerTaskId: TASK_ID, lastSyncedTitle: 'Water', ...link }]);
  todoist.add({ id: TASK_ID, content: 'Water', description: 'Mirror Tasks ID: ^mt-a1', ...task });

  return { note, todoist, links, sync: makeTodoistSync(note, links, todoist) };
}

describe('TaskSync syncing the completion date', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('sends the date of the line along with the completion, as midnight on this device', async () => {
    const { sync, todoist } = scenario('- [x] Water ✅ 2026-09-20 ^mt-a1', {});

    await sync.run(PROJECT);

    expect(todoist.titled('Water')).toMatchObject({ checked: true, completed_at: MIDNIGHT });
  });

  it.each(['- [x] Water ^mt-a1', '- [x] Water ✅ 2026-02-31 ^mt-a1'])(
    'leaves the time to Todoist and the line alone where it names no real date: %s',
    async (line) => {
      const { sync, todoist, note } = scenario(line, {});
      todoist.now = Date.parse(COMPLETED_AT);

      await sync.run(PROJECT);

      expect(todoist.titled('Water')).toMatchObject({ checked: true, completed_at: COMPLETED_AT });
      expect(note.saves).toBe(0);
    },
  );

  it('writes the date together with the checkbox when the task was completed in Todoist', async () => {
    const { sync, note } = scenario('- [ ] Water ^mt-a1', { checked: true, completed_at: COMPLETED_AT });

    await sync.run(PROJECT);

    expect(note.content).toBe('- [x] Water ✅ 2026-09-20 ^mt-a1');
  });

  it('removes the date again when the task is reopened in Todoist', async () => {
    const { sync, note } = scenario('- [x] Water 🔼 ✅ 2026-09-20 ^mt-a1', { priority: 3 }, { lastSyncedDone: true, lastSyncedPriority: 'medium' });

    await sync.run(PROJECT);

    expect(note.content).toBe('- [ ] Water 🔼 ^mt-a1');
  });

  it('keeps a date edited after the completion in the note only', async () => {
    const { sync, note, todoist } = scenario(
      '- [x] Water ✅ 2026-09-25 ^mt-a1',
      { checked: true, completed_at: COMPLETED_AT },
      { lastSyncedDone: true },
    );

    await sync.run(PROJECT);

    expect(todoist.writes).toEqual([]);
    expect(note.saves).toBe(0);
  });

  it('writes the checkbox alone while the Tasks plugin is off', async () => {
    const { note, todoist, links } = scenario('- [ ] Water ^mt-a1', { checked: true, completed_at: COMPLETED_AT });

    await makeTodoistSync(note, links, todoist, false).run(PROJECT);

    expect(note.content).toBe('- [x] Water ^mt-a1');
  });
});
