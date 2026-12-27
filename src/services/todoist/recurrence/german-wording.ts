import {
  LAST,
  RecurrencePattern,
  RecurrenceRule,
  WEEKEND,
  monthDaysPattern,
  nthWeekdayOf,
  readList,
  weeklyPattern,
  yearlyDatePattern,
} from './recurrence-rule';

const RULE = /^(?:jede[ns]?|alles?)(!?) (.+)$/;
/** `um 9`, `um 20:30 uhr`, `9 uhr` or `20:30`. */
const TIME_OF_DAY = / (?:um \d{1,2}(?::\d{2})?(?: uhr)?|\d{1,2}(?::\d{2}(?: uhr)?| uhr))$/;
const LIST_SEPARATOR = /\s*,\s*|\s+und\s+/;
const COUNTED = /^(?:(\S+) )?(tage?|wochen?|monate?|jahre?)$/;
const WEEKLY = /^(\S+) wochen (?:am )?(\S+)$/;
/** Todoist itself stores `jeden zweiten freitag` as `jeden nächsten freitag`, and means every other one. */
const EVERY_OTHER_WEEKDAY = /^(?:zweiten|nächsten) (.+)$/;
const YEARLY = /^(\d{1,2})\. (\S+)$/;
const LAST_DAY = 'letzten tag';

const SINGLE_WORDS: Readonly<Record<string, string>> = {
  täglich: 'jeden tag',
  wöchentlich: 'jede woche',
  monatlich: 'jeden monat',
  vierteljährlich: 'jedes quartal',
  jährlich: 'jedes jahr',
};

/** Rules Todoist words in a way of their own. */
const FIXED_PATTERNS: Readonly<Record<string, RecurrencePattern>> = {
  werktag: { interval: 1, unit: 'weekday' },
  wochenende: WEEKEND,
  quartal: { interval: 3, unit: 'month' },
  'zweiten tag': { interval: 2, unit: 'day' },
  'andere tag': { interval: 2, unit: 'day' },
  'zweite woche': { interval: 2, unit: 'week' },
  '2. woche': { interval: 2, unit: 'week' },
  'zweiten monat': { interval: 2, unit: 'month' },
};

const NUMBERS = ['zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf'];
/** `zweiten` is left out on purpose: before a weekday it means every other one, not the second of a month. */
const ORDINALS: Readonly<Record<string, number>> = { ersten: 1, dritten: 3, vierten: 4, letzten: LAST };

/** Each with the ways Todoist abbreviates it, from Monday on. */
const WEEKDAY_NAMES: ReadonlyArray<readonly string[]> = [
  ['montag', 'mo'],
  ['dienstag', 'di'],
  ['mittwoch', 'mi'],
  ['donnerstag', 'do'],
  ['freitag', 'fr'],
  ['samstag', 'sa', 'sonnabend'],
  ['sonntag', 'so'],
];
const MONTH_NAMES: ReadonlyArray<readonly string[]> = [
  ['januar', 'jan'],
  ['februar', 'feb'],
  ['märz', 'mär', 'mrz'],
  ['april', 'apr'],
  ['mai'],
  ['juni', 'jun'],
  ['juli', 'jul'],
  ['august', 'aug'],
  ['september', 'sep', 'sept'],
  ['oktober', 'okt'],
  ['november', 'nov'],
  ['dezember', 'dez'],
];

/**
 * Reads a rule entered in German, or nothing where it has no counterpart in the Tasks plugin. Only
 * wordings whose dates were checked against Todoist are read, see `todoist-schedule.test.ts`.
 */
export function parseGermanWording(text: string): RecurrenceRule | undefined {
  const wording = text.trim().toLowerCase().replace(/\s+/g, ' ').replace(TIME_OF_DAY, '');
  const match = RULE.exec(SINGLE_WORDS[wording] ?? wording);
  const pattern = match === null ? undefined : patternOf(match[2]);

  return pattern === undefined ? undefined : { ...pattern, whenDone: match?.[1] === '!' };
}

function patternOf(text: string): RecurrencePattern | undefined {
  return (
    FIXED_PATTERNS[text] ?? countedOf(text) ?? weeklyOf(text) ?? monthlyOf(text) ?? nthWeekday(text) ?? yearlyOf(text)
  );
}

/** `tag`, `2 wochen` or `drei monate`. */
function countedOf(text: string): RecurrencePattern | undefined {
  const match = COUNTED.exec(text);
  const interval = match === null ? undefined : countOf(match[1] ?? '1');
  const unit = match === null ? undefined : unitOf(match[2]);

  return interval === undefined || unit === undefined ? undefined : { interval, unit };
}

function weeklyOf(text: string): RecurrencePattern | undefined {
  const everyOther = EVERY_OTHER_WEEKDAY.exec(text)?.[1];
  const counted = WEEKLY.exec(text);
  const interval = counted === null ? (everyOther === undefined ? 1 : 2) : countOf(counted[1]);
  const weekdays = readList(everyOther ?? counted?.[2] ?? text, weekdayOf, LIST_SEPARATOR);

  return interval === undefined || weekdays === undefined ? undefined : weeklyPattern(interval, weekdays);
}

function monthlyOf(text: string): RecurrencePattern | undefined {
  const days = readList(text, dayOf, LIST_SEPARATOR);

  return days === undefined ? undefined : monthDaysPattern(days);
}

function nthWeekday(text: string): RecurrencePattern | undefined {
  const [ordinal, name, ...rest] = text.split(' ');

  return rest.length > 0 ? undefined : nthWeekdayOf(ORDINALS[ordinal] ?? numberedOf(ordinal), weekdayOf(name ?? ''));
}

function yearlyOf(text: string): RecurrencePattern | undefined {
  const match = YEARLY.exec(text);

  return match === null ? undefined : yearlyDatePattern(indexOfName(MONTH_NAMES, match[2]), Number(match[1]));
}

function unitOf(text: string): 'day' | 'week' | 'month' | 'year' {
  switch (text[0]) {
    case 't':
      return 'day';
    case 'w':
      return 'week';
    case 'm':
      return 'month';
    default:
      return 'year';
  }
}

function countOf(text: string): number | undefined {
  if (/^[1-9]\d{0,2}$/.test(text)) {
    return Number(text);
  }

  const index = NUMBERS.indexOf(text);

  return index === -1 ? undefined : index + 2;
}

/** `27.`, `1. tag` or `letzten tag`. */
function dayOf(text: string): number | undefined {
  return text === LAST_DAY ? LAST : numberedOf(text.replace(/ tag$/, ''));
}

function numberedOf(text: string): number | undefined {
  const digits = /^([1-9]\d?)\.$/.exec(text)?.[1];

  return digits === undefined ? undefined : Number(digits);
}

function weekdayOf(name: string): number | undefined {
  return indexOfName(WEEKDAY_NAMES, name);
}

function indexOfName(names: ReadonlyArray<readonly string[]>, name: string): number | undefined {
  const index = names.findIndex((spellings) => spellings.includes(name));

  return index === -1 ? undefined : index;
}
