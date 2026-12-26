import { ImportResult } from './legacy-import';

const IMPORT_RESULTS: Readonly<Record<ImportResult, string>> = {
  imported: 'Its settings and task links were imported.',
  'has-own-data': 'Its settings and task links were not imported, because Mirror Tasks already has its own.',
  'nothing-found': 'Its settings and task links were not imported, because none were found.',
  unreadable: 'Its settings and task links were not imported, because its data file could not be read.',
};

export const STILL_ACTIVE_NOTICE =
  'TaskBridge could not be disabled. Nothing is synced until you disable it under Settings → Community plugins.';

export function disabledNotice(result: ImportResult): string {
  return `TaskBridge was disabled. ${IMPORT_RESULTS[result]}`;
}
