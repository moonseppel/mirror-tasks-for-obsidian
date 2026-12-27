import { ParsedTaskLine, withFields } from '../sync/task-format/task-line';
import { TASK_PRIORITIES, TaskFieldValues, TaskPriority } from '../task-provider';
import { isExistingDate } from '../../utils/calendar-date';
import { SyncedTaskField, TaskFieldFormat, readField, removeField, writeField } from './tasks-fields';

/** The values of the synced Tasks plugin fields a task line carries. */
export function taskFieldsOf(task: ParsedTaskLine): TaskFieldValues {
  return {
    priority: toPriority(readField(task.fields, 'priority')),
    dueDate: existingDate(readField(task.fields, 'due')),
    recurrence: readField(task.fields, 'recurrence'),
    completionDate: existingDate(readField(task.fields, 'completion')),
  };
}

/** Whether the line carries a due date that is none, such as `2026-02-31`, and so says nothing to sync. */
export function hasImpossibleDueDate(task: ParsedTaskLine): boolean {
  const dueDate = readField(task.fields, 'due');

  return dueDate !== undefined && !isExistingDate(dueDate);
}

/** The line with one field set to a value, or without that field where there is none. */
export function withTaskField(
  task: ParsedTaskLine,
  name: SyncedTaskField,
  value: string | undefined,
  format: TaskFieldFormat,
): ParsedTaskLine {
  return withFields(
    task,
    value === undefined ? removeField(task.fields, name) : writeField(task.fields, name, value, format),
  );
}

/** An open task is no longer cancelled, so the Tasks plugin takes the date off when it opens one again. */
export function withoutCancelledDate(task: ParsedTaskLine): ParsedTaskLine {
  return withFields(task, removeField(task.fields, 'cancelled'));
}

function existingDate(date: string | undefined): string | undefined {
  return date !== undefined && isExistingDate(date) ? date : undefined;
}

function toPriority(value: string | undefined): TaskPriority | undefined {
  return TASK_PRIORITIES.find((priority) => priority === value);
}
