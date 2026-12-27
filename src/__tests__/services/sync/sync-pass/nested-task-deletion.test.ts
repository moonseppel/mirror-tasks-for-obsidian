import { TaskLink, TaskLinkStore } from '../../../../services/sync/sync-state/task-links';
import { TaskSync } from '../../../../services/sync/sync-pass/task-sync';
import { Logger } from '../../../../utils/logger';
import { FakeTodoist, StoredTask, makeTodoistSync, settle } from '../../../support/fake-todoist';
import { FakeNote, PROJECT } from '../../../support/sync-harness';

interface Scenario {
  readonly note: FakeNote;
  readonly todoist: FakeTodoist;
  readonly links: TaskLinkStore;
  readonly sync: TaskSync;
}

/** Links named by title, block id and parent; every task is gone from Todoist unless a test adds it. */
function scenario(lines: readonly string[], links: ReadonlyArray<Partial<TaskLink> & Pick<TaskLink, 'blockId' | 'lastSyncedTitle'>>): Scenario {
  const note = new FakeNote(lines.join('\n'));
  const todoist = new FakeTodoist();
  const store = new TaskLinkStore(links.map((link) => ({ providerTaskId: `old-${link.blockId}`, ...link })));

  return { note, todoist, links: store, sync: makeTodoistSync(note, store, todoist) };
}

const PARENT = { blockId: 'mt-p', lastSyncedTitle: 'Parent' };
const CHILD = { blockId: 'mt-c', lastSyncedTitle: 'Child', lastSyncedParentBlockId: 'mt-p' };
const GRANDCHILD = { blockId: 'mt-g', lastSyncedTitle: 'Grandchild', lastSyncedParentBlockId: 'mt-c' };

function parentOf(todoist: FakeTodoist, title: string): string | undefined {
  const parentId = todoist.titled(title).parent_id;

  return parentId === null ? undefined : todoist.tasks.get(parentId)?.content;
}

function titles(todoist: FakeTodoist): string[] {
  return [...todoist.tasks.values()].map((task: StoredTask) => task.content);
}

