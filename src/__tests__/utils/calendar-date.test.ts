import { isExistingDate, localDateOf, localDateTimeOf, localTimeOn } from '../../utils/calendar-date';

describe('calendar dates', () => {
  it('names the day of a moment on this device, up to its last second', () => {
    expect(localDateOf(new Date(2026, 8, 20, 0, 0, 0))).toBe('2026-09-20');
    expect(localDateOf(new Date(2026, 8, 20, 23, 59, 59))).toBe('2026-09-20');
  });

  it('names the time of a moment on this device', () => {
    expect(localDateTimeOf(new Date(2026, 8, 20, 9, 5, 59))).toBe('2026-09-20 09:05');
  });

  it('starts a day at midnight on this device', () => {
    expect(localTimeOn('2026-09-20')).toEqual(new Date(2026, 8, 20, 0, 0, 0));
  });

  it.each([
    ['2026-02-28', true],
    ['2028-02-29', true],
    ['2026-02-29', false],
    ['2026-13-01', false],
    ['2026-00-10', false],
  ])('knows whether %s exists: %s', (date, exists) => {
    expect(isExistingDate(date)).toBe(exists);
  });
});
