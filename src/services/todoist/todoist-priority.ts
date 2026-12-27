import { TaskPriority } from '../task-provider';

/**
 * Todoist knows three levels besides none, so two pairs share one. In its API 4 is the most urgent,
 * which its apps show as priority 1.
 */
const API_PRIORITY: Readonly<Record<TaskPriority, number>> = { highest: 4, high: 4, medium: 3, low: 2, lowest: 2 };

const NO_PRIORITY = 1;

const PRIORITY_BY_API: ReadonlyMap<number, TaskPriority> = new Map([
  [4, 'high'],
  [3, 'medium'],
  [2, 'low'],
]);

export function toApiPriority(priority: TaskPriority | undefined): number {
  return priority === undefined ? NO_PRIORITY : API_PRIORITY[priority];
}

export function fromApiPriority(priority: number | undefined): TaskPriority | undefined {
  return priority === undefined ? undefined : PRIORITY_BY_API.get(priority);
}
