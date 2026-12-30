import { App } from 'obsidian';
import { readTasksPluginApi } from '../../../services/tasks-plugin/running-tasks-plugin';
import { taskLineCompleter } from '../../../services/tasks-plugin/task-line-completer';
import { Logger } from '../../../utils/logger';

const OPEN = '- [ ] Water 🔁 every day 📅 2026-09-20 ^mt-a1';
const STARTED = '- [/] Water 🔁 every day 📅 2026-09-20 ^mt-a1';
const DONE = '- [x] Water 🔁 every day 📅 2026-09-20 ✅ 2026-09-20 ^mt-a1';
const NEXT = '- [ ] Water 🔁 every day 📅 2026-09-21';

/** A Tasks plugin answering each line as the given table says. */
function apiAnswering(answers: Readonly<Record<string, unknown>>): { executeToggleTaskDoneCommand: jest.Mock } {
  return { executeToggleTaskDoneCommand: jest.fn((line: string) => answers[line]) };
}

describe('taskLineCompleter', () => {
  let warn: jest.SpyInstance;

  beforeEach(() => {
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('answers the lines the Tasks plugin puts in place of the completed one', () => {
    const api = apiAnswering({ [OPEN]: `${NEXT}\n${DONE}` });

    expect(taskLineCompleter(() => api)(OPEN, 'Tasks.md')).toEqual([NEXT, DONE]);
    expect(api.executeToggleTaskDoneCommand).toHaveBeenCalledWith(OPEN, 'Tasks.md');
    expect(warn).not.toHaveBeenCalled();
  });

  it('goes on through other statuses until the line is done', () => {
    const api = apiAnswering({ [OPEN]: STARTED, [STARTED]: `${NEXT}\n${DONE}` });

    expect(taskLineCompleter(() => api)(OPEN, 'Tasks.md')).toEqual([NEXT, DONE]);
  });

  it('answers only the next occurrence, or no line at all, where the completed line is to be deleted', () => {
    expect(taskLineCompleter(() => apiAnswering({ [OPEN]: NEXT }))(OPEN, 'Tasks.md')).toEqual([NEXT]);
    expect(taskLineCompleter(() => apiAnswering({ [OPEN]: '' }))(OPEN, 'Tasks.md')).toEqual([]);
  });

  it.each([
    ['is not running', undefined],
    ['offers no such function', {}],
    ['answers something else than text', apiAnswering({})],
    ['never adds a next occurrence', apiAnswering({ [OPEN]: DONE, [DONE]: OPEN })],
    [
      'fails',
      {
        executeToggleTaskDoneCommand: (): never => {
          throw new Error('broken');
        },
      },
    ],
  ])('answers nothing, with a warning, when the Tasks plugin %s', (_case, api) => {
    expect(taskLineCompleter(() => api)(OPEN, 'Tasks.md')).toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('readTasksPluginApi', () => {
  it('finds the api of the running Tasks plugin', () => {
    const apiV1 = apiAnswering({});
    const app = { plugins: { plugins: { 'obsidian-tasks-plugin': { apiV1 } } } };

    expect(readTasksPluginApi(app as unknown as App)).toBe(apiV1);
  });

  it.each([{}, { plugins: {} }, { plugins: { plugins: {} } }])('finds nothing in %j', (app) => {
    expect(readTasksPluginApi(app as unknown as App)).toBeUndefined();
  });
});
