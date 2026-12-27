import { recurrenceNoticeFor } from '../recurrence-notice';

const NOTICE = recurrenceNoticeFor('Todoist');

/** The rule a description names as one Todoist does not support. */
export function recurrenceNotedIn(description: string): string | undefined {
  return description
    .split('\n')
    .map(NOTICE.recurrenceIn)
    .find((recurrence) => recurrence !== undefined);
}

/** The description naming the given rule, or none, with everything else exactly as it was. */
export function withRecurrenceNoted(description: string, recurrence: string | undefined): string {
  const others = withoutRecurrenceNotice(description);

  if (recurrence === undefined) {
    return others;
  }

  return others.length === 0 ? NOTICE.lineFor(recurrence) : `${others}\n${NOTICE.lineFor(recurrence)}`;
}

export function withoutRecurrenceNotice(description: string): string {
  return description
    .split('\n')
    .filter((line) => NOTICE.recurrenceIn(line) === undefined)
    .join('\n');
}
