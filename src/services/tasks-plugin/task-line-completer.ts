import { App } from 'obsidian';
import { Logger } from '../../utils/logger';
import { isRecord } from '../../utils/type-guards';
import { parseTaskLine } from '../sync/task-format/task-line';
import { TASKS_PLUGIN_ID } from './tasks-plugin-id';

const logger = new Logger('Mirror Tasks:TasksPlugin');

/** Its settings may lead an open task through other statuses, such as in progress, before it is done. */
const MAX_TOGGLES = 5;

/**
 * Completes a recurring task line the way the Tasks plugin does, and answers the lines to put in its
 * place: the next occurrence, and the completed line unless its fields say to delete it. Answers
 * nothing where the Tasks plugin cannot be asked or adds no next occurrence.
 */
export type TaskLineCompleter = (line: string, path: string) => readonly string[] | undefined;

/** Obsidian's public typings leave out the running plugins, so this is the one place that casts them. */
interface AppWithPlugins {
  readonly plugins?: { readonly plugins?: Readonly<Record<string, unknown>> };
}

interface TasksApi {
  executeToggleTaskDoneCommand(line: string, path: string): unknown;
}

export function readTasksPluginApi(app: App): unknown {
  const tasksPlugin = (app as unknown as AppWithPlugins).plugins?.plugins?.[TASKS_PLUGIN_ID];

  return isRecord(tasksPlugin) ? tasksPlugin.apiV1 : undefined;
}

export function taskLineCompleter(readApi: () => unknown): TaskLineCompleter {
  return (line, path) => {
    try {
      const api = readApi();
      const completed = isTasksApi(api)
        ? toggleUntilDone((current) => api.executeToggleTaskDoneCommand(current, path), line)
        : undefined;

      if (completed === undefined) {
        logger.warn('The Tasks plugin added no next occurrence; a completed line is only checked', { path });
      }

      return completed;
    } catch (error) {
      logger.warn('The Tasks plugin failed to complete a line; it is only checked', error);
      return undefined;
    }
  };
}

/** The function only turns one text into another, so asking it again changes nothing in the note. */
function toggleUntilDone(toggle: (line: string) => unknown, line: string): readonly string[] | undefined {
  const blockId = parseTaskLine(line)?.blockId;
  let current = line;

  for (let toggles = 0; toggles < MAX_TOGGLES; toggles += 1) {
    const answer = toggle(current);

    if (typeof answer !== 'string') {
      return undefined;
    }

    const lines = answer.length === 0 ? [] : answer.split('\n');

    if (lines.length !== 1 || parseTaskLine(lines[0])?.blockId !== blockId) {
      return lines;
    }

    current = lines[0];
  }

  return undefined;
}

function isTasksApi(api: unknown): api is TasksApi {
  return isRecord(api) && typeof api.executeToggleTaskDoneCommand === 'function';
}
