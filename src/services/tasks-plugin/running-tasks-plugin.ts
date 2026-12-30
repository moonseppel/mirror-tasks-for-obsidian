import { App } from 'obsidian';
import { isRecord } from '../../utils/type-guards';
import { TASKS_PLUGIN_ID } from './tasks-plugin-id';

/** Obsidian's public typings leave out the running plugins, so this is the one place that casts them. */
interface AppWithPlugins {
  readonly plugins?: { readonly plugins?: Readonly<Record<string, unknown>> };
}

/** Answers at once, unlike `TasksPluginReader`, which reads a file. */
export function isTasksPluginRunning(app: App): boolean {
  return runningTasksPlugin(app) !== undefined;
}

export function readTasksPluginApi(app: App): unknown {
  const tasksPlugin = runningTasksPlugin(app);

  return isRecord(tasksPlugin) ? tasksPlugin.apiV1 : undefined;
}

function runningTasksPlugin(app: App): unknown {
  return (app as unknown as AppWithPlugins).plugins?.plugins?.[TASKS_PLUGIN_ID];
}
