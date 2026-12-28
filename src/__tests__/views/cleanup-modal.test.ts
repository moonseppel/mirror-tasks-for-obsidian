import { App, ButtonComponent } from 'obsidian';
import { PendingRemoval } from '../../services/sync/orphans/orphan-housekeeping';
import { CleanupChoice } from '../../services/sync/sync-run/task-cleanup';
import { CleanupModal } from '../../views/cleanup-modal';

function tasks(count: number, isMarked: boolean): PendingRemoval[] {
  return Array.from({ length: count }, (_, index) => ({
    taskId: `${isMarked}-${index}`,
    title: `Task ${index + 1}`,
    isMarked,
  }));
}

interface OpenedModal {
  readonly modal: CleanupModal;
  readonly choices: CleanupChoice[];
  readonly labels: string[];
  readonly texts: string[];
  readonly click: (label: string) => void;
}

function opened(pending: PendingRemoval[]): OpenedModal {
  const setButtonText = jest.spyOn(ButtonComponent.prototype, 'setButtonText');
  const onClick = jest.spyOn(ButtonComponent.prototype, 'onClick');
  const choices: CleanupChoice[] = [];
  const modal = new CleanupModal({} as App, {
    providerName: 'Todoist',
    pending,
    onChoice: (choice) => choices.push(choice),
  });
  modal.open();

  const labels = setButtonText.mock.calls.map(([label]) => label);
  const { created } = modal.contentEl as unknown as { created: Array<{ text: string }> };

  return {
    modal,
    choices,
    labels,
    texts: created.map(({ text }) => text),
    click: (label) => void onClick.mock.calls[labels.indexOf(label)][0]({} as MouseEvent),
  };
}

describe('CleanupModal', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('offers to delete only the marked tasks or all of them', () => {
    const { labels } = opened([...tasks(2, true), ...tasks(3, false)]);

    expect(labels).toEqual(['Delete marked only (2)', 'Delete all (5)', 'Cancel']);
  });

  it('offers one deletion while every task is marked', () => {
    expect(opened(tasks(2, true)).labels).toEqual(['Delete marked only (2)', 'Cancel']);
  });

  it('offers no choice for marked tasks while there are none', () => {
    expect(opened(tasks(2, false)).labels).toEqual(['Delete all (2)', 'Cancel']);
  });

  it.each([
    ['Delete marked only (1)', 'marked'],
    ['Delete all (2)', 'all'],
    ['Cancel', 'cancel'],
  ])('answers the button "%s" with "%s"', (label, choice) => {
    const { click, choices } = opened([...tasks(1, true), ...tasks(1, false)]);

    click(label);

    expect(choices).toEqual([choice]);
  });

  it('cancels when closed without choosing', () => {
    const { modal, choices } = opened(tasks(1, true));

    modal.close();

    expect(choices).toEqual(['cancel']);
  });

  it('lists every title of a short group', () => {
    expect(opened(tasks(10, true)).texts.filter((text) => text.startsWith('Task'))).toHaveLength(10);
  });

  it('lists ten titles of a longer group and counts the rest', () => {
    const { texts } = opened(tasks(13, false));

    expect(texts.filter((text) => text.startsWith('Task'))).toHaveLength(10);
    expect(texts).toContain('and 3 more');
  });
});
