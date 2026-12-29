import { App, ButtonComponent, Setting } from 'obsidian';
import type { MockElement } from '../../__mocks__/obsidian';
import { PendingRemoval } from '../../services/sync/orphans/orphan-housekeeping';
import { CleanupModal } from '../../views/cleanup-modal';

function tasks(count: number): PendingRemoval[] {
  return Array.from({ length: count }, (_, index) => ({ taskId: `${index}`, title: `Task ${index + 1}` }));
}

interface OpenedModal {
  readonly modal: CleanupModal;
  readonly answers: boolean[];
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
  const answers: boolean[] = [];
  const modal = new CleanupModal({} as App, {
    providerName: 'Todoist',
    pending,
    onAnswer: (isConfirmed) => answers.push(isConfirmed),
  });
  modal.open();

  const labels = setButtonText.mock.calls.map(([label]) => label);
  const { created } = modal.contentEl as unknown as MockElement;
  const buttonRows = addButton.mock.contexts.map((row) => (row as unknown as { containerEl: MockElement }).containerEl);

  return {
    modal,
    answers,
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

  it('offers one deletion for all tasks, and to cancel', () => {
    expect(opened(tasks(5)).labels).toEqual(['Delete 5 tasks', 'Cancel']);
  });

  it('counts a single task as one', () => {
    expect(opened(tasks(1)).labels).toEqual(['Delete 1 task', 'Cancel']);
  });

  it('says that all of the tasks are deleted permanently, without the word "marked"', () => {
    const { texts } = opened(tasks(2));

    expect(texts).toContainEqual(expect.stringContaining('All of them will be deleted permanently from Todoist.'));
    expect(texts.filter((text) => /marked/i.test(text))).toEqual([]);
  });

  it.each([
    ['Delete 2 tasks', true],
    ['Cancel', false],
  ])('answers the button "%s" with %p', (label, isConfirmed) => {
    const { click, answers } = opened(tasks(2));

    click(label);

    expect(answers).toEqual([isConfirmed]);
  });

  it('deletes nothing when closed without an answer', () => {
    const { modal, answers } = opened(tasks(1));

    modal.close();

    expect(answers).toEqual([false]);
  });

  it('lists every title in the scrolling list', () => {
    expect(opened(tasks(30)).listItemsInScroller).toEqual(tasks(30).map(({ title }) => title));
  });

  it('adds no line counting tasks it left out', () => {
    expect(opened(tasks(30)).texts.filter((text) => /\d+ more/.test(text))).toEqual([]);
  });

  it('keeps the buttons outside the scrolling list', () => {
    expect(opened(tasks(30)).buttonsInScroller).toBe(false);
  });
});
