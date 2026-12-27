import { TodoistDue } from '../../../services/todoist/todoist-api-client';
import { localDueDate, onDate } from '../../../services/todoist/todoist-due';

function due(overrides: Partial<TodoistDue>): TodoistDue {
  return { date: '2026-09-20', string: '2026-09-20', lang: 'en', isRecurring: false, ...overrides };
}

/** Built from local time, so the test holds in whatever time zone it runs. */
function utc(...parts: [number, number, number, number, number]): string {
  return new Date(...parts).toISOString().replace('.000Z', 'Z');
}

describe('localDueDate', () => {
  it.each([
    ['2026-09-20'],
    ['2026-09-20T23:30:00'],
    [utc(2026, 8, 20, 0, 15)],
    [utc(2026, 8, 20, 23, 45)],
  ])('reads %s as the 20th', (date) => {
    expect(localDueDate(due({ date }))).toBe('2026-09-20');
  });
});

describe('onDate', () => {
  it('starts from nothing', () => {
    expect(onDate(undefined, '2026-10-01')).toMatchObject({ date: '2026-10-01', isRecurring: false });
  });

  it('keeps a local time of day', () => {
    expect(onDate(due({ date: '2026-09-20T09:30:00' }), '2026-10-01').date).toBe('2026-10-01T09:30:00');
  });

  it('keeps the local time of day of a due date with a fixed time zone, daylight saving included', () => {
    const fixed = due({ date: utc(2026, 6, 20, 0, 15), timezone: 'Europe/Berlin' });

    expect(onDate(fixed, '2026-12-01')).toMatchObject({ date: utc(2026, 11, 1, 0, 15), timezone: 'Europe/Berlin' });
  });

  it('keeps a recurrence in its own wording and language', () => {
    const recurring = due({ string: 'jeden Tag', lang: 'de', isRecurring: true });

    expect(onDate(recurring, '2026-10-01')).toEqual({ ...recurring, date: '2026-10-01' });
  });
});
