import { TaskFieldValues, TaskPriority, TaskProvider } from '../../task-provider';
import { TaskLink } from '../sync-state/task-links';

type AgreedTaskFields = Pick<TaskLink, 'lastSyncedPriority' | 'lastSyncedDueDate' | 'lastSyncedRecurrence'>;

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
 * The rule as both sides know it. One the provider cannot express counts as none, since that is
 * what the provider has; the rule itself stays in the line.
 */
export function sharedRecurrence(provider: TaskProvider, recurrence: string | undefined): string | undefined {
  if (recurrence === undefined || provider.storedRecurrence === undefined) {
    return recurrence;
  }

  return provider.storedRecurrence(recurrence);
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
  const recurrence = sharedRecurrence(provider, line.recurrence);

  return {
    lastSyncedPriority: samePriority(provider, line.priority, created.priority) ? line.priority : undefined,
    lastSyncedDueDate: line.dueDate === created.dueDate ? line.dueDate : undefined,
    lastSyncedRecurrence: recurrence === created.recurrence ? recurrence : undefined,
  };
}
