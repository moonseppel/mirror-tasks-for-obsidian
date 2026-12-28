import { OrphanTracker } from '../../services/sync/orphans/orphan-tracker';
import { TaskSync, TaskSyncDependencies } from '../../services/sync/sync-pass/task-sync';

type Essentials = 'filesInScope' | 'noteFor' | 'provider' | 'links';

/** What a scenario has to say about a sync; whatever else it leaves out, or leaves undefined, gets a default. */
export type TaskSyncSetup = Pick<TaskSyncDependencies, Essentials> & Partial<TaskSyncDependencies>;

/** The plugin itself has to hand in every dependency, so only the tests have defaults for them. */
export function newTaskSync(setup: TaskSyncSetup): TaskSync {
  return new TaskSync({ ...defaults(), ...withoutUndefined(setup) });
}

function defaults(): Omit<TaskSyncDependencies, Essentials> {
  return {
    saveLinks: () => Promise.resolve(),
    getDeviceTag: () => '',
    orphans: new OrphanTracker(),
    isTagInScope: () => true,
    existsOutsideIgnoredFiles: () => Promise.resolve(false),
    locateParentFile: () => Promise.resolve(undefined),
    readTabSize: () => undefined,
    describeScope: () => ({}),
    isTasksPluginEnabled: () => Promise.resolve(false),
    readFieldFormat: () => Promise.resolve('emoji'),
    readDeletionTag: () => '',
    completeTaskLine: () => undefined,
  };
}

/** Spreading an undefined value would take the place of its default. */
function withoutUndefined<T extends object>(setup: T): T {
  return Object.fromEntries(Object.entries(setup).filter(([, value]) => value !== undefined)) as T;
}
