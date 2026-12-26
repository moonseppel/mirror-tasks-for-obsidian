import { getDeviceTag } from '../../../../services/sync/task-format/device-tag';

const STORAGE_KEY = 'mirror-tasks-device-tag';

/** A minimal in-memory stand-in for the storage methods this module actually uses. */
function fakeStorage(initial: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(initial));

  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  } as unknown as Storage;
}

describe('getDeviceTag', () => {
  it('generates a tag when the storage is empty', () => {
    expect(getDeviceTag(fakeStorage())).toMatch(/^[a-z0-9]{6}$/);
  });

  it('persists the generated tag into storage', () => {
    const storage = fakeStorage();

    const tag = getDeviceTag(storage);

    expect(storage.getItem(STORAGE_KEY)).toBe(tag);
  });

  it('reuses the stored tag rather than generating a new one on every call', () => {
    const storage = fakeStorage();
    const random = jest.fn(() => 0);

    const first = getDeviceTag(storage, random);
    random.mockClear();
    const second = getDeviceTag(storage, random);

    expect(second).toBe(first);
    expect(random).not.toHaveBeenCalled();
  });

  it('returns the tag already in storage untouched', () => {
    expect(getDeviceTag(fakeStorage({ [STORAGE_KEY]: 'already-there' }))).toBe('already-there');
  });
});
