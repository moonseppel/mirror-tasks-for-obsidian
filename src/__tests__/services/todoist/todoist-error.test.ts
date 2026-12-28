import { App } from 'obsidian';
import { TaskProviderError } from '../../../services/task-provider-error';
import { TodoistCredentials } from '../../../services/todoist/todoist-credentials';
import { todoistError } from '../../../services/todoist/todoist-error';
import { throwOnErrorStatus, throwOnFailedCommand } from '../../../services/todoist/todoist-payloads';

const NOT_CONFIGURED = 'No API token is configured, please provide one to make this plugin work.';
const MISSING_ON_DEVICE =
  'A Todoist token is set up on another device, but not this one — every device needs its own copy. ' +
  'Add it in the plugin settings.';
const REJECTED =
  'The task manager rejected the API token as invalid. Please provide a valid token to make this plugin work.';

function readTokenOf(secretName: string): () => string {
  const app = { secretStorage: { getSecret: (): null => null } } as unknown as App;
  const credentials = new TodoistCredentials(app, () => Promise.resolve());
  credentials.restore({ apiTokenSecretName: secretName });

  return () => credentials.readToken();
}

describe('The messages about the API token', () => {
  it('asks for a token while none is selected', () => {
    expect(readTokenOf('')).toThrow(new Error(NOT_CONFIGURED));
  });

  it('asks for a copy on this device', () => {
    expect(readTokenOf('todoist-token')).toThrow(new Error(MISSING_ON_DEVICE));
  });

  it.each([401, 403])('reports a rejected token for an answer of %s', (status) => {
    expect(() => throwOnErrorStatus({ status, text: '{}' }, 'unexpected')).toThrow(new Error(REJECTED));
  });

  it('reports a rejected token for a failed command', () => {
    const payload = { sync_status: { 'command-1': { http_code: 401, error: 'Unauthorized' } } };

    expect(() => throwOnFailedCommand(payload, 'command-1')).toThrow(new Error(`${REJECTED} (Unauthorized)`));
  });

  it('leaves every other failure to the general wording', () => {
    expect(todoistError('unreachable').message).toBe(new TaskProviderError('unreachable').message);
  });
});
