import type { Setting } from 'obsidian';

/** One settings row, shaped as Obsidian expects it from `getSettingDefinitions()`. */
export interface SettingRow {
  readonly name: string;
  readonly desc?: string | DocumentFragment;
  /** Adds the controls to a row that already carries its name and description. */
  readonly render: (setting: Setting) => void;
}

export interface SettingRowGroup {
  readonly type: 'group';
  readonly heading?: string;
  readonly items: SettingRow[];
}
