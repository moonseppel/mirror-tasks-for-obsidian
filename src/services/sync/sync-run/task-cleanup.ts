import { PendingRemoval } from '../orphans/orphan-housekeeping';
import { CleanupSync } from './sync-runner';

export type CleanupChoice = 'marked' | 'all' | 'cancel';

export interface TaskCleanupDependencies {
  readonly sync: (approvedTaskIds: ReadonlySet<string>) => Promise<CleanupSync>;
  readonly ask: (pending: readonly PendingRemoval[]) => Promise<CleanupChoice>;
  readonly inform: (message: string) => void;
  readonly providerName: string;
}

/**
 * Deletes tasks up for deletion at once: sync, ask, then sync again with what was chosen. The second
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
    const { sync, ask, inform } = this.dependencies;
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

    const chosen = tasksChosenBy(await ask(pending), pending);

    if (chosen.size > 0) {
      await this.deleteChosen(chosen);
    }
  }

  private async deleteChosen(chosen: ReadonlySet<string>): Promise<void> {
    const { sync, inform } = this.dependencies;
    const deletion = await sync(chosen);

    if (deletion.kind !== 'synced') {
      inform(this.describeStopped(deletion.kind));
      return;
    }

    const { removedTaskIds } = deletion.result;
    const deletedCount = [...chosen].filter((taskId) => removedTaskIds.has(taskId)).length;

    inform(this.describeDeletion(deletedCount, chosen.size - deletedCount));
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

function tasksChosenBy(choice: CleanupChoice, pending: readonly PendingRemoval[]): Set<string> {
  const chosen = choice === 'cancel' ? [] : pending.filter((task) => choice === 'all' || task.isMarked);

  return new Set(chosen.map((task) => task.taskId));
}

function countOfTasks(count: number): string {
  return count === 1 ? '1 task' : `${count} tasks`;
}
