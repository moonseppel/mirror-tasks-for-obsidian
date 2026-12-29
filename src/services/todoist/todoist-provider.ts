import { ObsidianHttpClient } from '../http/obsidian-http-client';
import {
  NewTask,
  ProviderAccount,
  ProviderProject,
  ProviderTask,
  ScheduleChange,
  TaskCompletion,
  TaskPriority,
  TaskProvider,
} from '../task-provider';
import { childNoticesIn, withChildNotices, withoutChildNotices } from './child-notice';
import { TodoistApiClient, TodoistProject, TodoistTask, TodoistUser } from './todoist-api-client';
import { TodoistCredentials } from './todoist-credentials';
import { localDateOf } from '../../utils/calendar-date';
import { localDueDate, onDate, ruleOf, startOfDate, withRule } from './todoist-due';
import { TodoistNesting } from './todoist-nesting';
import { fromApiPriority, toApiPriority } from './todoist-priority';
import { recurrenceOf, storedRecurrence, toTodoistRule } from './todoist-recurrence';
import { recurrenceNotedIn, withRecurrenceNoted, withoutRecurrenceNotice } from './todoist-recurrence-notice';

export class TodoistProvider implements TaskProvider {
  readonly description = {
    displayName: 'Todoist',
    defaultProjectName: 'Inbox',
    notConfiguredHint: 'No API token configured. Add one above to connect to Todoist.',
    maxLabelLength: 128,
  };
  private readonly api: TodoistApiClient;
  private readonly nesting: TodoistNesting;

  constructor(api: TodoistApiClient) {
    this.api = api;
    this.nesting = new TodoistNesting(api);
  }

  /** Todoist stores a description with the whole string stripped, keeping every byte between its ends. */
  storedDescription(description: string): string {
    return description.trim();
  }

  storedPriority(priority: TaskPriority): TaskPriority {
    return fromApiPriority(toApiPriority(priority)) ?? priority;
  }

  storedRecurrence(recurrence: string): string | undefined {
    return storedRecurrence(recurrence);
  }

  async connect(): Promise<ProviderAccount> {
    const user = await this.api.fetchUser();

    return { id: user.id, displayName: describeUser(user) };
  }

  async listProjects(): Promise<ProviderProject[]> {
    return (await this.api.listProjects()).map(toProviderProject);
  }

  async listTasks(projectId: string): Promise<ProviderTask[]> {
    return (await this.api.listTasks(projectId)).map(toProviderTask);
  }

  async createTask(task: NewTask): Promise<ProviderTask | undefined> {
    const created = await this.nesting.create(task);

    return created === undefined ? undefined : toProviderTask(created);
  }

  async updateTaskTitle(taskId: string, title: string): Promise<void> {
    await this.api.updateTaskContent(taskId, title);
  }

  /** Reads the task first so the notices this plugin left on it survive the overwrite. */
  async updateTaskDescription(taskId: string, description: string): Promise<void> {
    const current = (await this.api.getTask(taskId))?.description ?? '';
    const withNotices = withChildNotices(description, childNoticesIn(current));

    await this.api.updateTaskDescription(taskId, withRecurrenceNoted(withNotices, recurrenceNotedIn(current)));
  }

  async updateTaskLabels(taskId: string, labels: readonly string[]): Promise<void> {
    await this.api.updateTaskLabels(taskId, labels);
  }

  async updateTaskPriority(taskId: string, priority: TaskPriority | undefined): Promise<void> {
    await this.api.updateTaskPriority(taskId, toApiPriority(priority));
  }

  /** Reads the task first, so what the change leaves out, such as a time of day, is written back with it. */
  async updateTaskSchedule(taskId: string, change: ScheduleChange): Promise<void> {
    const due = (await this.api.getTask(taskId))?.due;
    const date = changed(change.dueDate, due === undefined ? undefined : localDueDate(due));
    const rule = change.recurrence === undefined ? ruleOf(due) : toTodoistRule(change.recurrence ?? '');

    if (date !== undefined) {
      await this.api.updateTaskDue(taskId, withRule(onDate(due, date), rule));
      return;
    }

    await (rule === undefined
      ? this.api.clearTaskDue(taskId)
      : this.api.updateTaskDueString(taskId, rule.string, rule.lang));
  }

  async noteUnsupportedRecurrence(taskId: string, recurrence: string | undefined): Promise<void> {
    const current = (await this.api.getTask(taskId))?.description ?? '';

    await this.api.updateTaskDescription(taskId, withRecurrenceNoted(current, recurrence));
  }

  async completeTask(taskId: string, completion?: TaskCompletion): Promise<void> {
    await (completion === undefined
      ? this.api.completeTask(taskId)
      : this.api.completeTaskForGood(taskId, startOfDate(completion.date)));
  }

  async reopenTask(taskId: string): Promise<void> {
    await this.api.reopenTask(taskId);
  }

  async reparentTask(taskId: string, parentId: string | undefined, projectId: string): Promise<boolean> {
    return this.nesting.reparent(taskId, parentId, projectId);
  }

  /** Todoist offers no trash for tasks, so removal here is always the permanent delete. */
  async removeTask(taskId: string): Promise<void> {
    await this.api.deleteTask(taskId);
  }

  async getTask(taskId: string): Promise<ProviderTask | undefined> {
    const task = await this.api.getTask(taskId);

    return task === undefined ? undefined : toProviderTask(task);
  }
}

export function createTodoistProvider(credentials: TodoistCredentials): TodoistProvider {
  return new TodoistProvider(new TodoistApiClient(new ObsidianHttpClient(), () => credentials.readToken()));
}

/** A value left out of a change stays as it is, and null takes it away. */
function changed<T>(change: T | null | undefined, current: T | undefined): T | undefined {
  return change === undefined ? current : (change ?? undefined);
}

function toProviderProject(project: TodoistProject): ProviderProject {
  return { id: project.id, name: project.name, isDefault: project.isInbox };
}

function toProviderTask(task: TodoistTask): ProviderTask {
  return {
    id: task.id,
    title: task.content,
    updatedAt: task.updatedAt,
    embeddedBlockId: task.embeddedBlockId,
    isCompleted: task.isCompleted,
    projectId: task.projectId,
    description: withoutRecurrenceNotice(withoutChildNotices(task.description)),
    labels: task.labels,
    parentId: task.parentId,
    priority: fromApiPriority(task.priority),
    dueDate: task.due === undefined ? undefined : localDueDate(task.due),
    completionDate: task.completedAt === undefined ? undefined : localDateOf(new Date(task.completedAt)),
    ...recurrenceOf(task.due),
    notedRecurrence: recurrenceNotedIn(task.description),
  };
}

function describeUser(user: TodoistUser): string {
  return [user.fullName, user.email, user.id].find((value) => value.length > 0) ?? user.id;
}
