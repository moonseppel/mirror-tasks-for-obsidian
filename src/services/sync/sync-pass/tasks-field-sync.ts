import { taskFieldsOf, withTaskField } from '../../tasks-plugin/task-line-fields';
import { TaskFieldFormat } from '../../tasks-plugin/tasks-fields';
import { ProviderTask, TaskProvider } from '../../task-provider';
import { TaskLinkStore } from '../sync-state/task-links';
import { samePriority } from './agreed-task-fields';
import { syncField } from './field-sync';
import { LinkedLine, recordTaskEdit } from './sync-pass';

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
}
