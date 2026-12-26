import { Setting } from 'obsidian';

/** One settings row, shaped as Obsidian 1.13 and later expects it from `getSettingDefinitions()`. */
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

/** Draws the rows the way Obsidian itself does from 1.13 on, for the versions before it. */
export function drawSettingRows(containerEl: HTMLElement, groups: readonly SettingRowGroup[]): void {
  for (const { heading, items } of groups) {
    if (heading !== undefined) {
      new Setting(containerEl).setName(heading).setHeading();
    }

    for (const { name, desc, render } of items) {
      render(new Setting(containerEl).setName(name).setDesc(desc ?? ''));
    }
  }
}
