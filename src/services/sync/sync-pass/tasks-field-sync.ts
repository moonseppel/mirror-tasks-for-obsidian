import { hasImpossibleDueDate, taskFieldsOf, withTaskField } from '../../tasks-plugin/task-line-fields';
import { TaskFieldFormat } from '../../tasks-plugin/tasks-fields';
import { ProviderTask, ScheduleChange, TaskProvider } from '../../task-provider';
import { TaskLink, TaskLinkStore } from '../sync-state/task-links';
import { samePriority, sharedRecurrence } from './agreed-task-fields';
import { syncField } from './field-sync';
import { LinkedLine, recordTaskEdit, withLatestLink } from './sync-pass';

/** The local changes to when a task is due, gathered so they reach the provider as one. */
interface SchedulePush {
  change: ScheduleChange;
  agreed: Partial<TaskLink>;
  fields: number;
}

/** Syncs the values of the Tasks plugin's fields, each on its own like every other field of a task. */
export class TasksFieldSync {
  private readonly provider: TaskProvider;
  private readonly links: TaskLinkStore;

  constructor(provider: TaskProvider, links: TaskLinkStore) {
    this.provider = provider;
    this.links = links;
  }

  async sync(linked: LinkedLine, remoteTask: ProviderTask, format: TaskFieldFormat): Promise<void> {
    await this.syncPriority(linked, remoteTask, format);
    await this.syncSchedule(withLatestLink(linked, this.links), remoteTask, format);
  }

  private async syncPriority(linked: LinkedLine, remoteTask: ProviderTask, format: TaskFieldFormat): Promise<void> {
    const { line, link } = linked;
    const local = taskFieldsOf(line.task).priority;
    const remote = remoteTask.priority;

    await syncField(line, {
      field: 'priority',
      local,
      remote,
      lastSynced: link.lastSyncedPriority,
      remoteUpdatedAt: remoteTask.updatedAt,
      equals: (left, right) => samePriority(this.provider, left, right),
      settle: () => this.links.set({ ...link, lastSyncedPriority: remote }),
      push: async () => {
        await this.provider.updateTaskPriority(link.providerTaskId, local);
        this.links.set({ ...link, lastSyncedPriority: local });
        line.pass.outcome.pushed += 1;
      },
      pull: () => {
        this.links.set({ ...link, lastSyncedPriority: remote });
        recordTaskEdit(line, (task) => withTaskField(task, 'priority', remote, format));
        line.pass.outcome.pulled += 1;
      },
    });
  }

  /** Todoist keeps everything about when a task is due as one value, so it is written in one go. */
  private async syncSchedule(linked: LinkedLine, remoteTask: ProviderTask, format: TaskFieldFormat): Promise<void> {
    const push: SchedulePush = { change: {}, agreed: {}, fields: 0 };

    await this.syncDueDate(linked, remoteTask, format, push);
    await this.syncRecurrence(withLatestLink(linked, this.links), remoteTask, format, push);

    if (push.fields === 0) {
      return;
    }

    const { line, link } = withLatestLink(linked, this.links);

    await this.provider.updateTaskSchedule(link.providerTaskId, push.change);
    this.links.set({ ...link, ...push.agreed });
    line.pass.outcome.pushed += push.fields;
  }

  private async syncDueDate(
    linked: LinkedLine,
    remoteTask: ProviderTask,
    format: TaskFieldFormat,
    push: SchedulePush,
  ): Promise<void> {
    const { line, link } = linked;
    const local = taskFieldsOf(line.task).dueDate;
    const remote = remoteTask.dueDate;

    if (hasImpossibleDueDate(line.task)) {
      return;
    }

    await syncField(line, {
      field: 'due date',
      local,
      remote,
      lastSynced: link.lastSyncedDueDate,
      remoteUpdatedAt: remoteTask.updatedAt,
      settle: () => this.links.set({ ...link, lastSyncedDueDate: remote }),
      push: () => {
        push.change = { ...push.change, dueDate: local ?? null };
        push.agreed = { ...push.agreed, lastSyncedDueDate: local };
        push.fields += 1;
        return Promise.resolve();
      },
      pull: () => {
        this.links.set({ ...link, lastSyncedDueDate: remote });
        recordTaskEdit(line, (task) => withTaskField(task, 'due', remote, format));
        line.pass.outcome.pulled += 1;
      },
    });
  }

  /** A rule only one side can express counts as none here, so neither side takes the other's away. */
  private async syncRecurrence(
    linked: LinkedLine,
    remoteTask: ProviderTask,
    format: TaskFieldFormat,
    push: SchedulePush,
  ): Promise<void> {
    const { line, link } = linked;
    const local = sharedRecurrence(this.provider, taskFieldsOf(line.task).recurrence);
    const remote = remoteTask.recurrence;

    await syncField(line, {
      field: 'recurrence',
      local,
      remote,
      lastSynced: link.lastSyncedRecurrence,
      remoteUpdatedAt: remoteTask.updatedAt,
      settle: () => this.links.set({ ...link, lastSyncedRecurrence: remote }),
      push: () => {
        push.change = { ...push.change, recurrence: local ?? null };
        push.agreed = { ...push.agreed, lastSyncedRecurrence: local };
        push.fields += 1;
        return Promise.resolve();
      },
      pull: () => {
        this.links.set({ ...link, lastSyncedRecurrence: remote });
        recordTaskEdit(line, (task) => withTaskField(task, 'recurrence', remote, format));
        line.pass.outcome.pulled += 1;
      },
    });
  }
}
