const NOTICE_START = 'Mirror Tasks could not add the recurrence of this task, because ';
/** The reason may be any, so a sentence an earlier version gave another reason in is still recognized. */
const NOTICE = new RegExp(`^${NOTICE_START}[^:]*: (.*)$`);

/**
 * The sentence naming a recurrence rule in the description on the side that does not have it. Found
 * by its wording, wherever in the description it stands, and never read back as the user's own text.
 */
export function recurrenceNotice(reason: string, recurrence: string): string {
  return `${NOTICE_START}${reason}: ${recurrence}`;
}

/** The rule a line names, or nothing where the line is no such sentence. */
export function recurrenceNamedIn(line: string): string | undefined {
  return NOTICE.exec(line.trim())?.[1];
}
