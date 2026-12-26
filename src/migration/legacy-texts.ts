/** What TaskBridge wrote into a task's description, each found exactly as it was written. */
export const LEGACY_ID_LABEL = 'TaskBridge ID: ';
export const LEGACY_FOOTER_MARKER = `${LEGACY_ID_LABEL}^tb-`;
export const LEGACY_ORPHAN_NOTICE_START = 'This task was created by TaskBridge. ';
export const LEGACY_CHILD_NOTICE_PREFIX =
  'TaskBridge tried to add a child to this task, but that is not supported by Todoist once the parent is ' +
  'completed. Reopening will allow the child to be synced in the next run. Child task title: ';
