import { App, ButtonComponent, Modal } from 'obsidian';
import * as text from './migration-text';

const BUTTONS_CLASS = 'mirror-tasks-migration-buttons';

/** Only its two buttons close it for good; closed any other way, it opens again. */
export class ConfirmMigrationModal extends Modal {
  private readonly onConfirm: () => void;
  private isDismissed = false;

  constructor(app: App, onConfirm: () => void) {
    super(app);
    this.onConfirm = onConfirm;
  }

  onOpen(): void {
    this.contentEl.empty();
    this.contentEl.createEl('p', { text: text.EXPLANATION });

    const buttons = this.contentEl.createDiv({ cls: BUTTONS_CLASS });
    new ButtonComponent(buttons).setButtonText(text.CONFIRM_LABEL).setCta().onClick(() => {
      this.dismiss();
      this.onConfirm();
    });
    new ButtonComponent(buttons).setButtonText(text.NOT_NOW_LABEL).onClick(() => this.dismiss());
  }

  /** Reopened a tick later, since Obsidian is still finishing the close when it calls this. */
  onClose(): void {
    window.setTimeout(() => {
      if (!this.isDismissed) {
        this.open();
      }
    }, 0);
  }

  dismiss(): void {
    this.isDismissed = true;
    this.close();
  }
}
