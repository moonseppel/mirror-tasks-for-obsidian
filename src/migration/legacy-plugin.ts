import { App } from 'obsidian';

export const LEGACY_PLUGIN_ID = 'task-bridge';

/** The plugin manager is not in Obsidian's public typings, so the cast lives here alone. */
interface PluginManager {
  readonly enabledPlugins: ReadonlySet<string>;
  readonly plugins: Readonly<Record<string, unknown>>;
  disablePluginAndSave(id: string): Promise<void>;
}

/**
 * Enabled or still loaded: Obsidian starts plugins from a copy of the enabled list, so TaskBridge
 * can come up after having been disabled during that same start.
 */
export function isLegacyPluginActive(app: App): boolean {
  const manager = pluginManagerOf(app);

  return (
    manager !== undefined &&
    (manager.enabledPlugins.has(LEGACY_PLUGIN_ID) || manager.plugins[LEGACY_PLUGIN_ID] !== undefined)
  );
}

/** Resolves to whether TaskBridge was active and no longer is. */
export async function disableLegacyPlugin(app: App): Promise<boolean> {
  if (!isLegacyPluginActive(app)) {
    return false;
  }

  await pluginManagerOf(app)?.disablePluginAndSave(LEGACY_PLUGIN_ID);

  if (isLegacyPluginActive(app)) {
    throw new Error('TaskBridge is still active after it was disabled.');
  }

  return true;
}

function pluginManagerOf(app: App): PluginManager | undefined {
  return (app as unknown as { plugins?: PluginManager }).plugins;
}
