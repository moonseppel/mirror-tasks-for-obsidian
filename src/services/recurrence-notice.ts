/**
 * The sentence naming a recurrence rule in the description on the side that cannot express it. Found
 * by its wording, wherever in the description it stands, and never read back as the user's own text.
 */
export interface RecurrenceNotice {
  readonly lineFor: (recurrence: string) => string;
  /** The rule a line names, or nothing where the line is no such sentence. */
  readonly recurrenceIn: (line: string) => string | undefined;
}

export function recurrenceNoticeFor(unsupportedBy: string): RecurrenceNotice {
  const prefix = `Mirror Tasks could not add the recurrence of this task, because ${unsupportedBy} does not support it: `;

  return {
    lineFor: (recurrence) => `${prefix}${recurrence}`,
    recurrenceIn: (line) => (line.trim().startsWith(prefix) ? line.trim().slice(prefix.length) : undefined),
  };
}
