const LEGACY_STORAGE_KEY = 'task-bridge-device-tag';

export function legacyDeviceTag(storage: Storage): string | undefined {
  return storage.getItem(LEGACY_STORAGE_KEY) ?? undefined;
}
