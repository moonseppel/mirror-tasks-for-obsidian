/** A tag the way it is stored: without the `#` a user may well type in front of it. */
export function toTagName(entered: string): string {
  return entered.trim().replace(/^#/, '').trim();
}
