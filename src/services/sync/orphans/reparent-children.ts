import { Logger } from '../../../utils/logger';
import { TaskProvider } from '../../task-provider';
import { ProjectTasks } from '../sync-run/project-resolver';

const logger = new Logger('Mirror Tasks:Sync');

/** The project's tasks as the run fetched them, and the ones it has removed since. */
export interface TaskRemovals {
  readonly project: ProjectTasks;
  readonly removedTaskIds: Set<string>;
}

/** Removes one task alone, and remembers it for whatever else in the run still sees it in the fetched list. */
export async function removeTaskKeepingChildren(
  provider: TaskProvider,
  removals: TaskRemovals,
  taskId: string,
): Promise<void> {
  await promoteChildrenToTopLevel(provider, removals, taskId);
  await provider.removeTask(taskId);
  removals.removedTaskIds.add(taskId);
}

/**
 * Removing a task cascades to its descendants on the provider side (a discovered Todoist
 * behavior, documented in claude.md/gemini.md), which would silently take down any child still
 * linked to a line in the note. Every direct child is promoted to top-level first, so the
 * following pass's ordinary parent-field sync is the only thing that ever decides where it
 * settles — recursing isn't needed, since a grandchild's own parent is the child, not the task
 * being removed, and the child keeps its whole subtree intact once it is no longer nested under it.
 */
export async function promoteChildrenToTopLevel(
  provider: TaskProvider,
  { project, removedTaskIds }: TaskRemovals,
  parentTaskId: string,
): Promise<void> {
  for (const child of project.tasks) {
    if (child.parentId === parentTaskId && !removedTaskIds.has(child.id)) {
      await provider.reparentTask(child.id, undefined, project.id);
      logger.debug('Promoted a sub-task to top-level before its parent is deleted', { taskId: child.id, parentTaskId });
    }
  }
}
