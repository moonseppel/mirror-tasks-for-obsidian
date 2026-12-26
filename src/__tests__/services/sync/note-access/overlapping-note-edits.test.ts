import { TaskLinkStore } from '../../../../services/sync/sync-state/task-links';
import { LooseProviderTask } from '../../../support/stub-provider';
import { FakeNote, PROJECT, makeSync, remoteTasks } from '../../../support/sync-harness';

/** Minted block ids are random, so they are left out of what a scenario compares. */
function withoutMintedAnchors(content: string): string {
  return content.replace(/ \^mt-[a-z0-9]{8}\b/g, '');
}

async function syncOnce(content: string, links: TaskLinkStore, tasks: LooseProviderTask[]): Promise<string> {
  const note = new FakeNote(content);
  await makeSync(note, links, { listTasks: remoteTasks(...tasks) }).run(PROJECT);

  return note.content;
}

function remote(task: LooseProviderTask): LooseProviderTask {
  return { projectId: PROJECT, ...task };
}

function parentAndChildLinks(): TaskLinkStore {
  return new TaskLinkStore([
    { blockId: 'mt-p', providerTaskId: 'tp', lastSyncedTitle: 'P' },
    { blockId: 'mt-c', providerTaskId: 'tc', lastSyncedTitle: 'C', lastSyncedParentBlockId: 'mt-p' },
  ]);
}

import { Logger } from '../../../../utils/logger';

describe('TaskSync with several pulls landing on the same lines in one pass', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'info').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });
  it('writes both fields when a task is renamed and labelled remotely', async () => {
    const links = new TaskLinkStore([
      { blockId: 'mt-a', providerTaskId: 'ta', lastSyncedTitle: 'Milk', lastSyncedTags: [] },
    ]);

    const content = await syncOnce('- [ ] Milk ^mt-a', links, [
      remote({ id: 'ta', title: 'Oat milk', labels: ['errands'], embeddedBlockId: 'mt-a' }),
    ]);

    expect(content).toBe('- [ ] Oat milk #errands ^mt-a');
  });

  it('writes new remote sub-tasks under both a parent and its nested child', async () => {
    const content = await syncOnce('- [ ] P ^mt-p\n\t- [ ] C ^mt-c', parentAndChildLinks(), [
      remote({ id: 'tp', title: 'P', embeddedBlockId: 'mt-p' }),
      remote({ id: 'tc', title: 'C', embeddedBlockId: 'mt-c', parentId: 'tp' }),
      remote({ id: 'n1', title: 'Under P', parentId: 'tp' }),
      remote({ id: 'n2', title: 'Under C', parentId: 'tc' }),
    ]);

    expect(withoutMintedAnchors(content)).toBe('- [ ] P ^mt-p\n\t- [ ] C ^mt-c\n\t\t- [ ] Under C\n\t- [ ] Under P');
  });

  it('keeps a child renamed remotely while a new remote sub-task lands under its parent', async () => {
    const content = await syncOnce('- [ ] P ^mt-p\n\t- [ ] C ^mt-c', parentAndChildLinks(), [
      remote({ id: 'tp', title: 'P', embeddedBlockId: 'mt-p' }),
      remote({ id: 'tc', title: 'C renamed', embeddedBlockId: 'mt-c', parentId: 'tp' }),
      remote({ id: 'n1', title: 'Under P', parentId: 'tp' }),
    ]);

    expect(withoutMintedAnchors(content)).toBe('- [ ] P ^mt-p\n\t- [ ] C renamed ^mt-c\n\t- [ ] Under P');
  });

  it('keeps a pulled description while a new remote sub-task lands under the same task', async () => {
    const links = new TaskLinkStore([{ blockId: 'mt-p', providerTaskId: 'tp', lastSyncedTitle: 'P' }]);

    const content = await syncOnce('- [ ] P ^mt-p', links, [
      remote({
        id: 'tp',
        title: 'P',
        description: 'Remote note\n\nMirror Tasks ID: ^mt-p',
        embeddedBlockId: 'mt-p',
      }),
      remote({ id: 'n1', title: 'Under P', parentId: 'tp' }),
    ]);

    expect(withoutMintedAnchors(content)).toBe('- [ ] P ^mt-p\n\tRemote note\n\t- [ ] Under P');
  });

  it('keeps the new title of a task renamed and moved to another parent remotely', async () => {
    const links = new TaskLinkStore([
      { blockId: 'mt-a', providerTaskId: 'ta', lastSyncedTitle: 'A' },
      { blockId: 'mt-b', providerTaskId: 'tb', lastSyncedTitle: 'B' },
      { blockId: 'mt-c', providerTaskId: 'tc', lastSyncedTitle: 'C', lastSyncedParentBlockId: 'mt-b' },
    ]);

    const content = await syncOnce('- [ ] A ^mt-a\n- [ ] B ^mt-b\n\t- [ ] C ^mt-c', links, [
      remote({ id: 'ta', title: 'A', embeddedBlockId: 'mt-a' }),
      remote({ id: 'tb', title: 'B', embeddedBlockId: 'mt-b' }),
      remote({ id: 'tc', title: 'C renamed', embeddedBlockId: 'mt-c', parentId: 'ta' }),
    ]);

    expect(content).toBe('- [ ] A ^mt-a\n\t- [ ] C renamed ^mt-c\n- [ ] B ^mt-b');
  });

  it('keeps the new title of a task renamed remotely whose parent was cleared', async () => {
    const content = await syncOnce('- [ ] P ^mt-p\n\t- [ ] C ^mt-c', parentAndChildLinks(), [
      remote({ id: 'tp', title: 'P', embeddedBlockId: 'mt-p' }),
      remote({ id: 'tc', title: 'C renamed', embeddedBlockId: 'mt-c' }),
    ]);

    expect(content).toBe('- [ ] P ^mt-p\n- [ ] C renamed ^mt-c');
  });

  it('moves a grandchild up under its grandparent without duplicating its line', async () => {
    const links = new TaskLinkStore([
      { blockId: 'mt-p', providerTaskId: 'tp', lastSyncedTitle: 'P' },
      { blockId: 'mt-b', providerTaskId: 'tb', lastSyncedTitle: 'B', lastSyncedParentBlockId: 'mt-p' },
      { blockId: 'mt-c', providerTaskId: 'tc', lastSyncedTitle: 'C', lastSyncedParentBlockId: 'mt-b' },
    ]);

    const content = await syncOnce('- [ ] P ^mt-p\n\t- [ ] B ^mt-b\n\t\t- [ ] C ^mt-c', links, [
      remote({ id: 'tp', title: 'P', embeddedBlockId: 'mt-p' }),
      remote({ id: 'tb', title: 'B', embeddedBlockId: 'mt-b', parentId: 'tp' }),
      remote({ id: 'tc', title: 'C', embeddedBlockId: 'mt-c', parentId: 'tp' }),
    ]);

    expect(content).toBe('- [ ] P ^mt-p\n\t- [ ] B ^mt-b\n\t- [ ] C ^mt-c');
  });
});
