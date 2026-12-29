import { TaskProviderError } from './task-provider-error';

export interface ProviderAccount {
  id: string;
  displayName: string;
}

export interface ProviderProject {
  id: string;
  name: string;
  /** The project the provider files tasks into when none is chosen, such as Todoist's Inbox. */
  isDefault: boolean;
}

/** The Tasks plugin's levels, from most to least urgent; a task without a priority has none of them. */
export const TASK_PRIORITIES = ['highest', 'high', 'medium', 'low', 'lowest'] as const;

export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/** What the Tasks plugin's fields say about a task, in the plugin's own terms. */
export interface TaskFieldValues {
  readonly priority?: TaskPriority;
  /** A day such as `2026-09-20`, in the device's time zone. */
  readonly dueDate?: string;
  /** A rule such as `every week on Monday when done`, in the Tasks plugin's wording. */
  readonly recurrence?: string;
  /** The day a completed task was completed. */
  readonly completionDate?: string;
}

/** What to change about when a task is due: a value left out stays as the provider has it, null removes it. */
export interface ScheduleChange {
  readonly dueDate?: string | null;
  /** A rule the provider can express, in the wording `storedRecurrence` gives it. */
  readonly recurrence?: string | null;
}

/** Completes a task for good even if it recurs, where a provider would otherwise move it to its next date. */
export interface TaskCompletion {
  /** The day it counts as completed on, today where the line names none. */
  readonly date?: string;
}

export interface ProviderTask extends TaskFieldValues {
  id: string;
  title: string;
  /** Epoch ms the task was last modified, when the provider exposes one. */
  updatedAt?: number;
  embeddedBlockId?: string;
  /** Whether the task is done. A task missing from `listTasks` may still be completed rather than deleted or moved. */
  isCompleted: boolean;
  /** The project this task currently lives in, used to tell "completed but still here" apart from "moved elsewhere". */
  projectId: string;
  /** The current description, this plugin's footer included but none of the notices the provider keeps there. */
  description: string;
  labels: readonly string[];
  /** The id of the task this one is nested under, when it is nested under one at all. */
  parentId?: string;
  /** The rule a task recurs by, in the provider's wording, where it cannot be read as one of the Tasks plugin. */
  unsupportedRecurrence?: string;
  /** The rule its description names as one the provider does not support, see `noteUnsupportedRecurrence`. */
  notedRecurrence?: string;
}

/** Carries values for the Tasks plugin's fields only while that plugin is enabled. */
export interface NewTask extends TaskFieldValues {
  title: string;
  projectId: string;
  description?: string;
  labels?: readonly string[];
  /** The task to nest this one under, when it is created as a nested task. */
  parentId?: string;
  /** The state to create the task in; the line's own checkbox at the time it is created. */
  isCompleted: boolean;
}

/** The few words the settings tab needs to speak about this provider without naming it. */
export interface ProviderDescription {
  readonly displayName: string;
  readonly defaultProjectName: string;
  /** What to do while nothing is configured, shown below the provider's own credential settings. */
  readonly notConfiguredHint: string;
  /** The longest label it stores whole, declared only where it cuts a longer one off. */
  readonly maxLabelLength?: number;
}

export interface TaskProvider {
  readonly description: ProviderDescription;
  /**
   * A description as this provider will actually store it, declared only where the provider changes
   * one at all — Todoist strips the whole string, so whitespace at either end of it cannot carry
   * meaning. Leaving it out means the provider stores what it is given. Used to tell a genuine
   * remote edit apart from the provider's own normalization.
   */
  readonly storedDescription?: (description: string) => string;
  /**
   * The priority this provider reads back after storing the given one, declared only where it has
   * fewer levels, so two priorities it cannot tell apart are never taken for a change.
   */
  readonly storedPriority?: (priority: TaskPriority) => TaskPriority;
  /**
   * The Tasks plugin's own wording of a recurrence rule, or nothing where this provider cannot
   * express it. Leaving it out means the provider takes any rule as it is given.
   */
  readonly storedRecurrence?: (recurrence: string) => string | undefined;
  connect(): Promise<ProviderAccount>;
  listProjects(): Promise<ProviderProject[]>;
  listTasks(projectId: string): Promise<ProviderTask[]>;
  /**
   * Resolves to the task as the provider actually holds it, which may differ from what was asked,
   * or to nothing when the provider held creation back entirely rather than create anything at all.
   */
  createTask(task: NewTask): Promise<ProviderTask | undefined>;
  updateTaskTitle(taskId: string, title: string): Promise<void>;
  updateTaskDescription(taskId: string, description: string): Promise<void>;
  updateTaskLabels(taskId: string, labels: readonly string[]): Promise<void>;
  updateTaskPriority(taskId: string, priority: TaskPriority | undefined): Promise<void>;
  /**
   * Date and recurrence in one, since a provider may keep them as one value. Removing the date of a
   * task that still recurs gives it the next date its rule names.
   */
  updateTaskSchedule(taskId: string, change: ScheduleChange): Promise<void>;
  /** Names a rule the provider cannot express in the task's description, or takes that sentence away again. */
  noteUnsupportedRecurrence(taskId: string, recurrence: string | undefined): Promise<void>;
  /** A dedicated action rather than a field update, because that is how Todoist completes a task. */
  completeTask(taskId: string, completion?: TaskCompletion): Promise<void>;
  reopenTask(taskId: string): Promise<void>;
  /**
   * A dedicated action rather than a field update, because Todoist rejects `parent_id` on the
   * general update endpoint. Clearing a parent (`parentId` undefined) still needs the task's
   * current project, since Todoist only accepts that as `project_id` re-sent on the same project.
   * Resolves to whether the task now sits under the parent that was asked for: an open task can
   * never land under a completed one, and clearing a parent always succeeds.
   */
  reparentTask(taskId: string, parentId: string | undefined, projectId: string): Promise<boolean>;
  /** Moves the task to trash where the provider offers one, otherwise deletes it permanently. */
  removeTask(taskId: string): Promise<void>;
  /**
   * A task missing from a project's task list is ambiguous between deleted and moved elsewhere;
   * this tells them apart.
   */
  getTask(taskId: string): Promise<ProviderTask | undefined>;
}

export function defaultProjectOf(projects: readonly ProviderProject[]): ProviderProject {
  const fallback = projects.find((project) => project.isDefault) ?? projects[0];

  if (fallback === undefined) {
    throw new TaskProviderError('project-missing', 'The task manager listed no projects at all.');
  }

  return fallback;
}
