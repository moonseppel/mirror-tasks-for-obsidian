import { trailingTagStart } from '../sync/task-format/task-line';

/** The format the Tasks plugin is set to write its fields in: `📅 2026-09-20` or `[due:: 2026-09-20]`. */
export type TaskFieldFormat = 'emoji' | 'dataview';

/** Every field the Tasks plugin reads, in the order it writes them. */
type FieldName =
  | 'id'
  | 'dependsOn'
  | 'priority'
  | 'recurrence'
  | 'onCompletion'
  | 'created'
  | 'start'
  | 'scheduled'
  | 'due'
  | 'cancelled'
  | 'completion';

/** The fields whose values this plugin reads and writes; the rest only ever stay where they are. */
export type SyncedTaskField = Extract<FieldName, 'priority' | 'recurrence' | 'due' | 'completion'>;

interface FieldSyntax {
  readonly name: FieldName;
  /** What opens the field in emoji format, as a pattern; for a priority, the symbol is the whole field. */
  readonly symbol: string;
  readonly emojiValue: string;
  readonly dataviewKey: string;
  readonly dataviewValue: string;
}

const DATE = '\\d{4}-\\d{2}-\\d{2}';
const ID = '[a-zA-Z0-9_-]+';
const IDS = `${ID}( *, *${ID} *)*`;
const RECURRENCE = '[a-zA-Z0-9, !]+';
const ON_COMPLETION = '[a-zA-Z]+';

const PRIORITY_BY_SYMBOL: ReadonlyMap<string, string> = new Map([
  ['🔺', 'highest'],
  ['⏫', 'high'],
  ['🔼', 'medium'],
  ['🔽', 'low'],
  ['⏬', 'lowest'],
]);

const FIELDS: readonly FieldSyntax[] = [
  field('id', '🆔', ID, 'id'),
  field('dependsOn', '⛔', IDS, 'dependsOn'),
  {
    name: 'priority',
    symbol: `(?:${[...PRIORITY_BY_SYMBOL.keys()].join('|')})`,
    emojiValue: '',
    dataviewKey: 'priority',
    dataviewValue: [...PRIORITY_BY_SYMBOL.values()].join('|'),
  },
  field('recurrence', '🔁', RECURRENCE, 'repeat'),
  field('onCompletion', '🏁', ON_COMPLETION, 'onCompletion'),
  field('created', '➕', DATE, 'created'),
  field('start', '🛫', DATE, 'start'),
  field('scheduled', '(?:⏳|⌛)', DATE, 'scheduled'),
  field('due', '(?:📅|📆|🗓)', DATE, 'due'),
  field('cancelled', '❌', DATE, 'cancelled'),
  field('completion', '✅', DATE, 'completion'),
];

const FIELD_ORDER: readonly FieldName[] = FIELDS.map((syntax) => syntax.name);

const WRITTEN_SYMBOL: Readonly<Record<Exclude<SyncedTaskField, 'priority'>, string>> = {
  recurrence: '🔁',
  due: '📅',
  completion: '✅',
};

const WRITTEN_KEY: Readonly<Record<SyncedTaskField, string>> = {
  priority: 'priority',
  recurrence: 'repeat',
  due: 'due',
  completion: 'completion',
};

/** A `[` or a `(`, as long as a matching closing bracket follows somewhere. */
const DATAVIEW_OPENING = '(?:(?=[^\\]]+\\])\\[|(?=[^)]+\\))\\()';

interface FieldPattern {
  readonly name: FieldName;
  readonly atEnd: RegExp;
}

/** The Tasks plugin's own patterns (8.4.0), each matching one field standing at the very end of a text. */
const FIELD_PATTERNS: readonly FieldPattern[] = [
  ...FIELDS.map(({ name, symbol, emojiValue }) => ({ name, atEnd: emojiFieldAtEnd(symbol, emojiValue) })),
  ...FIELDS.map(({ name, dataviewKey, dataviewValue }) => ({ name, atEnd: dataviewFieldAtEnd(dataviewKey, dataviewValue) })),
];

/** One field standing in a text, and where. */
interface FieldInText {
  readonly name: FieldName;
  readonly value: string;
  readonly start: number;
  readonly end: number;
}

