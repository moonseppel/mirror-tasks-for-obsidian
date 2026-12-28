import { TaskProviderError, TaskProviderFailure } from '../task-provider-error';

/** Todoist is signed in to with an API token, which only this module knows; every other failure is worded generally. */
const TOKEN_MESSAGES: Partial<Record<TaskProviderFailure, string>> = {
  'not-configured': 'No API token is configured, please provide one to make this plugin work.',
  'token-missing-on-device':
    'A Todoist token is set up on another device, but not this one — every device needs its own copy. ' +
    'Add it in the plugin settings.',
  'invalid-credentials':
    'The task manager rejected the API token as invalid. Please provide a valid token to make this plugin work.',
};

export function todoistError(failure: TaskProviderFailure, detail = ''): TaskProviderError {
  return new TaskProviderError(failure, detail, TOKEN_MESSAGES[failure]);
}
