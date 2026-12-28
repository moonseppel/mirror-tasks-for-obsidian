import { DataAdapter, normalizePath } from 'obsidian';
import { Logger } from '../../utils/logger';
import { isRecord } from '../../utils/type-guards';
import { TaskFieldFormat } from './tasks-fields';
import { TASKS_PLUGIN_ID } from './tasks-plugin-id';

const logger = new Logger('Mirror Tasks:TasksPlugin');

const ENABLED_PLUGINS_FILE = 'community-plugins.json';
const TASKS_SETTINGS_FILE = `plugins/${TASKS_PLUGIN_ID}/data.json`;
const DATAVIEW_FORMAT = 'dataview';

const UNREADABLE_PLUGINS_LOG =
  'Could not read which community plugins are enabled; assuming the Tasks plugin is off';
const UNREADABLE_SETTINGS_LOG =
  'Could not read the settings of the Tasks plugin; writing its fields in the emoji format';

export type ConfigFiles = Pick<DataAdapter, 'exists' | 'read'>;

/**
 * Whether the Tasks plugin is enabled in this vault and how it writes its fields, both read fresh
 * every time they are asked, so a change made to either applies from the next sync run on.
 */
export class TasksPluginReader {
  private readonly files: ConfigFiles;
  private readonly configDir: string;
  /** The files that were unreadable last time, so one that stays broken warns only once. */
  private readonly unreadable = new Set<string>();

  constructor(files: ConfigFiles, configDir: string) {
    this.files = files;
    this.configDir = configDir;
  }

  async isEnabled(): Promise<boolean> {
    const enabledPlugins = await this.readJson(ENABLED_PLUGINS_FILE, UNREADABLE_PLUGINS_LOG);

    return Array.isArray(enabledPlugins) && enabledPlugins.includes(TASKS_PLUGIN_ID);
  }

  /** The emoji format is the Tasks plugin's own default, and what it uses before its settings are ever saved. */
  async fieldFormat(): Promise<TaskFieldFormat> {
    const settings = await this.readJson(TASKS_SETTINGS_FILE, UNREADABLE_SETTINGS_LOG);

    return isRecord(settings) && settings.taskFormat === DATAVIEW_FORMAT ? 'dataview' : 'emoji';
  }

  private async readJson(file: string, unreadableLog: string): Promise<unknown> {
    const path = normalizePath(`${this.configDir}/${file}`);

    try {
      const parsed = await this.parseIfPresent(path);
      this.unreadable.delete(path);
      return parsed;
    } catch {
      this.warnOnce(path, unreadableLog);
      return undefined;
    }
  }

  private async parseIfPresent(path: string): Promise<unknown> {
    return (await this.files.exists(path)) ? JSON.parse(await this.files.read(path)) : undefined;
  }

  private warnOnce(path: string, message: string): void {
    if (!this.unreadable.has(path)) {
      this.unreadable.add(path);
      logger.warn(message, { path });
    }
  }
}
