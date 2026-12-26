import { ImportResult } from './legacy-import';

const IMPORT_RESULTS: Readonly<Record<ImportResult, string>> = {
  imported: 'Its settings and task links were imported.',
  'has-own-data': 'Its settings and task links were not imported, because Mirror Tasks already has its own.',
  'nothing-found': 'Its settings and task links were not imported, because none were found.',
  unreadable: 'Its settings and task links were not imported, because its data file could not be read.',
};

export const HEADING = 'Migration from TaskBridge';
export const EXPLANATION =
  'Mirror Tasks is the new name of TaskBridge. If TaskBridge still runs on another device of this vault, ' +
  'it would duplicate or delete tasks. Disable TaskBridge on every other device first.';
export const CONFIRM_LABEL = 'TaskBridge is disabled on all my other devices. Start the migration now.';
export const NOT_NOW_LABEL = "Not now. I'll do it later in the plugin's settings";

export const STILL_ACTIVE_NOTICE =
  'TaskBridge could not be disabled. Nothing is synced until you disable it under Settings → Community plugins.';

export const COMPLETE_NOTICE = 'the migration from TaskBridge is complete. The next version can be installed.';

export function disabledNotice(result: ImportResult): string {
  return `TaskBridge was disabled. ${IMPORT_RESULTS[result]}`;
}
