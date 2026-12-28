import { Logger } from '../../../utils/logger';
import { ProviderTask, TaskProvider } from '../../task-provider';
import { taskFieldsOf, withTaskField, withoutCancelledDate } from '../../tasks-plugin/task-line-fields';
import { TaskLineCompleter } from '../../tasks-plugin/task-line-completer';
import { TaskLinkStore, linkIds } from '../sync-state/task-links';
import { ParsedTaskLine, isDone } from '../task-format/task-line';
import { syncField } from './field-sync';
import { NextOccurrence } from './next-occurrence';
import { latestTask, recordTaskEdit } from './pass-edits';
import { LinkedLine, withLatestLink } from './sync-pass';
import { TasksFieldSync } from './tasks-field-sync';

const logger = new Logger('Mirror Tasks:Sync');

export interface CompletionSyncDependencies {
  readonly provider: TaskProvider;
  readonly links: TaskLinkStore;
  readonly tasksFieldSync: TasksFieldSync;
  readonly completeTaskLine: TaskLineCompleter;
}

/** Syncs whether a task is done, and what follows from it for one that recurs. */
export class CompletionSync {
  private readonly provider: TaskProvider;
  private readonly links: TaskLinkStore;
  private readonly tasksFieldSync: TasksFieldSync;
  private readonly nextOccurrence: NextOccurrence;

  constructor({ provider, links, tasksFieldSync, completeTaskLine }: CompletionSyncDependencies) {
    this.provider = provider;
    this.links = links;
    this.tasksFieldSync = tasksFieldSync;
    this.nextOccurrence = new NextOccurrence(links, completeTaskLine);
  }

  async sync(linked: LinkedLine, remoteTask: ProviderTask): Promise<void> {
    const { line, link } = linked;
    const localDone = isDone(line.task);

    await syncField(line, {
      field: 'completion',
      local: localDone,
      remote: remoteTask.isCompleted,
      lastSynced: link.lastSyncedDone ?? false,
      remoteUpdatedAt: remoteTask.updatedAt,
      settle: () => this.links.set({ ...link, lastSyncedDone: remoteTask.isCompleted }),
      push: () =>
        localDone && recursOnlyInProvider(linked, remoteTask)
          ? this.completeOccurrence(linked)
          : this.pushDone(linked, localDone),
      pull: () => this.pullDone(linked, remoteTask),
    });
  }

  private async pushDone(linked: LinkedLine, done: boolean): Promise<void> {
    const { line, link } = linked;

    await (done ? this.complete(linked) : this.provider.reopenTask(link.providerTaskId));
    this.links.set({ ...link, lastSyncedDone: done });
    line.pass.outcome.pushed += 1;
  }

  /**
   * With the Tasks plugin, a completed recurring line is done for good: the next occurrence is a line
   * of its own, which becomes a task of its own. The completion date can only be sent along with it,
   * so changing it later has no effect in the provider.
   */
  private async complete({ line, link }: LinkedLine): Promise<void> {
    await (line.pass.fieldFormat === undefined
      ? this.provider.completeTask(link.providerTaskId)
      : this.provider.completeTask(link.providerTaskId, { date: taskFieldsOf(line.task).completionDate }));
  }

  /**
   * No line follows for the next occurrence of a series only the provider knows, so its task is moved
   * on instead and the line opened again. The completion is remembered before the task is read again:
   * should that fail, the next pass pulls the open task rather than completing another occurrence.
   */
  private async completeOccurrence(linked: LinkedLine): Promise<void> {
    const { line, link } = linked;

    await this.provider.completeTask(link.providerTaskId);
    this.links.set({ ...link, lastSyncedDone: true });
    line.pass.outcome.pushed += 1;

    const next = await this.provider.getTask(link.providerTaskId);

    if (next === undefined || next.isCompleted) {
      logger.debug('Completed the last occurrence of a task only the task manager repeats', linkIds(link));
      return;
    }

    logger.debug('Moved a task only the task manager repeats to its next date', linkIds(link));
    this.pullDone(withLatestLink(linked, this.links), next);
    this.tasksFieldSync.pullNextDueDate(withLatestLink(linked, this.links), next.dueDate);
  }

  private pullDone(linked: LinkedLine, remoteTask: ProviderTask): void {
    const { line, link } = linked;
    const { fieldFormat } = line.pass;
    const { isCompleted, completionDate } = remoteTask;

    this.links.set({ ...link, lastSyncedDone: isCompleted });
    line.pass.outcome.pulled += 1;

    if (fieldFormat === undefined) {
      recordTaskEdit(line, (task) => ({ ...task, checkbox: isCompleted ? 'x' : ' ' }));
      return;
    }

    if (!isCompleted) {
      recordTaskEdit(line, (task) => ({ ...task, checkbox: ' ' }));
      recordTaskEdit(line, (task) => withTaskField(withoutCancelledDate(task), 'completion', undefined, fieldFormat));
      return;
    }

    const isCompletedAlready =
      recursOnlyInNote(latestTask(line), remoteTask) &&
      this.nextOccurrence.completeLine(linked, completionDate, fieldFormat);

    if (!isCompletedAlready) {
      recordTaskEdit(line, (task) => withTaskField({ ...task, checkbox: 'x' }, 'completion', completionDate, fieldFormat));
    }
  }
}

/**
 * Whether the task still recurs, its schedule already synced, by a rule its line did not have when the
 * pass read it. One pulled in this same pass does not count: the Tasks plugin knew no rule when the
 * line was completed, so it wrote no next occurrence.
 */
function recursOnlyInProvider({ line, link }: LinkedLine, remoteTask: ProviderTask): boolean {
  const recursInProvider = link.lastSyncedRecurrence !== undefined || remoteTask.unsupportedRecurrence !== undefined;

  return line.pass.fieldFormat !== undefined && recursInProvider && taskFieldsOf(line.task).recurrence === undefined;
}

/** The mirror of `recursOnlyInProvider`: completing the task there added no next occurrence anywhere. */
function recursOnlyInNote(task: ParsedTaskLine, remoteTask: ProviderTask): boolean {
  const recursInProvider = remoteTask.recurrence !== undefined || remoteTask.unsupportedRecurrence !== undefined;

  return !recursInProvider && taskFieldsOf(task).recurrence !== undefined;
}
