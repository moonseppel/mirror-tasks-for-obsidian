import { recurrenceNamedIn, recurrenceNotice } from '../recurrence-notice';

const REASON = 'Todoist does not support it';

/** The rule a description names as one Todoist does not support. */
export function recurrenceNotedIn(description: string): string | undefined {
  return description
    .split('\n')
    .map(recurrenceNamedIn)
    .find((recurrence) => recurrence !== undefined);
}

/** The description naming the given rule, or none, with everything else exactly as it was. */
export function withRecurrenceNoted(description: string, recurrence: string | undefined): string {
  const others = withoutRecurrenceNotice(description);

  if (recurrence === undefined) {
    return others;
  }

  const notice = recurrenceNotice(REASON, recurrence);

  return others.length === 0 ? notice : `${others}\n${notice}`;
}

export function withoutRecurrenceNotice(description: string): string {
  return description
    .split('\n')
    .filter((line) => recurrenceNamedIn(line) === undefined)
    .join('\n');
}
