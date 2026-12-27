import {
  MONTHS,
  RecurrenceDay,
  RecurrencePattern,
  RecurrenceRule,
  WEEKDAYS,
  monthDaysPattern,
  monthOf,
  nthWeekdayPattern,
  ordinal,
  ordinalOf,
  plainPattern,
  readList,
  weekdayOf,
  weeklyPattern,
  yearlyDatePattern,
} from './recurrence-rule';

const RULE = /^every (.+?)( when done)?$/;
const WEEKLY = /^(?:([1-9]\d{0,2}) )?weeks? on (.+)$/;
const MONTHLY = /^months? on (?:the )?(.+)$/;
/** What the Tasks plugin calls Monday to Friday where the rule skips weeks. */
const WORKING_WEEK = 'weekdays';
const YEARLY = /^([a-z]+)(?: on)?(?: the)? (\S+)$/;

/** Reads a rule as the Tasks plugin would, or nothing where Todoist has no way to express it. */
export function parseTasksWording(text: string): RecurrenceRule | undefined {
  const match = RULE.exec(text.trim().toLowerCase().replace(/\s+/g, ' '));
  const pattern = match === null ? undefined : patternOf(match[1]);

  return pattern === undefined ? undefined : { ...pattern, whenDone: match?.[2] !== undefined };
}

/** The wording the Tasks plugin itself gives a rule whenever it rewrites a line. */
export function toTasksWording(rule: RecurrenceRule): string {
  return `every ${describe(rule)}${rule.whenDone ? ' when done' : ''}`;
}

function patternOf(text: string): RecurrencePattern | undefined {
  if (/^weekdays?$/.test(text)) {
    return { interval: 1, unit: 'weekday' };
  }

  return plainPattern(text) ?? weeklyOf(text) ?? monthlyOf(text) ?? yearlyOf(text);
}

function weeklyOf(text: string): RecurrencePattern | undefined {
  const match = WEEKLY.exec(text);
  const weekdays = match?.[2] === WORKING_WEEK ? [0, 1, 2, 3, 4] : readList(match?.[2] ?? text, weekdayOf);

  return weekdays === undefined ? undefined : weeklyPattern(Number(match?.[1] ?? 1), weekdays);
}

function monthlyOf(text: string): RecurrencePattern | undefined {
  const day = MONTHLY.exec(text)?.[1];

  if (day === undefined) {
    return undefined;
  }

  const days = readList(day, (item) => ordinalOf(item.replace(/^the /, '')));

  return days === undefined ? nthWeekdayPattern(day) : monthDaysPattern(days);
}

function yearlyOf(text: string): RecurrencePattern | undefined {
  const match = YEARLY.exec(text);

  return match === null ? undefined : yearlyDatePattern(monthOf(match[1]), ordinalOf(match[2]));
}

function describe({ interval, unit, on }: RecurrenceRule): string {
  if (on?.kind === 'date') {
    return `${MONTHS[on.month]} on the ${ordinal(on.day)}`;
  }

  const every = interval === 1 ? unit : `${interval} ${unit}s`;

  return on === undefined ? every : `${every} on ${describeDay(on)}`;
}

function describeDay(on: Exclude<RecurrenceDay, { kind: 'date' }>): string {
  switch (on.kind) {
    case 'weekdays':
      return on.weekdays.map((weekday) => WEEKDAYS[weekday]).join(', ');
    case 'month-days':
      return `the ${enumerate(on.days.map(ordinal))}`;
    case 'nth-weekday':
      return `the ${ordinal(on.nth)} ${WEEKDAYS[on.weekday]}`;
  }
}

function enumerate(items: readonly string[]): string {
  return items.length === 1 ? items[0] : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
