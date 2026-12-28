import { isRecord } from '../../utils/type-guards';

/**
 * Settings written before other task managers were provided for carry Todoist's name. They are
 * translated right after loading, so a vault that old keeps its project and token selection without
 * the rest of the plugin knowing about them. Today's name wins where both are there.
 */
export function withCurrentSettingNames(stored: unknown): unknown {
  if (!isRecord(stored)) {
    return stored;
  }

  const { todoistProjectId, todoistProjectName, todoistApiTokenSecretName, ...current } = stored;

  return {
    ...current,
    projectId: current.projectId ?? todoistProjectId,
    projectName: current.projectName ?? todoistProjectName,
    providerCredentials: isRecord(current.providerCredentials)
      ? current.providerCredentials
      : { apiTokenSecretName: todoistApiTokenSecretName },
  };
}
