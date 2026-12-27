import {
  LAST,
  MONTHS,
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

const RULE = /^(?:every|ev)(!?) (.+)$/;
/** `at 9`, `at 9:30 pm`, `9:30` or `9am`; a bare number is a day of the month instead. */
const TIME_OF_DAY = / (?:(?:at |@ ?)\d{1,2}(?::\d{2})?(?: ?[ap]m)?|\d{1,2}(?::\d{2}(?: ?[ap]m)?| ?[ap]m))$/;
const WEEKLY = /^([1-9]\d{0,2}) weeks?(?: on)? (.+)$/;
const LAST_DAY = 'last day';

/**
 * Reads a rule as Todoist words it, or nothing where the Tasks plugin has no way to express it. A
 * time of day is left out: it is no part of when the task recurs, and Todoist keeps it with the date.
 */
export function parseTodoistWording(text: string): RecurrenceRule | undefined {
  const match = RULE.exec(text.trim().toLowerCase().replace(/\s+/g, ' ').replace(TIME_OF_DAY, ''));
  const pattern = match === null ? undefined : patternOf(match[2]);

  return pattern === undefined ? undefined : { ...pattern, whenDone: match?.[1] === '!' };
}

/** Only these wordings may be sent: Todoist stores any text at all as a rule when a date comes with it. */
export function toTodoistWording(rule: RecurrenceRule): string {
  return `every${rule.whenDone ? '!' : ''} ${describe(rule)}`;
}

function patternOf(text: string): RecurrencePattern | undefined {
  if (/^(?:week|work)days?$/.test(text)) {
    return { interval: 1, unit: 'weekday' };
  }

  return plainPattern(text) ?? weeklyOf(text) ?? monthlyOf(text) ?? nthWeekdayPattern(text) ?? yearlyOf(text);
}

function weeklyOf(text: string): RecurrencePattern | undefined {
  const match = WEEKLY.exec(text);
  const weekdays = readList(match?.[2] ?? text, weekdayOf);

  return weekdays === undefined ? undefined : weeklyPattern(Number(match?.[1] ?? 1), weekdays);
}

function monthlyOf(text: string): RecurrencePattern | undefined {
  const days = readList(text, (item) => (item === LAST_DAY ? LAST : dayOf(item)));

  return days === undefined ? undefined : monthDaysPattern(days);
}

/** Todoist takes `january 15th` and `15 jan` alike. */
function yearlyOf(text: string): RecurrencePattern | undefined {
  const [first, second, ...rest] = text.split(' ');

  if (second === undefined || rest.length > 0) {
    return undefined;
  }

  return yearlyDatePattern(monthOf(first), dayOf(second)) ?? yearlyDatePattern(monthOf(second), dayOf(first));
}

/** `15th` or a bare `15`; the word `last` alone names no day. */
function dayOf(text: string): number | undefined {
  const day = /^\d{1,2}$/.test(text) ? Number(text) : ordinalOf(text);

  return day === LAST ? undefined : day;
}

function describe({ interval, unit, on }: RecurrenceRule): string {
  const every = interval === 1 ? unit : `${interval} ${unit}s`;

  switch (on?.kind) {
    case undefined:
      return every;
    case 'weekdays':
      return `${interval === 1 ? '' : `${every} on `}${on.weekdays.map((weekday) => lower(WEEKDAYS[weekday])).join(', ')}`;
    case 'month-days':
      return on.days.map((day) => (day === LAST ? LAST_DAY : ordinal(day))).join(', ');
    case 'nth-weekday':
      return `${ordinal(on.nth)} ${lower(WEEKDAYS[on.weekday])}`;
    case 'date':
      return `${lower(MONTHS[on.month])} ${ordinal(on.day)}`;
  }
}

function lower(text: string): string {
  return text.toLowerCase();
}
