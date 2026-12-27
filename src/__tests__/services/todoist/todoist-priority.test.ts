import { fromApiPriority, toApiPriority } from '../../../services/todoist/todoist-priority';

describe('Todoist priorities', () => {
  it.each([
    ['highest', 4, 'high'],
    ['high', 4, 'high'],
    ['medium', 3, 'medium'],
    ['low', 2, 'low'],
    ['lowest', 2, 'low'],
    [undefined, 1, undefined],
  ] as const)('stores %s as %d and reads it back as %s', (priority, api, readBack) => {
    expect(toApiPriority(priority)).toBe(api);
    expect(fromApiPriority(api)).toBe(readBack);
  });

  it('reads a missing priority as none', () => {
    expect(fromApiPriority(undefined)).toBeUndefined();
  });
});
