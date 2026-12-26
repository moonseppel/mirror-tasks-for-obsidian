import { TFile, Vault } from 'obsidian';
import { rewrittenDescription } from '../../migration/description-rewrite';
import { NoteRewriter, withCurrentBlockIds } from '../../migration/note-rewriter';
import { TodoistRewriter } from '../../migration/todoist-rewriter';
import { Logger } from '../../utils/logger';
import { tfile } from '../support/plugin-harness';

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'warn').mockImplementation();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('withCurrentBlockIds', () => {
  it.each([
    ['- [ ] Buy milk #errands ^tb-a1b2c3', '- [ ] Buy milk #errands ^mt-a1b2c3'],
    ['\t- [x] Nested ^tb-dev1a-a1b2c3  \nText', '\t- [x] Nested ^mt-dev1a-a1b2c3  \nText'],
    ['- [ ] Windows ^tb-a1\r\n- [ ] Next ^tb-b2\r\n', '- [ ] Windows ^mt-a1\r\n- [ ] Next ^mt-b2\r\n'],
    ['^tb-a1', '^mt-a1'],
    ['See [[Tasks#^tb-a1b2c3|milk]] and [milk](Tasks.md#^tb-a1b2c3).', 'See [[Tasks#^mt-a1b2c3|milk]] and [milk](Tasks.md#^mt-a1b2c3).'],
  ])('rewrites %j', (content, expected) => {
    expect(withCurrentBlockIds(content)).toBe(expected);
  });

  it.each(['- [ ] Buy milk ^ots-a1', 'A ^tb-a1 in the middle', 'x^tb-a1', '- [ ] Own ^note-tb-1'])('leaves %j alone', (content) => {
    expect(withCurrentBlockIds(content)).toBe(content);
  });
});

describe('rewrittenDescription', () => {
  it('replaces the footer and keeps everything around it', () => {
    expect(rewrittenDescription('\tNotes 👨‍👩‍👧 TaskBridge\n\nTaskBridge ID: ^tb-a1\nBelow')).toBe(
      '\tNotes 👨‍👩‍👧 TaskBridge\n\nMirror Tasks ID: ^mt-a1\nBelow',
    );
  });

  it('replaces the label of a footer minted before `tb-`', () => {
    expect(rewrittenDescription('TaskBridge ID: ^ots-a1')).toBe('Mirror Tasks ID: ^ots-a1');
  });

  it('replaces the orphan notice', () => {
    expect(rewrittenDescription('This task was created by TaskBridge. It is now orphaned — no matching task')).toBe(
      'This task was created by Mirror Tasks. It is now orphaned — no matching task',
    );
  });

  it.each(['', 'Notes\n\nMirror Tasks ID: ^mt-a1', 'I like TaskBridge', undefined])('has nothing to replace in %j', (raw) => {
    expect(rewrittenDescription(raw)).toBeUndefined();
  });
});

describe('NoteRewriter', () => {
  function vaultWith(contents: Record<string, string>): { vault: Vault; cachedRead: jest.Mock; process: jest.Mock } {
    const files = Object.keys(contents).map(tfile);
    const cachedRead = jest.fn(async (file: TFile) => contents[file.path]);
    const process = jest.fn(async (file: TFile, revise: (content: string) => string) => {
      contents[file.path] = revise(contents[file.path]);
      file.stat = { ...file.stat, mtime: file.stat.mtime + 1 };
    });

    return { vault: { getMarkdownFiles: () => files, cachedRead, process } as unknown as Vault, cachedRead, process };
  }

  it('rewrites every note that needs it and writes no other', async () => {
    const contents = { 'A.md': '- [ ] A ^tb-a1', 'B.md': '- [ ] B ^mt-b2' };
    const { vault, process } = vaultWith(contents);

    expect(await new NoteRewriter(vault).run()).toBe(true);
    expect(contents['A.md']).toBe('- [ ] A ^mt-a1');
    expect(process).toHaveBeenCalledTimes(1);
  });

  it('does not read a clean note again until it changes', async () => {
    const { vault, cachedRead } = vaultWith({ 'A.md': 'Clean' });
    const rewriter = new NoteRewriter(vault);

    await rewriter.run();
    await rewriter.run();

    expect(cachedRead).toHaveBeenCalledTimes(1);
  });

  it('carries on past a note it cannot write, and says the vault is not clean yet', async () => {
    const contents = { 'A.md': '- [ ] A ^tb-a1', 'B.md': '- [ ] B ^tb-b2' };
    const { vault, process } = vaultWith(contents);
    process.mockRejectedValueOnce(new Error('locked'));

    expect(await new NoteRewriter(vault).run()).toBe(false);
    expect(contents['B.md']).toBe('- [ ] B ^mt-b2');
  });
});

describe('TodoistRewriter', () => {
  const clean = { content: 'Task', isCompleted: false, projectId: 'p1', description: '', labels: [] };

  function apiWith(open: object[], getTask: (id: string) => object | undefined) {
    return {
      listTasks: jest.fn().mockResolvedValue(open),
      getTask: jest.fn(async (id: string) => getTask(id)),
      updateTaskDescription: jest.fn().mockResolvedValue(undefined),
    };
  }

  it('writes what the task reads now, not what it read when it was listed', async () => {
    const api = apiWith([{ ...clean, id: 't1', migratedDescription: 'listed' }], (id) => ({ ...clean, id, migratedDescription: 'now' }));

    await new TodoistRewriter(api as never).run('p1', [], new Set());

    expect(api.updateTaskDescription.mock.calls).toEqual([['t1', 'now']]);
  });

  it('looks up linked tasks missing from the open list, completed or moved ones, once', async () => {
    const api = apiWith([{ ...clean, id: 'open' }], (id) => ({ ...clean, id, isCompleted: true, migratedDescription: 'new' }));
    const checked = new Set<string>();
    const rewriter = new TodoistRewriter(api as never);

    await rewriter.run('p1', ['open', 'completed'], checked);
    await rewriter.run('p1', ['open', 'completed'], checked);

    expect(api.updateTaskDescription.mock.calls).toEqual([['completed', 'new']]);
    expect(api.getTask).toHaveBeenCalledTimes(1);
  });

  it('spreads many lookups over several runs', async () => {
    const api = apiWith([], () => undefined);
    const linked = Array.from({ length: 51 }, (_, index) => `t${index}`);
    const checked = new Set<string>();
    const rewriter = new TodoistRewriter(api as never);

    expect(await rewriter.run('p1', linked, checked)).toBe(false);
    expect(await rewriter.run('p1', linked, checked)).toBe(true);
    expect(api.getTask).toHaveBeenCalledTimes(51);
  });

  it('remembers what it had checked when a later lookup fails', async () => {
    const api = apiWith([], (id) => {
      if (id === 't2') {
        throw new Error('rate limited');
      }
      return undefined;
    });
    const checked = new Set<string>();

    await expect(new TodoistRewriter(api as never).run('p1', ['t1', 't2'], checked)).rejects.toThrow('rate limited');
    expect([...checked]).toEqual(['t1']);
  });
});
