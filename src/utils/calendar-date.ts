/** A calendar day as `2026-09-20`, always in the time zone of the device this runs on. */
export function localDateOf(time: Date): string {
  const year = String(time.getFullYear()).padStart(4, '0');

  return `${year}-${twoDigits(time.getMonth() + 1)}-${twoDigits(time.getDate())}`;
}

/** A moment as `2026-09-20 14:05`, in the time zone of the device this runs on. */
export function localDateTimeOf(time: Date): string {
  return `${localDateOf(time)} ${twoDigits(time.getHours())}:${twoDigits(time.getMinutes())}`;
}

/** The moment a day reaches the given time on this device, midnight where none is given. */
export function localTimeOn(date: string, hours = 0, minutes = 0, seconds = 0): Date {
  const [year, month, day] = date.split('-').map(Number);

  return new Date(year, month - 1, day, hours, minutes, seconds);
}

/** Whether a well-formed date names a day that exists, unlike `2026-02-31`. */
export function isExistingDate(date: string): boolean {
  return localDateOf(localTimeOn(date)) === date;
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0');
}
