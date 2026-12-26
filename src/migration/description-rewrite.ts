import { ID_LABEL, FOOTER_MARKER, lastFooterLine } from '../services/sync/task-format/task-footer';
import { withCurrentNotice } from '../services/todoist/child-notice';
import { withCurrentOrphanNotice } from '../services/sync/orphans/orphan-notice';
import { LEGACY_FOOTER_MARKER, LEGACY_ID_LABEL } from './legacy-texts';

/**
 * A description with TaskBridge's footer and notices replaced by Mirror Tasks', or undefined where it
 * carries none. Taken raw rather than sanitized, since what is not replaced goes back unchanged.
 */
export function rewrittenDescription(raw: unknown): string | undefined {
  if (typeof raw !== 'string') {
    return undefined;
  }

  const lines = raw.split('\n');
  const footerIndex = lastFooterLine(lines);
  const rewritten = lines
    .map((line, index) => (index === footerIndex ? withCurrentFooter(line) : withCurrentNotice(withCurrentOrphanNotice(line))))
    .join('\n');

  return rewritten === raw ? undefined : rewritten;
}

function withCurrentFooter(line: string): string {
  return line.replace(LEGACY_FOOTER_MARKER, FOOTER_MARKER).replace(LEGACY_ID_LABEL, ID_LABEL);
}
