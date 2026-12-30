/** @jest-environment jsdom */
import type { MarkdownPostProcessorContext } from 'obsidian';
import { wrapTextBelowTasks } from '../../views/text-below-tasks';
import { makePlugin } from '../support/plugin-harness';

const WRAPPER = 'ul.mirror-tasks-text-below';
const CHECKBOX = '<input class="task-list-item-checkbox" type="checkbox">';

function render(html: string): HTMLElement {
  return new DOMParser().parseFromString(html, 'text/html').body;
}

function taskWith(content: string): string {
  return `<li class="task-list-item" data-task="">${content}</li>`;
}

function wrapped(html: string): HTMLElement {
  const root = render(`<ul>\n${html}\n</ul>`);
  wrapTextBelowTasks(root);

  return root;
}

/** Does to each task what the Tasks plugin 8.4.0 does, its skipping of the element after a moved one included. */
function rebuildLikeTasksPlugin(root: HTMLElement): void {
  for (const item of Array.from(root.querySelectorAll('.task-list-item'))) {
    const rebuilt = document.createElement('li');
    rebuilt.className = 'task-list-item';
    rebuilt.append('(task) ');

    for (let index = 0; index < item.childNodes.length; index += 1) {
      const child = item.childNodes[index];
      const name = child.nodeName.toLowerCase();

      if (name === 'div') {
        rebuilt.prepend(child);
      } else if (name === 'ul' || name === 'ol') {
        rebuilt.append(child);
      }
    }

    item.replaceWith(rebuilt);
  }
}

