const WRAPPER_CLASS = 'mirror-tasks-text-below';
const LIST_TAGS = new Set(['UL', 'OL']);
const BLOCK_TAGS = new Set([
  ...LIST_TAGS,
  ...['P', 'PRE', 'BLOCKQUOTE', 'DIV', 'TABLE', 'HR', 'DETAILS', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'],
]);

/**
 * In reading view, the Tasks plugin replaces each task by one built from the task's line alone, and
 * takes over only lists from below it. Anything else would be gone, so it is put into a list here.
 * Only the rendered copy changes, never the note.
 */
export function wrapTextBelowTasks(root: HTMLElement): void {
  for (const task of Array.from(root.querySelectorAll('li.task-list-item'))) {
    const ownLine = separateOwnLine(task);

    if (ownLine !== undefined) {
      wrapEverythingButLists(ownLine);
    }
  }
}

/** Splits the task's content after its own line, and answers the last child of the task that belongs to that line. */
function separateOwnLine(task: Element): Node | undefined {
  // Everything before the checkbox, such as the fold arrow, is Obsidian's own.
  let child: Node | null = task.querySelector('.task-list-item-checkbox');

  while (child !== null && child.parentNode !== task) {
    child = child.parentNode;
  }

  while (child !== null) {
    const lineEnd = findLineEnd(child);

    if (lineEnd !== undefined) {
      moveRestBehind(child, lineEnd);
      return child;
    }

    const next: Node | null = child.nextSibling;

    if (next === null || child.nodeName === 'P' || BLOCK_TAGS.has(next.nodeName)) {
      return child;
    }

    child = next;
  }

  return undefined;
}

/** The last node of the first line, in a text node of its own where that line ends inside a text. */
function findLineEnd(node: Node): Node | undefined {
  if (node.nodeName === 'BR') {
    return node;
  }

  if (isText(node)) {
    const lineBreak = node.data.indexOf('\n');

    if (lineBreak === -1) {
      return undefined;
    }

    if (lineBreak + 1 < node.length) {
      node.splitText(lineBreak + 1);
    }

    return node;
  }

  for (const child of Array.from(node.childNodes)) {
    const lineEnd = findLineEnd(child);

    if (lineEnd !== undefined) {
      return lineEnd;
    }
  }

  return undefined;
}

/** Moves what follows the line end inside a child of the task out of it, with its formatting. */
function moveRestBehind(child: Node, lineEnd: Node): void {
  let last = lineEnd;

  while (last !== child && last.nextSibling === null && last.parentNode !== null) {
    last = last.parentNode;
  }

  if (last === child) {
    return;
  }

  const rest = child.ownerDocument?.createRange();
  rest?.setStartAfter(last);

  if (child.nodeName === 'P') {
    // The paragraph itself is not repeated: its lines go on without the space between two paragraphs.
    rest?.setEnd(child, child.childNodes.length);
  } else {
    rest?.setEndAfter(child);
  }

  if (rest !== undefined) {
    child.parentNode?.insertBefore(rest.extractContents(), child.nextSibling);
  }
}

function wrapEverythingButLists(ownLine: Node): void {
  let run: Node[] = [];
  let next = ownLine.nextSibling;

  while (next !== null) {
    const node = next;
    next = node.nextSibling;

    if (LIST_TAGS.has(node.nodeName)) {
      wrap(run);
      run = [];
    } else {
      run.push(node);
    }
  }

  wrap(run);
}

function wrap(nodes: readonly Node[]): void {
  const [first] = nodes;
  const page = first?.ownerDocument;

  if (!page || !nodes.some(isVisible)) {
    return;
  }

  const wrapper = page.createElement('ul');
  const content = page.createElement('li');
  wrapper.className = WRAPPER_CLASS;
  // Not a list to anyone but the Tasks plugin, so screen readers do not announce one.
  wrapper.setAttribute('role', 'presentation');
  content.setAttribute('role', 'presentation');

  first.parentNode?.insertBefore(wrapper, first);
  content.append(...nodes);
  wrapper.append(content);
  // The Tasks plugin skips the node after each one it moves, so that must never be an element.
  wrapper.before('\n');
  wrapper.after('\n');
}

function isVisible(node: Node): boolean {
  return isText(node) ? node.data.trim().length > 0 : node.nodeName !== 'BR';
}

function isText(node: Node): node is Text {
  return node.nodeType === node.TEXT_NODE;
}