describe('TaskSync with a task deleted in Todoist along with its sub-tasks', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('creates the sub-tasks of a changed parent again at every depth, without waiting', async () => {
    const lines = ['- [ ] New parent ^mt-p', '\t- [ ] Child ^mt-c', '\t\tNotes', '\t\t- [ ] Grandchild ^mt-g'];
    const { sync, note, todoist } = scenario(lines, [PARENT, { ...CHILD, lastSyncedDescription: 'Notes' }, GRANDCHILD]);

    expect(await sync.run(PROJECT)).toMatchObject({ recreatedTask: 1, created: 2, removedLine: 0 });
    await settle(sync);

    expect(note.content).toBe(lines.join('\n'));
    expect(titles(todoist)).toEqual(['New parent', 'Child', 'Grandchild']);
    expect(parentOf(todoist, 'Child')).toBe('New parent');
    expect(parentOf(todoist, 'Grandchild')).toBe('Child');
    expect(todoist.titled('Child').description).toContain('Notes');
  });

  it('creates both again when both were changed', async () => {
    const lines = ['- [ ] New parent ^mt-p', '\t- [ ] New child ^mt-c'];
    const { sync, note, todoist } = scenario(lines, [PARENT, CHILD]);

    await settle(sync);

    expect(note.content).toBe(lines.join('\n'));
    expect(parentOf(todoist, 'New child')).toBe('New parent');
  });

  it('creates neither a sub-task again that was moved out in Todoist nor one already checked', async () => {
    const lines = ['- [ ] New parent ^mt-p', '\t- [ ] Child ^mt-c', '\t- [x] Done ^mt-d', '\t- [x] Never synced'];
    const { sync, note, todoist } = scenario(lines, [
      PARENT,
      CHILD,
      { blockId: 'mt-d', lastSyncedTitle: 'Done', lastSyncedDone: true, lastSyncedParentBlockId: 'mt-p' },
    ]);
    todoist.add({ id: 'old-mt-c', content: 'Child', project_id: 'elsewhere' });

    await sync.run(PROJECT);

    expect(note.content).toBe(lines.join('\n').replace('\t- [ ] Child', '- [ ] Child'));
    expect(titles(todoist)).toEqual(['Child', 'New parent']);
  });

  it('keeps the sub-tasks when the run fails before it reaches them', async () => {
    const lines = ['- [ ] New parent ^mt-p', '\t- [ ] Child ^mt-c', '\t- [ ] Other ^mt-o'];
    const { sync, note, todoist, links } = scenario(lines, [
      PARENT,
      CHILD,
      { blockId: 'mt-o', lastSyncedTitle: 'Other', lastSyncedParentBlockId: 'mt-p' },
    ]);
    todoist.isFailing = (method, path) => method === 'POST' && path === '/tasks' && todoist.tasks.size === 1;

    await sync.run(PROJECT);
    todoist.isFailing = () => false;
    await sync.run(PROJECT);

    expect(note.content).toBe(lines.join('\n'));
    expect(links.get('mt-o')).toBeUndefined();
  });

  it('removes a parent and its sub-tasks when none of them changed', async () => {
    const { sync, note, todoist } = scenario(
      ['Start', '- [ ] Parent ^mt-p', '\tNotes', '\t- [ ] Child ^mt-c', '\t\tMore', '\t\t- [ ] Grandchild ^mt-g', 'End'],
      [
        { ...PARENT, lastSyncedDescription: 'Notes' },
        { ...CHILD, lastSyncedDescription: 'More' },
        GRANDCHILD,
      ],
    );

    await settle(sync);

    expect(note.content).toBe('Start\nEnd');
    expect(titles(todoist)).toEqual([]);
  });

  it('moves a changed sub-task up to the level of its removed parent', async () => {
    const { sync, note, todoist } = scenario(
      ['- [ ] Parent ^mt-p', '\tNotes', '\t- [ ] New child ^mt-c', '\t\tMore', '\t\t- [ ] Grandchild ^mt-g'],
      [{ ...PARENT, lastSyncedDescription: 'Notes' }, { ...CHILD, lastSyncedDescription: 'More' }, GRANDCHILD],
    );

    await settle(sync);

    expect(note.content).toBe('- [ ] New child ^mt-c\n\tMore\n\t- [ ] Grandchild ^mt-g');
    expect(parentOf(todoist, 'New child')).toBeUndefined();
    expect(parentOf(todoist, 'Grandchild')).toBe('New child');
  });

  it('nests a remaining sub-task under the parent of the removed one', async () => {
    const { sync, note, todoist } = scenario(
      ['- [ ] Parent ^mt-p', '\t- [ ] Child ^mt-c', '\t\t- [ ] New grandchild ^mt-g'],
      [PARENT, CHILD, GRANDCHILD],
    );
    todoist.add({ id: 'old-mt-p', content: 'Parent', description: 'Mirror Tasks ID: ^mt-p' });

    await settle(sync);

    expect(note.content).toBe('- [ ] Parent ^mt-p\n\t- [ ] New grandchild ^mt-g');
    expect(parentOf(todoist, 'New grandchild')).toBe('Parent');
  });

  it('keeps completed and never synced sub-tasks, and text below them', async () => {
    const { sync, note } = scenario(
      ['- [ ] Parent ^mt-p', '    - [x] Done', '    - [ ] ', '    Text', 'End'],
      [PARENT],
    );

    await settle(sync);

    expect(note.content).toBe('- [x] Done\n- [ ] \nText\nEnd');
  });

  it('takes a description out with its line, so the task above keeps its own', async () => {
    const { sync, note, todoist } = scenario(
      ['- [ ] Above ^mt-a', '\tIts notes', '- [ ] Parent ^mt-p', '\tFirst', '\t', '\t\tLast', '- [ ] Below ^mt-b'],
      [
        { blockId: 'mt-a', lastSyncedTitle: 'Above', lastSyncedDescription: 'Its notes' },
        { ...PARENT, lastSyncedDescription: 'First\n\n\tLast' },
        { blockId: 'mt-b', lastSyncedTitle: 'Below' },
      ],
    );
    todoist.add({ id: 'old-mt-a', content: 'Above', description: 'Its notes\n\nMirror Tasks ID: ^mt-a' });
    todoist.add({ id: 'old-mt-b', content: 'Below', description: 'Mirror Tasks ID: ^mt-b' });

    await settle(sync);

    expect(note.content).toBe('- [ ] Above ^mt-a\n\tIts notes\n- [ ] Below ^mt-b');
    expect(todoist.writes).toEqual([]);
  });

  it('keeps the line when its description is edited while the sync runs', async () => {
    const { sync, note } = scenario(['- [ ] Parent ^mt-p', '\tNotes'], [{ ...PARENT, lastSyncedDescription: 'Notes' }]);
    const apply = note.applyEdits.bind(note);
    note.applyEdits = (edits, indentation) => {
      note.content = '- [ ] Parent ^mt-p\n\tNew notes';
      return apply(edits, indentation);
    };

    expect(await sync.run(PROJECT)).toMatchObject({ skippedEdits: 1 });

    expect(note.content).toBe('- [ ] Parent ^mt-p\n\tNew notes');
  });
});