function textAfterRebuilding(html: string): string {
  const root = wrapped(html);
  rebuildLikeTasksPlugin(root);

  return (root.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function wrapperTexts(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll(WRAPPER)).map((wrapper) => (wrapper.textContent ?? '').trim());
}

describe('wrapTextBelowTasks', () => {
  it.each([
    ['plain text', `${CHECKBOX}Milk<br>\nOat`, '(task) Oat'],
    ['plain text with "Strict line breaks"', `${CHECKBOX}Milk\nOat`, '(task) Oat'],
    ['several lines', `${CHECKBOX}Milk<br>\nOat<br>\nCold`, '(task) Oat Cold'],
    ['several lines with "Strict line breaks"', `${CHECKBOX}Milk\nOat\nCold`, '(task) Oat Cold'],
    ['paragraphs', `\n<p>${CHECKBOX}Milk</p>\n<p>Oat</p>\n<p>Cold</p>\n`, '(task) Oat Cold'],
    ['a line and a paragraph', `\n<p>${CHECKBOX}Milk<br>\nOat</p>\n<p>Cold</p>\n`, '(task) Oat Cold'],
    [
      'a line and a paragraph with "Strict line breaks"',
      `\n<p>${CHECKBOX}Milk\nOat</p>\n<p>Cold</p>\n`,
      '(task) Oat Cold',
    ],
    ['a code block', `${CHECKBOX}Milk\n<pre><code>a\nb</code></pre>\n`, '(task) a b'],
    ['a quote', `${CHECKBOX}Milk\n<blockquote>\n<p>Oat</p>\n</blockquote>\n`, '(task) Oat'],
    ['a callout', `${CHECKBOX}Milk\n<div class="callout"><div>Tip</div></div>\n`, '(task) Tip'],
    ['a block with no line break before it', `${CHECKBOX}Milk<pre>a</pre>`, '(task) a'],
  ])('keeps %s below the task', (_kind, content, expected) => {
    expect(textAfterRebuilding(taskWith(content))).toBe(expected);
  });

  it('keeps text before and after a list in the order of the note', () => {
    const content = `\n<p>${CHECKBOX}Milk</p>\n<p>One</p>\n<ul>\n<li>Two</li>\n</ul>\n<p>Three</p>\n<ol>\n<li>Four</li>\n</ol>\n`;

    expect(textAfterRebuilding(taskWith(content))).toBe('(task) One Two Three Four');
  });

  it('keeps the text of a nested task below that task', () => {
    const nested = `<ul>\n${taskWith(`${CHECKBOX}Child<br>\nInner`)}\n</ul>`;

    expect(textAfterRebuilding(taskWith(`${CHECKBOX}Parent<br>\nOuter\n${nested}`))).toBe('(task) Outer (task) Inner');
  });

  it('keeps formatting that spans the end of the first line', () => {
    const root = wrapped(taskWith(`${CHECKBOX}Milk <strong>very<br>\nimportant</strong> oat`));

    expect(wrapperTexts(root)).toEqual(['important oat']);
    expect(root.querySelector(`${WRAPPER} strong`)?.textContent?.trim()).toBe('important');
    expect(root.querySelector('.task-list-item > strong')?.textContent).toBe('very');
  });

  it('keeps an element that has no text of its own, such as an image', () => {
    const root = wrapped(taskWith(`${CHECKBOX}Milk<br>\n<img alt="Oat">`));

    expect(root.querySelector(`${WRAPPER} img`)).not.toBeNull();
  });

  it('leaves the line of the task, its checkbox and the fold arrow outside', () => {
    const arrow = '<span class="list-collapse-indicator"></span>';
    const root = wrapped(taskWith(`${arrow}${CHECKBOX}Milk<br>\nOat\n<ul>\n<li>Two</li>\n</ul>\n`));
    const item = root.querySelector('.task-list-item');

    expect(wrapperTexts(root)).toEqual(['Oat']);
    expect(item?.querySelector(':scope > .list-collapse-indicator')).not.toBeNull();
    expect(item?.querySelector(':scope > .task-list-item-checkbox')).not.toBeNull();
  });

  it('is not announced as a list', () => {
    const wrapper = wrapped(taskWith(`${CHECKBOX}Milk<br>\nOat`)).querySelector(WRAPPER);

    expect(wrapper?.getAttribute('role')).toBe('presentation');
    expect(wrapper?.firstElementChild?.getAttribute('role')).toBe('presentation');
  });

  it.each([
    ['a task with nothing below it', taskWith(`${CHECKBOX}Milk`)],
    ['a task with only lists below it', taskWith(`${CHECKBOX}Milk\n<ul>\n<li>Oat</li>\n</ul>\n`)],
    ['a task that is a paragraph with a list below it', taskWith(`\n<p>${CHECKBOX}Milk</p>\n<ul>\n<li>Oat</li>\n</ul>\n`)],
    ['a bullet point', '<li>Milk<br>\nOat</li>'],
  ])('leaves %s as it is', (_kind, html) => {
    expect(wrapped(html).isEqualNode(render(`<ul>\n${html}\n</ul>`))).toBe(true);
  });
});

describe('MirrorTasksPlugin text below tasks', () => {
  async function renderInPlugin(runningPlugins: Record<string, unknown>): Promise<HTMLElement> {
    const { plugin } = makePlugin();
    Object.assign(plugin.app, { plugins: { plugins: runningPlugins } });
    const register = jest.spyOn(plugin, 'registerMarkdownPostProcessor');
    await plugin.onload();

    const root = render(`<ul>${taskWith(`${CHECKBOX}Milk<br>\nOat`)}</ul>`);
    const beforeTasksPlugin = register.mock.calls.filter(([, sortOrder]) => (sortOrder ?? 0) < 0);
    beforeTasksPlugin.forEach(([process]) => void process(root, {} as MarkdownPostProcessorContext));

    return root;
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('wraps the text before the Tasks plugin gets to it', async () => {
    expect(wrapperTexts(await renderInPlugin({ 'obsidian-tasks-plugin': {} }))).toEqual(['Oat']);
  });

  it('changes nothing while the Tasks plugin is not running', async () => {
    expect(wrapperTexts(await renderInPlugin({}))).toEqual([]);
  });
});
