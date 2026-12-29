import { PendingRemoval } from '../orphans/orphan-housekeeping';
import { CleanupSync } from './sync-runner';

export interface TaskCleanupDependencies {
  readonly sync: (approvedTaskIds: ReadonlySet<string>) => Promise<CleanupSync>;
  readonly confirm: (pending: readonly PendingRemoval[]) => Promise<boolean>;
  readonly inform: (message: string) => void;
  readonly providerName: string;
}

/**
 * Deletes all tasks up for deletion at once: sync, ask, then sync again with the tasks shown. The second
 * sync decides anew what is still up for deletion, so a task whose line came back meanwhile survives.
 */
export class TaskCleanup {
  private readonly dependencies: TaskCleanupDependencies;
  private isRunning = false;

  constructor(dependencies: TaskCleanupDependencies) {
    this.dependencies = dependencies;
  }

  /** Running the command again while its dialog is open would only open a second one. */
  async run(): Promise<void> {
    if (this.isRunning) {
      return;
    }

    this.isRunning = true;

    try {
      await this.askAndDelete();
    } finally {
      this.isRunning = false;
    }
  }

  private async askAndDelete(): Promise<void> {
    const { sync, confirm, inform } = this.dependencies;
    const current = await sync(new Set());

    if (current.kind !== 'synced') {
      inform(this.describeStopped(current.kind));
      return;
    }

    const pending = current.result.pendingRemovals;

    if (pending.length === 0) {
      inform('there are no orphaned tasks to delete.');
      return;
    }

    if (await confirm(pending)) {
      await this.deleteApproved(new Set(pending.map((task) => task.taskId)));
    }
  }

  private async deleteApproved(approved: ReadonlySet<string>): Promise<void> {
    const { sync, inform } = this.dependencies;
    const deletion = await sync(approved);

    if (deletion.kind !== 'synced') {
      inform(this.describeStopped(deletion.kind));
      return;
    }

    const { removedTaskIds } = deletion.result;
    const deletedCount = [...approved].filter((taskId) => removedTaskIds.has(taskId)).length;

    inform(this.describeDeletion(deletedCount, approved.size - deletedCount));
  }

  private describeDeletion(deletedCount: number, keptCount: number): string {
    const deleted = `deleted ${countOfTasks(deletedCount)} from ${this.dependencies.providerName}.`;

    return keptCount === 0
      ? deleted
      : `${deleted} Left out ${countOfTasks(keptCount)} no longer up for deletion.`;
  }

  /** Said even though a failed sync is reported on its own: one that keeps failing is only logged there. */
  private describeStopped(kind: 'no-notes-in-scope' | 'failed'): string {
    return kind === 'no-notes-in-scope'
      ? 'no orphaned tasks were deleted, because the settings select no notes to sync.'
      : `syncing with ${this.dependencies.providerName} failed, so orphaned tasks may be left. ` +
          'Run the command again to delete them.';
  }
}

export function countOfTasks(count: number): string {
  return count === 1 ? '1 task' : `${count} tasks`;
}
