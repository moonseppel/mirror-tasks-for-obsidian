import { parseGermanWording } from './recurrence/german-wording';
import { RecurrenceRule } from './recurrence/recurrence-rule';
import { parseTasksWording, toTasksWording } from './recurrence/tasks-wording';
import { parseTodoistWording, toTodoistWording } from './recurrence/todoist-wording';
import { TodoistDue } from './todoist-api-client';

/** The one language rules are written in; Todoist takes it whatever the language of the account. */
export const RULE_LANGUAGE = 'en';

/** Todoist words a rule in the language it was entered in; one in any other language cannot be read. */
const READERS = new Map<string, (text: string) => RecurrenceRule | undefined>([
  ['en', parseTodoistWording],
  ['de', parseGermanWording],
]);

/** A rule as Todoist stores it. */
export type TodoistRule = Pick<TodoistDue, 'string' | 'lang'>;

/** What a task's recurrence means to the rest of the plugin: at most one of the two is set. */
export interface ProviderRecurrence {
  readonly recurrence?: string;
  readonly unsupportedRecurrence?: string;
}

/** The Tasks plugin's own wording of a rule, or nothing where Todoist cannot express it. */
export function storedRecurrence(recurrence: string): string | undefined {
  const rule = parseTasksWording(recurrence);

  return rule === undefined ? undefined : toTasksWording(rule);
}

export function toTodoistRule(recurrence: string): TodoistRule | undefined {
  const rule = parseTasksWording(recurrence);

  return rule === undefined ? undefined : { string: toTodoistWording(rule), lang: RULE_LANGUAGE };
}

export function recurrenceOf(due: TodoistDue | undefined): ProviderRecurrence {
  if (due === undefined || !due.isRecurring) {
    return {};
  }

  const rule = READERS.get(due.lang)?.(due.string);

  return rule === undefined ? { unsupportedRecurrence: due.string } : { recurrence: toTasksWording(rule) };
}
