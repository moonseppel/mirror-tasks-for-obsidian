import { parseTasksWording, toTasksWording } from '../../../../services/todoist/recurrence/tasks-wording';
import { parseTodoistWording, toTodoistWording } from '../../../../services/todoist/recurrence/todoist-wording';

function toTodoist(tasks: string): string | undefined {
  const rule = parseTasksWording(tasks);
  return rule === undefined ? undefined : toTodoistWording(rule);
}

function toTasks(todoist: string): string | undefined {
  const rule = parseTodoistWording(todoist);
  return rule === undefined ? undefined : toTasksWording(rule);
}

/** Every pair is in the wording each side itself settles on, so it has to survive both directions. */
const SAME_RULE: ReadonlyArray<readonly [tasks: string, todoist: string]> = [
  ['every day', 'every day'],
  ['every 3 days', 'every 3 days'],
  ['every weekday', 'every weekday'],
  ['every week', 'every week'],
  ['every 2 weeks', 'every 2 weeks'],
  ['every week on Monday', 'every monday'],
  ['every week on Monday, Wednesday', 'every monday, wednesday'],
  ['every 2 weeks on Monday', 'every 2 weeks on monday'],
  ['every month', 'every month'],
  ['every 3 months', 'every 3 months'],
  ['every month on the 1st', 'every 1st'],
  ['every month on the 12th', 'every 12th'],
  ['every month on the 1st and 15th', 'every 1st, 15th'],
  ['every month on the 1st, 22nd and last', 'every 1st, 22nd, last day'],
  ['every month on the last', 'every last day'],
  ['every month on the 2nd Wednesday', 'every 2nd wednesday'],
  ['every month on the last Friday', 'every last friday'],
  ['every year', 'every year'],
  ['every 2 years', 'every 2 years'],
  ['every January on the 15th', 'every january 15th'],
  ['every 3 days when done', 'every! 3 days'],
  ['every week on Monday when done', 'every! monday'],
];

describe('translating a recurrence rule', () => {
  it.each(SAME_RULE)('takes "%s" to "%s"', (tasks, todoist) => {
    expect(toTodoist(tasks)).toBe(todoist);
  });

  it.each(SAME_RULE)('takes "%s" back from "%s"', (tasks, todoist) => {
    expect(toTasks(todoist)).toBe(tasks);
  });

  it.each([
    ['Every  Day', 'every day'],
    ['every 1 day', 'every day'],
    ['every Monday', 'every monday'],
    ['every mon, Fri', 'every monday, friday'],
    ['every week on Friday and Monday', 'every monday, friday'],
    ['every week on Monday, Tuesday, Wednesday, Thursday, Friday', 'every weekday'],
    ['every month on the first', 'every 1st'],
    ['every month on the 1st and the 15th', 'every 1st, 15th'],
    ['every month on the second Tuesday', 'every 2nd tuesday'],
    ['every January 15th', 'every january 15th'],
  ])('reads another way to write it: "%s" is "%s"', (tasks, todoist) => {
    expect(toTodoist(tasks)).toBe(todoist);
  });

  it.each([
    ['ev day', 'every day'],
    ['every mon', 'every week on Monday'],
    ['every workday', 'every weekday'],
    ['every 2 weeks monday', 'every 2 weeks on Monday'],
    ['every 15', 'every month on the 15th'],
    ['every 15 jan', 'every January on the 15th'],
    ['every sat, sun', 'every week on Saturday, Sunday'],
    ['every day at 9', 'every day'],
    ['every day at 09:30', 'every day'],
    ['every mon 9am', 'every week on Monday'],
    ['every 15th at 9:30 pm', 'every month on the 15th'],
    ['daily', 'every day'],
    ['weekly', 'every week'],
    ['monthly', 'every month'],
    ['quarterly', 'every 3 months'],
    ['yearly', 'every year'],
    ['every quarter', 'every 3 months'],
    ['every other day', 'every 2 days'],
    ['every other day at 9am', 'every 2 days'],
    ['every! other day', 'every 2 days when done'],
    ['every other week', 'every 2 weeks'],
    ['every other month', 'every 2 months'],
    ['every other year', 'every 2 years'],
    ['every other fri', 'every 2 weeks on Friday'],
    ['every month on the 27th', 'every month on the 27th'],
    ['every weekend', 'every week on Saturday'],
    ['every! weekend at 9am', 'every week on Saturday when done'],
  ])('reads what Todoist also stores: "%s" is "%s"', (todoist, tasks) => {
    expect(toTasks(todoist)).toBe(tasks);
  });

  it.each([
    'every 2 weeks on Monday, Thursday',
    'every 2 weeks on weekdays',
    'every 3 months on the 2nd Wednesday',
    'every 2 months on the 15th',
    'every month on the 5th Monday',
    'every month on the 2nd last',
    'every February on the 29th',
    'every January',
    'every 6 hours',
    'every day at 9',
    'every week on Monday for 3 times',
    'every other day',
    'every day forever',
    'gibberish foo',
    '',
  ])('knows Todoist cannot express "%s"', (tasks) => {
    expect(toTodoist(tasks)).toBeUndefined();
  });

  it.each([
    'every day starting 1 aug',
    'every day until 1 sep',
    'every morning',
    'every hour',
    'every 3rd workday',
    'every 1st monday, 3rd friday',
    'every other 2 days',
    'every other weekday',
    'every 2 weeks on monday, thursday',
    'every other mon, fri',
    'every other',
    'jeden Tag',
    'every 45',
    '',
  ])('knows the Tasks plugin cannot express "%s"', (todoist) => {
    expect(toTasks(todoist)).toBeUndefined();
  });
});
