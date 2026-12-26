import { ObsidianHttpClient } from '../services/http/obsidian-http-client';
import { TodoistApiClient } from '../services/todoist/todoist-api-client';
import { TodoistCredentials } from '../services/todoist/todoist-credentials';
import { Logger } from '../utils/logger';

const logger = new Logger('Mirror Tasks:Migration');

/** Keeps a single run well within Todoist's rate limit; the next one picks up where it stopped. */
const MAX_LOOKUPS_PER_RUN = 50;

export type TodoistDescriptions = Pick<TodoistApiClient, 'listTasks' | 'getTask' | 'updateTaskDescription'>;

/** Rewrites the open tasks of the configured project and every linked task, open or completed. */
export class TodoistRewriter {
  private readonly api: TodoistDescriptions;

  constructor(api: TodoistDescriptions) {
    this.api = api;
  }

  /**
   * Every linked task found clean or rewritten is added to `checkedTaskIds`, even if a later one
   * fails. Resolves to whether no task carries anything of TaskBridge's any more.
   */
  async run(projectId: string, linkedTaskIds: readonly string[], checkedTaskIds: Set<string>): Promise<boolean> {
    const linked = new Set(linkedTaskIds);

    for (const task of await this.api.listTasks(projectId)) {
      if (task.migratedDescription !== undefined) {
        await this.rewrite(task.id);
      }

      if (linked.has(task.id)) {
        checkedTaskIds.add(task.id);
      }
    }

    const unchecked = linkedTaskIds.filter((taskId) => !checkedTaskIds.has(taskId));

    for (const taskId of unchecked.slice(0, MAX_LOOKUPS_PER_RUN)) {
      await this.rewrite(taskId);
      checkedTaskIds.add(taskId);
    }

    return unchecked.length <= MAX_LOOKUPS_PER_RUN;
  }

  /** Read right before it is written, so an edit made since the task was listed is never undone. */
  private async rewrite(taskId: string): Promise<void> {
    const description = (await this.api.getTask(taskId))?.migratedDescription;

    if (description !== undefined) {
      await this.api.updateTaskDescription(taskId, description);
      logger.debug('Rewrote the footer and notices of a task', { taskId });
    }
  }
}

export function createTodoistRewriter(credentials: TodoistCredentials): TodoistRewriter {
  return new TodoistRewriter(new TodoistApiClient(new ObsidianHttpClient(), () => credentials.readToken()));
}
