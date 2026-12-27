import { ParsedTaskLine, withFields } from '../sync/task-format/task-line';
import { TASK_PRIORITIES, TaskFieldValues, TaskPriority } from '../task-provider';
import { SyncedTaskField, TaskFieldFormat, readField, removeField, writeField } from './tasks-fields';

/** The values of the synced Tasks plugin fields a task line carries. */
export function taskFieldsOf(task: ParsedTaskLine): TaskFieldValues {
  return { priority: toPriority(readField(task.fields, 'priority')) };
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

function toPriority(value: string | undefined): TaskPriority | undefined {
  return TASK_PRIORITIES.find((priority) => priority === value);
}
