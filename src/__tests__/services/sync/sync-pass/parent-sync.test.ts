import { TaskLinkStore } from '../../../../services/sync/sync-state/task-links';
import { FakeNote, PROJECT, makeSync, projectExists, remoteTasks } from '../../../support/sync-harness';

describe('a deleted parent line', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('leaves its child untouched locally, pushing the loss of a parent with no note edit at all', async () => {
    // The parent's own line is already gone from the note; only the child's remains.
    const note = new FakeNote('- [ ] Child ^mt-c');
    const links = new TaskLinkStore([
      { blockId: 'mt-p', providerTaskId: 'parent-task', lastSyncedTitle: 'Parent' },
      { blockId: 'mt-c', providerTaskId: 'child-task', lastSyncedTitle: 'Child', lastSyncedParentBlockId: 'mt-p' },
    ]);
    const reparented: Array<[string, string | undefined]> = [];
    const sync = makeSync(note, links, {
      listTasks: remoteTasks(
        { id: 'parent-task', title: 'Parent', embeddedBlockId: 'mt-p' },
        { id: 'child-task', title: 'Child', embeddedBlockId: 'mt-c', parentId: 'parent-task' },
      ),
      listProjects: projectExists,
      reparentTask: (taskId, parentId) => {
        reparented.push([taskId, parentId]);
        return Promise.resolve(true);
      },
    });

    const before = note.content;
    await sync.run(PROJECT);

    expect(reparented).toEqual([['child-task', undefined]]);
    expect(note.content).toBe(before);
    expect(links.get('mt-c')?.lastSyncedParentBlockId).toBeUndefined();
  });
});

