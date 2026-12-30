import { BLOCK_ID_PREFIX } from '../services/sync/task-format/block-id';

/**
 * Only this plugin's own anchors are hidden; block ids the user wrote stay visible. An anchor ends a
 * line rather than the text: with "Strict line breaks" on, one text node holds several lines.
 */
const TRAILING_ANCHOR = new RegExp(`[ \\t]*\\^${BLOCK_ID_PREFIX}[a-z0-9-]+[ \\t]*$`, 'gm');
const TEXT_NODE = 3;

export function stripTrailingAnchor(text: string): string {
  return text.replace(TRAILING_ANCHOR, '');
}

/**
 * Obsidian hides a block id in reading view itself, except where an indented line of plain text
 * directly follows the task: there it does not recognize the id and displays it as text. It offers
 * no class to style that text with, so the rendered text is edited instead.
 * Only the rendered copy changes; the note on disk keeps its anchor.
 */
export function hideRenderedAnchors(root: Node): void {
  forEachTextNode(root, (node) => {
    const stripped = stripTrailingAnchor(node.textContent ?? '');

    if (stripped !== node.textContent) {
      node.textContent = stripped;
    }
  });
}

function forEachTextNode(node: Node, visit: (textNode: Node) => void): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === TEXT_NODE) {
      visit(child);
    } else {
      forEachTextNode(child, visit);
    }
  }
}
