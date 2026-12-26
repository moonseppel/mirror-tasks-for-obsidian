import { createBlockId } from '../../services/sync/task-format/block-id';
import { composeRemoteDescription, extractUserDescription, findFooterBlockId } from '../../services/sync/task-format/task-footer';
import { collectBlockIds, parseTaskLine } from '../../services/sync/task-format/task-line';
import { TaskLinkStore } from '../../services/sync/sync-state/task-links';
import { addChildNotice, childNoticesIn, removeChildNotice, withoutChildNotices } from '../../services/todoist/child-notice';
import { stripTrailingAnchor } from '../../views/rendered-anchor';
import { Logger } from '../../utils/logger';
import { FakeNote, PROJECT, TASK_ID, makeSync, remoteTasks } from '../support/sync-harness';

const NOTICE_REST =
  ' tried to add a child to this task, but that is not supported by Todoist once the parent is ' +
  'completed. Reopening will allow the child to be synced in the next run. Child task title: Buy milk';
const LEGACY_NOTICE = `TaskBridge${NOTICE_REST}`;
const CURRENT_NOTICE = `Mirror Tasks${NOTICE_REST}`;

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'info').mockImplementation();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('a block id TaskBridge minted', () => {
  it('is read on a task line as the one Mirror Tasks would have minted', () => {
    expect(parseTaskLine('- [ ] Buy milk ^tb-a1b2c3')?.blockId).toBe('mt-a1b2c3');
  });

  it('is collected in its current spelling', () => {
    expect([...collectBlockIds(['A paragraph ^tb-a1'])]).toEqual(['mt-a1']);
  });

  it('leaves its remainder taken when a new id is minted', () => {
    const taken = collectBlockIds(['- [ ] Buy milk ^tb-aaaaaaaa']);

    expect(() => createBlockId(taken, '', () => 0)).toThrow(/block id/);
  });

  it('is loaded from data.json in its current spelling, the parent included', () => {
    const links = new TaskLinkStore();

    links.replaceAll([
      { blockId: 'tb-a1', providerTaskId: TASK_ID, lastSyncedTitle: 'Buy milk', lastSyncedParentBlockId: 'tb-p1' },
    ]);

    expect(links.get('mt-a1')?.lastSyncedParentBlockId).toBe('mt-p1');
  });

  it('is hidden in reading view', () => {
    expect(stripTrailingAnchor('Buy milk ^tb-a1b2c3')).toBe('Buy milk');
  });
});

describe('a footer TaskBridge wrote', () => {
  it('names its block id in the current spelling', () => {
    expect(findFooterBlockId('Notes\n\nTaskBridge ID: ^tb-a1b2c3')).toBe('mt-a1b2c3');
  });

  it('is never part of the user\'s own description', () => {
    expect(extractUserDescription('Notes\n\nTaskBridge ID: ^tb-a1b2c3')).toBe('Notes');
  });

  it('gives way to a footer standing below it, whichever of the two wrote that one', () => {
    expect(findFooterBlockId('TaskBridge ID: ^tb-old\n\nMirror Tasks ID: ^mt-new')).toBe('mt-new');
  });
});

describe('a child notice TaskBridge left', () => {
  it('is never part of the description', () => {
    expect(withoutChildNotices(`Notes\n${LEGACY_NOTICE}`)).toBe('Notes');
  });

  it('is carried along as the current notice', () => {
    expect(childNoticesIn(`Notes\n${LEGACY_NOTICE}`)).toEqual([CURRENT_NOTICE]);
  });

  it('is not joined by a second notice for the same child', () => {
    expect(addChildNotice(`Notes\n${LEGACY_NOTICE}`, 'Buy milk')).toBe(`Notes\n${LEGACY_NOTICE}`);
  });

  it('is removed once its child is synced', () => {
    expect(removeChildNotice(`Notes\n${LEGACY_NOTICE}`, 'Buy milk')).toBe('Notes');
  });
});

describe('syncing what TaskBridge left behind', () => {
  it.each([
    ['- [ ] Buy milk ^tb-a1', composeRemoteDescription('', 'mt-a1')],
    ['- [ ] Buy milk ^mt-a1', 'TaskBridge ID: ^tb-a1'],
    ['- [ ] Buy milk ^tb-a1', 'TaskBridge ID: ^tb-a1'],
  ])('keeps %s linked to its task carrying "%s", changing neither side', async (line, description) => {
    const note = new FakeNote(line);
    const links = new TaskLinkStore();
    links.replaceAll([{ blockId: 'tb-a1', providerTaskId: TASK_ID, lastSyncedTitle: 'Buy milk' }]);
    const sync = makeSync(note, links, {
      listTasks: remoteTasks({ id: TASK_ID, title: 'Buy milk', projectId: PROJECT, description, embeddedBlockId: findFooterBlockId(description) }),
    });

    await sync.run(PROJECT);

    expect(note.saves).toBe(0);
    expect(links.get('mt-a1')?.providerTaskId).toBe(TASK_ID);
  });
});
