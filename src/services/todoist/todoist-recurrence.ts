import { parseTasksWording, toTasksWording } from './recurrence/tasks-wording';
import { parseTodoistWording, toTodoistWording } from './recurrence/todoist-wording';
import { TodoistDue } from './todoist-api-client';

/** The one language rules are written in and understood in here; Todoist accepts several others. */
export const RULE_LANGUAGE = 'en';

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

  const rule = due.lang === RULE_LANGUAGE ? parseTodoistWording(due.string) : undefined;

  return rule === undefined ? { unsupportedRecurrence: due.string } : { recurrence: toTasksWording(rule) };
}
