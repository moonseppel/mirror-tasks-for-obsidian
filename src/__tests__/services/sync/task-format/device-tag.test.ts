import { getDeviceTag } from '../../../../services/sync/task-format/device-tag';

const STORAGE_KEY = 'mirror-tasks-device-tag';
const LEGACY_STORAGE_KEY = 'task-bridge-device-tag';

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

  it('keeps the tag TaskBridge generated on this device, under its own key from then on', () => {
    const storage = fakeStorage({ [LEGACY_STORAGE_KEY]: 'dev1a' });

    expect(getDeviceTag(storage)).toBe('dev1a');
    expect(storage.getItem(STORAGE_KEY)).toBe('dev1a');
  });

  it('prefers its own tag over the one TaskBridge generated', () => {
    const storage = fakeStorage({ [STORAGE_KEY]: 'own', [LEGACY_STORAGE_KEY]: 'dev1a' });

    expect(getDeviceTag(storage)).toBe('own');
  });
});
