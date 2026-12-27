import { TaskFieldValues, TaskPriority, TaskProvider } from '../../task-provider';
import { TaskLink } from '../sync-state/task-links';

type AgreedTaskFields = Pick<TaskLink, 'lastSyncedPriority' | 'lastSyncedDueDate'>;

/** A provider with fewer levels keeps two priorities as one, which then count as the same. */
export function samePriority(
  provider: TaskProvider,
  left: TaskPriority | undefined,
  right: TaskPriority | undefined,
): boolean {
  const stored = (priority: TaskPriority | undefined): TaskPriority | undefined =>
    priority === undefined ? undefined : (provider.storedPriority?.(priority) ?? priority);

  return stored(left) === stored(right);
}

/**
 * What a line and the task just created from it agree on. A value only one of them holds is left
 * out, so the next pass sees it as a change on that side and syncs it.
 */
export function agreedTaskFields(
  provider: TaskProvider,
  line: TaskFieldValues,
  created: TaskFieldValues,
): AgreedTaskFields {
  return {
    lastSyncedPriority: samePriority(provider, line.priority, created.priority) ? line.priority : undefined,
    lastSyncedDueDate: line.dueDate === created.dueDate ? line.dueDate : undefined,
  };
}
