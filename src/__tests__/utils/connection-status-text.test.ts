import { ConnectionStatus } from '../../services/provider-connection';
import { TodoistApiClient } from '../../services/todoist/todoist-api-client';
import { TodoistProvider } from '../../services/todoist/todoist-provider';
import { describeConnectionStatus } from '../../utils/connection-status-text';

const { description: TODOIST } = new TodoistProvider({} as TodoistApiClient);

describe('describeConnectionStatus', () => {
  it.each<[ConnectionStatus, string]>([
    [{ state: 'idle' }, 'Not connected to Todoist yet.'],
    [{ state: 'connecting' }, 'Connecting to Todoist…'],
    [{ state: 'not-configured' }, 'No API token configured. Add one above to connect to Todoist.'],
    [{ state: 'connected', account: { id: 'user-1', displayName: 'Jan' } }, 'Connected to Todoist as Jan.'],
    [{ state: 'failed', failure: 'unreachable', message: 'No answer.', error: undefined }, 'No answer.'],
  ])('describes %o', (status, expected) => {
    expect(describeConnectionStatus(status, TODOIST)).toBe(expected);
  });

  it('gives the hint of another provider while that one is not configured', () => {
    const other = { displayName: 'Other', defaultProjectName: 'Backlog', notConfiguredHint: 'Sign in to Other.' };

    expect(describeConnectionStatus({ state: 'not-configured' }, other)).toBe('Sign in to Other.');
  });
});
