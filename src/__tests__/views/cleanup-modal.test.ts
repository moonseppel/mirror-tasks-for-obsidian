import { App, ButtonComponent, Setting } from 'obsidian';
import type { MockElement } from '../../__mocks__/obsidian';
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
  readonly listItemsInScroller: string[];
  readonly buttonsInScroller: boolean;
  readonly click: (label: string) => void;
}

function opened(pending: PendingRemoval[]): OpenedModal {
  const setButtonText = jest.spyOn(ButtonComponent.prototype, 'setButtonText');
  const onClick = jest.spyOn(ButtonComponent.prototype, 'onClick');
  const addButton = jest.spyOn(Setting.prototype, 'addButton');
  const choices: CleanupChoice[] = [];
  const modal = new CleanupModal({} as App, {
    providerName: 'Todoist',
    pending,
    onChoice: (choice) => choices.push(choice),
  });
  modal.open();

  const labels = setButtonText.mock.calls.map(([label]) => label);
  const { created } = modal.contentEl as unknown as MockElement;
  const buttonRows = addButton.mock.contexts.map((row) => (row as unknown as { containerEl: MockElement }).containerEl);

  return {
    modal,
    choices,
    labels,
    texts: created.map(({ text }) => text),
    listItemsInScroller: created
      .filter(({ tag, element }) => tag === 'li' && isInScroller(element))
      .map(({ text }) => text),
    buttonsInScroller: buttonRows.some(isInScroller),
    click: (label) => void onClick.mock.calls[labels.indexOf(label)][0]({} as MouseEvent),
  };
}

function isInScroller(element: MockElement): boolean {
  return element.hasClass('mirror-tasks-cleanup-list') || (element.parent !== undefined && isInScroller(element.parent));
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

  it('lists every title of a long group', () => {
    const { texts } = opened(tasks(30, false));

    expect(texts.filter((text) => text.startsWith('Task'))).toEqual(tasks(30, false).map(({ title }) => title));
  });

  it('adds no line counting tasks it left out', () => {
    expect(opened(tasks(30, false)).texts.filter((text) => /\d+ more/.test(text))).toEqual([]);
  });

  it('puts the tasks of both groups into one scrolling list', () => {
    expect(opened([...tasks(15, true), ...tasks(15, false)]).listItemsInScroller).toHaveLength(30);
  });

  it('keeps the buttons outside the scrolling list', () => {
    expect(opened([...tasks(15, true), ...tasks(15, false)]).buttonsInScroller).toBe(false);
  });
});
