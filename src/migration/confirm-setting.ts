import { Setting } from 'obsidian';
import type { Migration } from './migration';
import * as text from './migration-text';

/** Shown above the usual settings for as long as the migration still waits to be confirmed. */
export function displayMigrationConfirmation(containerEl: HTMLElement, migration: Migration, redraw: () => void): void {
  if (migration.isConfirmed) {
    return;
  }

  new Setting(containerEl).setName(text.HEADING).setHeading();
  new Setting(containerEl).setDesc(text.EXPLANATION);
  new Setting(containerEl).addButton((button) =>
    button
      .setButtonText(text.CONFIRM_LABEL)
      .setCta()
      .onClick(() => {
        void migration.confirm();
        redraw();
      }),
  );
}
