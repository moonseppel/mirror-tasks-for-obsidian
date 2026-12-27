/**
 * A recurrence rule both sides can express, whatever each of them calls it. Only what Todoist
 * accepts and the Tasks plugin understands has a shape here, so a rule that cannot be put into one
 * is exactly a rule the other side does not support.
 */
export interface RecurrenceRule {
  readonly interval: number;
  readonly unit: 'day' | 'weekday' | 'week' | 'month' | 'year';
  readonly on?: RecurrenceDay;
  /** Counted from the day the task is completed rather than from the day it was due. */
  readonly whenDone: boolean;
}

export type RecurrenceDay =
  /** Days of the week, Monday being 0, in the order of the week. */
  | { readonly kind: 'weekdays'; readonly weekdays: readonly number[] }
  /** Days of the month in ascending order, `LAST` for its last one. */
  | { readonly kind: 'month-days'; readonly days: readonly number[] }
  | { readonly kind: 'nth-weekday'; readonly nth: number; readonly weekday: number }
  /** A day of the year, January being 0. */
  | { readonly kind: 'date'; readonly month: number; readonly day: number };

/** What a rule says before it is known whether it is counted from completion. */
export type RecurrencePattern = Omit<RecurrenceRule, 'whenDone'>;

export const LAST = -1;

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** Todoist refuses a yearly 29th of February, so it counts as a date it cannot express. */
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const WORKING_DAYS = 5;
/** Not every month has a fifth of any weekday, so the two sides would not agree on when it recurs. */
const MAX_NTH_WEEKDAY = 4;
const ABBREVIATION_LENGTH = 3;
const EXTRA_ABBREVIATIONS: Readonly<Record<string, string>> = { tues: 'tue', thur: 'thu', thurs: 'thu', sept: 'sep' };
const LIST_SEPARATOR = /\s*,\s*(?:and |or )?|\s+(?:and|or)\s+/;
const ORDINAL_WORDS: Readonly<Record<string, number>> = { first: 1, second: 2, third: 3, last: LAST };

/** `every 2 days`, `every week` and the like: a number, if any, and a unit. */
export function plainPattern(text: string): RecurrencePattern | undefined {
  const match = /^(?:([1-9]\d{0,2}) )?(day|week|month|year)s?$/.exec(text);

  return match === null
    ? undefined
    : { interval: Number(match[1] ?? 1), unit: match[2] as 'day' | 'week' | 'month' | 'year' };
}

/**
 * The Tasks plugin knows no weekend, so it is always taken for its Saturday, although a setting of
 * the Todoist account can start it on another day.
 */
export const WEEKEND: RecurrencePattern = { interval: 1, unit: 'week', on: { kind: 'weekdays', weekdays: [5] } };

/**
 * All five working days are a rule of their own on both sides, and all seven days simply every day.
 * Several weekdays with weeks between them are none Todoist can express: it stores `every 2 weeks on
 * monday, thursday` and `alle 2 wochen montag, donnerstag` alike, but repeats both every week.
 */
export function weeklyPattern(interval: number, weekdays: readonly number[]): RecurrencePattern | undefined {
  const days = inOrder(weekdays);

  if (interval > 1 && days.length > 1) {
    return undefined;
  }

  if (interval === 1 && days.length === WEEKDAYS.length) {
    return { interval, unit: 'day' };
  }

  if (interval === 1 && days.length === WORKING_DAYS && days.every((day) => day < WORKING_DAYS)) {
    return { interval, unit: 'weekday' };
  }

  return { interval, unit: 'week', on: { kind: 'weekdays', weekdays: days } };
}

export function monthDaysPattern(days: readonly number[]): RecurrencePattern | undefined {
  const areDays = days.every((day) => day === LAST || (day >= 1 && day <= 31));

  // The last day comes after every numbered one, however it is written.
  return areDays
    ? { interval: 1, unit: 'month', on: { kind: 'month-days', days: inOrder(days, (day) => (day === LAST ? 32 : day)) } }
    : undefined;
}

/** The nth weekday of every month, written `2nd wednesday` or `last friday`. */
export function nthWeekdayPattern(text: string): RecurrencePattern | undefined {
  const [ordinal, name, ...rest] = text.split(' ');

  return rest.length > 0 ? undefined : nthWeekdayOf(ordinalOf(ordinal), weekdayOf(name ?? ''));
}

export function nthWeekdayOf(nth: number | undefined, weekday: number | undefined): RecurrencePattern | undefined {
  if (nth === undefined || nth > MAX_NTH_WEEKDAY || weekday === undefined) {
    return undefined;
  }

  return { interval: 1, unit: 'month', on: { kind: 'nth-weekday', nth, weekday } };
}

export function yearlyDatePattern(month: number | undefined, day: number | undefined): RecurrencePattern | undefined {
  if (month === undefined || day === undefined || day < 1 || day > DAYS_IN_MONTH[month]) {
    return undefined;
  }

  return { interval: 1, unit: 'year', on: { kind: 'date', month, day } };
}

export function weekdayOf(name: string): number | undefined {
  return indexOfName(WEEKDAYS, name);
}

export function monthOf(name: string): number | undefined {
  return indexOfName(MONTHS, name);
}

/** `1st`, `2nd`, `first` or `last`. */
export function ordinalOf(text: string): number | undefined {
  const digits = /^([1-9]\d?)(?:st|nd|rd|th)$/.exec(text)?.[1];

  return digits === undefined ? ORDINAL_WORDS[text] : Number(digits);
}

export function ordinal(value: number): string {
  if (value === LAST) {
    return 'last';
  }

  const isTeen = value >= 11 && value <= 13;
  const suffix = isTeen ? undefined : ['st', 'nd', 'rd'][(value % 10) - 1];

  return `${value}${suffix ?? 'th'}`;
}

/** Every item of a list read by the same reader, or nothing as soon as one of them cannot be read. */
export function readList(
  text: string,
  read: (item: string) => number | undefined,
  separator = LIST_SEPARATOR,
): readonly number[] | undefined {
  const values = text.split(separator).map(read);

  return values.every((value) => value !== undefined) ? values : undefined;
}

function indexOfName(names: readonly string[], name: string): number | undefined {
  const known = EXTRA_ABBREVIATIONS[name] ?? name;
  const index = names.findIndex((candidate) => {
    const full = candidate.toLowerCase();
    return known === full || known === full.slice(0, ABBREVIATION_LENGTH);
  });

  return index === -1 ? undefined : index;
}

function inOrder(values: readonly number[], rank: (value: number) => number = (value) => value): readonly number[] {
  return [...new Set(values)].sort((left, right) => rank(left) - rank(right));
}
