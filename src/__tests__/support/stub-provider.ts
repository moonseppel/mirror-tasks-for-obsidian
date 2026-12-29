import {
  NewTask,
  ProviderAccount,
  ProviderDescription,
  ProviderProject,
  ProviderTask,
  ScheduleChange,
  TaskCompletion,
  TaskPriority,
  TaskProvider,
} from '../../services/task-provider';

/** A test only has to spell out the fields a scenario actually cares about; the rest default in. */
export type LooseProviderTask = Pick<ProviderTask, 'id' | 'title'> & Partial<Omit<ProviderTask, 'id' | 'title'>>;

const TODOIST: ProviderDescription = {
  displayName: 'Todoist',
  defaultProjectName: 'Inbox',
  notConfiguredHint: 'No API token configured. Add one above to connect to Todoist.',
  maxLabelLength: 128,
};

export interface StubProviderOptions {
  /** Todoist, unless the scenario is about a provider of another name. */
  description?: ProviderDescription;
  connect?: () => Promise<ProviderAccount>;
  listProjects?: () => Promise<ProviderProject[]>;
  listTasks?: (projectId: string) => Promise<LooseProviderTask[]>;
  /** Undefined when the scenario stands in for a provider that holds creation back entirely. */
  createTask?: (task: NewTask) => Promise<LooseProviderTask | undefined>;
  updateTaskTitle?: (taskId: string, title: string) => Promise<void>;
  updateTaskDescription?: (taskId: string, description: string) => Promise<void>;
  updateTaskLabels?: (taskId: string, labels: readonly string[]) => Promise<void>;
  updateTaskPriority?: (taskId: string, priority: TaskPriority | undefined) => Promise<void>;
  updateTaskSchedule?: (taskId: string, change: ScheduleChange) => Promise<void>;
  noteUnsupportedRecurrence?: (taskId: string, recurrence: string | undefined) => Promise<void>;
  completeTask?: (taskId: string, completion?: TaskCompletion) => Promise<void>;
  reopenTask?: (taskId: string) => Promise<void>;
  reparentTask?: (taskId: string, parentId: string | undefined, projectId: string) => Promise<boolean>;
  removeTask?: (taskId: string) => Promise<void>;
  getTask?: (taskId: string) => Promise<LooseProviderTask | undefined>;
  /** Left out by a stub standing in for a provider that stores a description exactly as given. */
  storedDescription?: (description: string) => string;
  storedPriority?: (priority: TaskPriority) => TaskPriority;
  storedRecurrence?: (recurrence: string) => string | undefined;
}

/** Every port method, so a test only has to spell out the ones it actually exercises. */
export function stubProvider(options: StubProviderOptions = {}): TaskProvider {
  const { listTasks, createTask, getTask } = options;

  return {
    description: options.description ?? TODOIST,
    storedDescription: options.storedDescription,
    storedPriority: options.storedPriority,
    storedRecurrence: options.storedRecurrence,
    connect: options.connect ?? notStubbed('connect'),
    listProjects: options.listProjects ?? notStubbed('listProjects'),
    listTasks: listTasks
      ? (projectId) => listTasks(projectId).then((tasks) => tasks.map(withTaskDefaults))
      : notStubbed('listTasks'),
    createTask: createTask
      ? (task) => createTask(task).then((created) => (created === undefined ? undefined : withCreatedTaskDefaults(task, created)))
      : notStubbed('createTask'),
    updateTaskTitle: options.updateTaskTitle ?? notStubbed('updateTaskTitle'),
    updateTaskDescription: options.updateTaskDescription ?? notStubbed('updateTaskDescription'),
    updateTaskLabels: options.updateTaskLabels ?? notStubbed('updateTaskLabels'),
    updateTaskPriority: options.updateTaskPriority ?? notStubbed('updateTaskPriority'),
    updateTaskSchedule: options.updateTaskSchedule ?? notStubbed('updateTaskSchedule'),
    noteUnsupportedRecurrence: options.noteUnsupportedRecurrence ?? notStubbed('noteUnsupportedRecurrence'),
    completeTask: options.completeTask ?? notStubbed('completeTask'),
    reopenTask: options.reopenTask ?? notStubbed('reopenTask'),
    reparentTask: options.reparentTask ?? notStubbed('reparentTask'),
    removeTask: options.removeTask ?? notStubbed('removeTask'),
    getTask: getTask
      ? (taskId) => getTask(taskId).then((task) => (task === undefined ? undefined : withTaskDefaults(task)))
      : notStubbed('getTask'),
  };
}

function notStubbed(name: string): () => never {
  return () => {
    throw new Error(`${name} was called but this stub does not implement it.`);
  };
}

function withTaskDefaults(task: LooseProviderTask): ProviderTask {
  return { isCompleted: false, projectId: '', description: '', labels: [], ...task };
}

/** Todoist answers a create with the parent, state and fields it was actually given, unless a test overrides either. */
function withCreatedTaskDefaults(requested: NewTask, created: LooseProviderTask): ProviderTask {
  const { isCompleted, parentId, priority, dueDate, recurrence } = requested;

  return withTaskDefaults({ isCompleted, parentId, priority, dueDate, recurrence, ...created });
}