describe('TaskSync parent field sync', () => {
  it('pushes a local reparent to a specific new parent, without touching the note', async () => {
    const note = new FakeNote('- [ ] A ^mt-a\n- [ ] C ^mt-c\n\t- [ ] B ^mt-b');
    const links = new TaskLinkStore([
      { blockId: 'mt-a', providerTaskId: 'task-a', lastSyncedTitle: 'A' },
      { blockId: 'mt-c', providerTaskId: 'task-c', lastSyncedTitle: 'C' },
      { blockId: 'mt-b', providerTaskId: 'task-b', lastSyncedTitle: 'B', lastSyncedParentBlockId: 'mt-a' },
    ]);
    const reparented: Array<[string, string | undefined, string]> = [];
    const sync = makeSync(note, links, {
      listTasks: remoteTasks(
        { id: 'task-a', title: 'A', embeddedBlockId: 'mt-a' },
        { id: 'task-c', title: 'C', embeddedBlockId: 'mt-c' },
        { id: 'task-b', title: 'B', embeddedBlockId: 'mt-b', parentId: 'task-a', projectId: PROJECT },
      ),
      listProjects: projectExists,
      reparentTask: (taskId, parentId, projectId) => {
        reparented.push([taskId, parentId, projectId]);
        return Promise.resolve(true);
      },
    });

    const before = note.content;
    const outcome = await sync.run(PROJECT);

    expect(reparented).toEqual([['task-b', 'task-c', PROJECT]]);
    expect(note.content).toBe(before);
    expect(links.get('mt-b')?.lastSyncedParentBlockId).toBe('mt-c');
    expect(outcome.pushed).toBe(1);
  });

  it('leaves the link unchanged and retries next pass when a reparent is refused', async () => {
    const note = new FakeNote('- [ ] A ^mt-a\n- [ ] C ^mt-c\n\t- [ ] B ^mt-b');
    const links = new TaskLinkStore([
      { blockId: 'mt-a', providerTaskId: 'task-a', lastSyncedTitle: 'A' },
      { blockId: 'mt-c', providerTaskId: 'task-c', lastSyncedTitle: 'C' },
      { blockId: 'mt-b', providerTaskId: 'task-b', lastSyncedTitle: 'B', lastSyncedParentBlockId: 'mt-a' },
    ]);
    const reparented: Array<[string, string | undefined, string]> = [];
    const sync = makeSync(note, links, {
      listTasks: remoteTasks(
        { id: 'task-a', title: 'A', embeddedBlockId: 'mt-a' },
        { id: 'task-c', title: 'C', embeddedBlockId: 'mt-c' },
        { id: 'task-b', title: 'B', embeddedBlockId: 'mt-b', parentId: 'task-a', projectId: PROJECT },
      ),
      listProjects: projectExists,
      reparentTask: (taskId, parentId, projectId) => {
        reparented.push([taskId, parentId, projectId]);
        return Promise.resolve(false);
      },
    });

    const before = note.content;
    const outcome = await sync.run(PROJECT);

    expect(note.content).toBe(before);
    expect(links.get('mt-b')?.lastSyncedParentBlockId).toBe('mt-a');
    expect(outcome.pushed).toBe(0);

    await sync.run(PROJECT);

    expect(reparented).toEqual([
      ['task-b', 'task-c', PROJECT],
      ['task-b', 'task-c', PROJECT],
    ]);
  });

  it('pushes a local reparent to top-level as clearing the parent', async () => {
    const note = new FakeNote('- [ ] A ^mt-a\n- [ ] B ^mt-b');
    const links = new TaskLinkStore([
      { blockId: 'mt-a', providerTaskId: 'task-a', lastSyncedTitle: 'A' },
      { blockId: 'mt-b', providerTaskId: 'task-b', lastSyncedTitle: 'B', lastSyncedParentBlockId: 'mt-a' },
    ]);
    const reparented: Array<string | undefined> = [];
    const sync = makeSync(note, links, {
      listTasks: remoteTasks(
        { id: 'task-a', title: 'A', embeddedBlockId: 'mt-a' },
        { id: 'task-b', title: 'B', embeddedBlockId: 'mt-b', parentId: 'task-a' },
      ),
      listProjects: projectExists,
      reparentTask: (_taskId, parentId) => {
        reparented.push(parentId);
        return Promise.resolve(true);
      },
    });

    await sync.run(PROJECT);

    expect(reparented).toEqual([undefined]);
    expect(links.get('mt-b')?.lastSyncedParentBlockId).toBeUndefined();
  });

  it('pulls a cleared remote parent by dedenting the line in place', async () => {
    const note = new FakeNote('- [ ] A ^mt-a\n\t- [ ] B ^mt-b');
    const links = new TaskLinkStore([
      { blockId: 'mt-a', providerTaskId: 'task-a', lastSyncedTitle: 'A' },
      { blockId: 'mt-b', providerTaskId: 'task-b', lastSyncedTitle: 'B', lastSyncedParentBlockId: 'mt-a' },
    ]);
    const sync = makeSync(note, links, {
      listTasks: remoteTasks(
        { id: 'task-a', title: 'A', embeddedBlockId: 'mt-a' },
        { id: 'task-b', title: 'B', embeddedBlockId: 'mt-b' },
      ),
      listProjects: projectExists,
    });

    const outcome = await sync.run(PROJECT);

    expect(note.content).toBe('- [ ] A ^mt-a\n- [ ] B ^mt-b');
    expect(links.get('mt-b')?.lastSyncedParentBlockId).toBeUndefined();
    expect(outcome.pulled).toBe(1);
  });

  it('pulls a remote reparent to a specific new parent by relocating the line', async () => {
    const note = new FakeNote('- [ ] A ^mt-a\n\t- [ ] B ^mt-b\n- [ ] C ^mt-c');
    const links = new TaskLinkStore([
      { blockId: 'mt-a', providerTaskId: 'task-a', lastSyncedTitle: 'A' },
      { blockId: 'mt-c', providerTaskId: 'task-c', lastSyncedTitle: 'C' },
      { blockId: 'mt-b', providerTaskId: 'task-b', lastSyncedTitle: 'B', lastSyncedParentBlockId: 'mt-a' },
    ]);
    const sync = makeSync(note, links, {
      listTasks: remoteTasks(
        { id: 'task-a', title: 'A', embeddedBlockId: 'mt-a' },
        { id: 'task-c', title: 'C', embeddedBlockId: 'mt-c' },
        { id: 'task-b', title: 'B', embeddedBlockId: 'mt-b', parentId: 'task-c' },
      ),
      listProjects: projectExists,
    });

    await sync.run(PROJECT);

    expect(note.content).toBe('- [ ] A ^mt-a\n- [ ] C ^mt-c\n\t- [ ] B ^mt-b');
    expect(links.get('mt-b')?.lastSyncedParentBlockId).toBe('mt-c');
  });

  it('relocates a task together with its own description and nested children, intact', async () => {
    const note = new FakeNote(
      [
        '- [ ] A ^mt-a',
        '\t- [ ] B ^mt-b',
        "\t\tB's own description",
        '\t\t- [ ] Grandchild ^mt-g',
        '- [ ] C ^mt-c',
      ].join('\n'),
    );
    const links = new TaskLinkStore([
      { blockId: 'mt-a', providerTaskId: 'task-a', lastSyncedTitle: 'A' },
      { blockId: 'mt-c', providerTaskId: 'task-c', lastSyncedTitle: 'C' },
      {
        blockId: 'mt-b',
        providerTaskId: 'task-b',
        lastSyncedTitle: 'B',
        lastSyncedParentBlockId: 'mt-a',
        lastSyncedDescription: "B's own description",
      },
      { blockId: 'mt-g', providerTaskId: 'task-g', lastSyncedTitle: 'Grandchild', lastSyncedParentBlockId: 'mt-b' },
    ]);
    const sync = makeSync(note, links, {
      listTasks: remoteTasks(
        { id: 'task-a', title: 'A', embeddedBlockId: 'mt-a' },
        { id: 'task-c', title: 'C', embeddedBlockId: 'mt-c' },
        {
          id: 'task-b',
          title: 'B',
          embeddedBlockId: 'mt-b',
          parentId: 'task-c',
          description: "B's own description\n\nMirror Tasks ID: ^mt-b",
        },
        { id: 'task-g', title: 'Grandchild', embeddedBlockId: 'mt-g', parentId: 'task-b' },
      ),
      listProjects: projectExists,
    });

    await sync.run(PROJECT);

    expect(note.content).toBe(
      [
        '- [ ] A ^mt-a',
        '- [ ] C ^mt-c',
        '\t- [ ] B ^mt-b',
        "\t\tB's own description",
        '\t\t- [ ] Grandchild ^mt-g',
      ].join('\n'),
    );
  });

  it('resolves a conflicting reparent on both sides by recency, pulling the newer remote move', async () => {
    const note = new FakeNote('- [ ] A ^mt-a\n- [ ] D ^mt-d\n\t- [ ] B ^mt-b\n- [ ] E ^mt-e');
    note.modifiedAt = 1_000;
    const links = new TaskLinkStore([
      { blockId: 'mt-a', providerTaskId: 'task-a', lastSyncedTitle: 'A' },
      { blockId: 'mt-d', providerTaskId: 'task-d', lastSyncedTitle: 'D' },
      { blockId: 'mt-e', providerTaskId: 'task-e', lastSyncedTitle: 'E' },
      { blockId: 'mt-b', providerTaskId: 'task-b', lastSyncedTitle: 'B', lastSyncedParentBlockId: 'mt-a' },
    ]);
    const sync = makeSync(note, links, {
      listTasks: remoteTasks(
        { id: 'task-a', title: 'A', embeddedBlockId: 'mt-a' },
        { id: 'task-d', title: 'D', embeddedBlockId: 'mt-d' },
        { id: 'task-e', title: 'E', embeddedBlockId: 'mt-e' },
        { id: 'task-b', title: 'B', embeddedBlockId: 'mt-b', parentId: 'task-e', updatedAt: 2_000 },
      ),
      listProjects: projectExists,
    });

    const outcome = await sync.run(PROJECT);

    expect(outcome.conflicted).toBe(1);
    expect(note.content).toBe('- [ ] A ^mt-a\n- [ ] D ^mt-d\n- [ ] E ^mt-e\n\t- [ ] B ^mt-b');
    expect(links.get('mt-b')?.lastSyncedParentBlockId).toBe('mt-e');
  });
});
