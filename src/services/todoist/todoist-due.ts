import { localDateOf, localTimeOn } from '../../utils/calendar-date';
import { TodoistDue } from './todoist-api-client';
import { TodoistRule } from './todoist-recurrence';

const DATE_LENGTH = '2026-09-20'.length;

/** The day a task is due on this device; its time of day, if it has one, is left out. */
export function localDueDate(due: TodoistDue): string {
  return isInUtc(due) ? localDateOf(new Date(due.date)) : due.date.slice(0, DATE_LENGTH);
}

/** The same due value on another day, its time of day, time zone and recurrence kept. */
export function onDate(due: TodoistDue | undefined, date: string): TodoistDue {
  if (due === undefined) {
    return { date, string: '', lang: 'en', isRecurring: false };
  }

  return { ...due, string: due.isRecurring ? due.string : '', date: withTimeOf(due, date) };
}

/** The start of a day on this device, which is all a line says about when its task was completed. */
export function startOfDate(date: string | undefined): string | undefined {
  return date === undefined ? undefined : localTimeOn(date).toISOString();
}

/** The rule a due value recurs by, in Todoist's own wording, whether it can be translated or not. */
export function ruleOf(due: TodoistDue | undefined): TodoistRule | undefined {
  return due?.isRecurring === true ? { string: due.string, lang: due.lang } : undefined;
}

export function withRule(due: TodoistDue, rule: TodoistRule | undefined): TodoistDue {
  return rule === undefined ? { ...due, string: '', isRecurring: false } : { ...due, ...rule, isRecurring: true };
}

function withTimeOf(due: TodoistDue, date: string): string {
  if (!isInUtc(due)) {
    return date + due.date.slice(DATE_LENGTH);
  }

  const time = new Date(due.date);
  const moved = localTimeOn(date, time.getHours(), time.getMinutes(), time.getSeconds());

  return moved.toISOString().replace(/\.\d+Z$/, 'Z');
}

/** Todoist answers a due time with a fixed time zone in UTC, and any other as plain local time. */
function isInUtc(due: TodoistDue): boolean {
  return due.date.endsWith('Z');
}
