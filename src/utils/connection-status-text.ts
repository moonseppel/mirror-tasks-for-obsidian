import { ConnectionStatus } from '../services/provider-connection';
import { ProviderDescription } from '../services/task-provider';

export function describeConnectionStatus(status: ConnectionStatus, provider: ProviderDescription): string {
  switch (status.state) {
    case 'idle':
      return `Not connected to ${provider.displayName} yet.`;
    case 'connecting':
      return `Connecting to ${provider.displayName}…`;
    case 'not-configured':
      return provider.notConfiguredHint;
    case 'connected':
      return `Connected to ${provider.displayName} as ${status.account.displayName}.`;
    case 'failed':
      return status.message;
  }
}
