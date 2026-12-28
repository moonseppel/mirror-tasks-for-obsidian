import { App, Modal, Setting } from 'obsidian';
import { PendingRemoval } from '../services/sync/orphans/orphan-housekeeping';
import { CleanupChoice } from '../services/sync/sync-run/task-cleanup';
import { sanitizeForDisplay } from '../utils/external-text';

const TASK_LIST_CLASS = 'mirror-tasks-cleanup-list';

/** Asks which of the tasks up for deletion to delete; closing the dialog any other way deletes none. */
export function askWhatToDelete(
  app: App,
  providerName: string,
  pending: readonly PendingRemoval[],
): Promise<CleanupChoice> {
  return new Promise((resolve) => new CleanupModal(app, { providerName, pending, onChoice: resolve }).open());
}

export interface CleanupQuestion {
  readonly providerName: string;
  readonly pending: readonly PendingRemoval[];
  readonly onChoice: (choice: CleanupChoice) => void;
}

export class CleanupModal extends Modal {
  private readonly question: CleanupQuestion;
  private choice: CleanupChoice = 'cancel';

  constructor(app: App, question: CleanupQuestion) {
    super(app);
    this.question = question;
  }

  onOpen(): void {
    const { pending, providerName } = this.question;
    const marked = pending.filter((task) => task.isMarked);
    const unmarked = pending.filter((task) => !task.isMarked);

    this.setTitle('Delete orphaned tasks');
    this.contentEl.createEl('p', {
      text: `These tasks have no synced line in your notes any more. ${providerName} deletes tasks permanently.`,
    });

    // Scrolls on its own, so the buttons below stay in view however many tasks there are.
    const listEl = this.contentEl.createDiv({ cls: TASK_LIST_CLASS });
    listTasks(listEl, 'Marked for deletion', marked);
    listTasks(listEl, 'Not marked yet', unmarked);
    this.addButtons(marked.length, unmarked.length);
  }

  onClose(): void {
    this.contentEl.empty();
    this.question.onChoice(this.choice);
  }

  /** A choice that would delete nothing, or the same as the other one, is not offered. */
  private addButtons(markedCount: number, unmarkedCount: number): void {
    const buttons = new Setting(this.contentEl);

    if (markedCount > 0) {
      this.addButton(buttons, `Delete marked only (${markedCount})`, 'marked');
    }

    if (unmarkedCount > 0) {
      this.addButton(buttons, `Delete all (${markedCount + unmarkedCount})`, 'all');
    }

    this.addButton(buttons, 'Cancel', 'cancel');
  }

  private addButton(buttons: Setting, label: string, choice: CleanupChoice): void {
    buttons.addButton((button) => {
      button.setButtonText(label).onClick(() => {
        this.choice = choice;
        this.close();
      });

      // The class rather than `setDestructive()`, which only Obsidian 1.13 and later has.
      button.buttonEl.toggleClass('mod-warning', choice !== 'cancel');
    });
  }
}

function listTasks(parentEl: HTMLElement, heading: string, tasks: readonly PendingRemoval[]): void {
  if (tasks.length === 0) {
    return;
  }

  parentEl.createEl('h4', { text: `${heading} (${tasks.length})` });
  const list = parentEl.createEl('ul');

  for (const { title } of tasks) {
    list.createEl('li', { text: sanitizeForDisplay(title) });
  }
}
