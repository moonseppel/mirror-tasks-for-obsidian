import { App, Modal, Setting } from 'obsidian';
import { PendingRemoval } from '../services/sync/orphans/orphan-housekeeping';
import { countOfTasks } from '../services/sync/sync-run/task-cleanup';
import { sanitizeForDisplay } from '../utils/external-text';

const TASK_LIST_CLASS = 'mirror-tasks-cleanup-list';

/** Asks whether to delete the tasks up for deletion; closing the dialog any other way deletes none. */
export function confirmDeletion(
  app: App,
  providerName: string,
  pending: readonly PendingRemoval[],
): Promise<boolean> {
  return new Promise((resolve) => new CleanupModal(app, { providerName, pending, onAnswer: resolve }).open());
}

export interface CleanupQuestion {
  readonly providerName: string;
  readonly pending: readonly PendingRemoval[];
  readonly onAnswer: (isConfirmed: boolean) => void;
}

export class CleanupModal extends Modal {
  private readonly question: CleanupQuestion;
  private isConfirmed = false;

  constructor(app: App, question: CleanupQuestion) {
    super(app);
    this.question = question;
  }

  onOpen(): void {
    const { pending, providerName } = this.question;

    this.setTitle('Delete orphaned tasks');
    this.contentEl.createEl('p', {
      text:
        'These tasks came from your notes, but were deleted there or are no longer synced. ' +
        `All of them will be deleted permanently from ${providerName}.`,
    });

    // Scrolls on its own, so the buttons below stay in view however many tasks there are.
    const listEl = this.contentEl.createDiv({ cls: TASK_LIST_CLASS });
    listTasks(listEl, pending);
    this.addButtons(pending.length);
  }

  onClose(): void {
    this.contentEl.empty();
    this.question.onAnswer(this.isConfirmed);
  }

  private addButtons(taskCount: number): void {
    new Setting(this.contentEl)
      .addButton((button) => {
        button.setButtonText(`Delete ${countOfTasks(taskCount)}`).onClick(() => {
          this.isConfirmed = true;
          this.close();
        });

        // The class rather than `setDestructive()`, which only Obsidian 1.13 and later has.
        button.buttonEl.addClass('mod-warning');
      })
      .addButton((button) => button.setButtonText('Cancel').onClick(() => this.close()));
  }
}

function listTasks(parentEl: HTMLElement, tasks: readonly PendingRemoval[]): void {
  const list = parentEl.createEl('ul');

  for (const { title } of tasks) {
    list.createEl('li', { text: sanitizeForDisplay(title) });
  }
}