/**
 * Where the run of Tasks plugin fields at the end of a task's text starts, or the text's length when
 * it ends in none. Tags left of the first field are not part of the run: nothing tells them apart
 * from a title's.
 */
export function trailingFieldsStart(text: string): number {
  return fieldsIn(text)[0]?.start ?? text.length;
}

/**
 * The value of a field in a run of fields, a priority by its name in either format. Where the field
 * stands there twice the first one counts, as it does for the Tasks plugin.
 */
export function readField(fields: string, name: SyncedTaskField): string | undefined {
  return fieldsIn(fields).find((found) => found.name === name)?.value;
}

/** Replaces the field where it stands, or adds it at the place the Tasks plugin's own order gives it. */
export function writeField(fields: string, name: SyncedTaskField, value: string, format: TaskFieldFormat): string {
  const found = fieldsIn(fields);
  const written = render(name, value, format);
  const existing = found.find((candidate) => candidate.name === name);

  if (existing !== undefined) {
    return fields.slice(0, existing.start) + written + fields.slice(existing.end);
  }

  const before = found.filter((candidate) => FIELD_ORDER.indexOf(candidate.name) < FIELD_ORDER.indexOf(name)).at(-1);
  const position = before?.end ?? 0;

  return joinedBySpace(fields.slice(0, position), written, fields.slice(position));
}

/** Takes out every occurrence of the field, so none that stood hidden behind another comes to count. */
export function removeField(fields: string, name: SyncedTaskField | 'cancelled'): string {
  return fieldsIn(fields)
    .filter((found) => found.name === name)
    .reduceRight((rest, found) => joinedBySpace(rest.slice(0, found.start), rest.slice(found.end)), fields);
}

/**
 * Every field at the end of the text, from left to right. Worked out the way the Tasks plugin reads a
 * line, one field or tag at a time from the end, so something that only looks like a field further in
 * stays part of the title, as it does there.
 */
function fieldsIn(text: string): FieldInText[] {
  const found: FieldInText[] = [];
  let end = text.trimEnd().length;

  for (;;) {
    const rest = text.slice(0, end);
    const last = fieldAtEnd(rest);
    const itemStart = last?.start ?? trailingTagStart(rest);

    if (itemStart === undefined) {
      return found;
    }

    if (last !== undefined) {
      found.unshift(last);
    }

    end = rest.slice(0, itemStart).trimEnd().length;
  }
}

function fieldAtEnd(text: string): FieldInText | undefined {
  for (const { name, atEnd } of FIELD_PATTERNS) {
    const match = atEnd.exec(text);

    if (match !== null) {
      const value = match.groups?.value.trim() ?? '';
      return { name, value: PRIORITY_BY_SYMBOL.get(value) ?? value, start: match.index, end: text.length };
    }
  }

  return undefined;
}

function render(name: SyncedTaskField, value: string, format: TaskFieldFormat): string {
  if (format === 'dataview') {
    return `[${WRITTEN_KEY[name]}:: ${value}]`;
  }

  return name === 'priority' ? prioritySymbolOf(value) : `${WRITTEN_SYMBOL[name]} ${value}`;
}

function prioritySymbolOf(priority: string): string {
  return [...PRIORITY_BY_SYMBOL].find(([, name]) => name === priority)?.[0] ?? '';
}

function joinedBySpace(...parts: readonly string[]): string {
  return parts
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .join(' ');
}

function field(name: FieldName, symbol: string, value: string, dataviewKey: string): FieldSyntax {
  return { name, symbol, emojiValue: value, dataviewKey, dataviewValue: value };
}

/** A field without a value of its own, a priority, has its symbol for one. */
function emojiFieldAtEnd(symbol: string, value: string): RegExp {
  const pattern = value === '' ? `(?<value>${symbol})\\uFE0F?` : `${symbol}\\uFE0F? *(?<value>${value})`;

  return new RegExp(`${pattern}$`, 'u');
}

function dataviewFieldAtEnd(key: string, value: string): RegExp {
  return new RegExp(`${DATAVIEW_OPENING} *${key}:: *(?<value>${value}) *[)\\]](?: *,)?$`, 'u');
}
