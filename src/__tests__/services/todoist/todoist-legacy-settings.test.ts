import { withCurrentSettingNames } from '../../../services/todoist/todoist-legacy-settings';

const LEGACY = {
  todoistProjectId: 'old-project',
  todoistProjectName: 'Old',
  todoistApiTokenSecretName: 'old-secret',
};
const CURRENT = {
  projectId: 'new-project',
  projectName: 'New',
  providerCredentials: { apiTokenSecretName: 'new-secret' },
};

describe('withCurrentSettingNames', () => {
  it('translates settings that only have the old names', () => {
    expect(withCurrentSettingNames(LEGACY)).toEqual({
      projectId: 'old-project',
      projectName: 'Old',
      providerCredentials: { apiTokenSecretName: 'old-secret' },
    });
  });

  it('prefers the new names where both are there', () => {
    expect(withCurrentSettingNames({ ...LEGACY, ...CURRENT })).toEqual(CURRENT);
  });

  it('keeps a project that was emptied since, rather than bringing the old one back', () => {
    expect(withCurrentSettingNames({ ...LEGACY, ...CURRENT, projectId: '' })).toMatchObject({ projectId: '' });
  });

  it('keeps every other setting', () => {
    expect(withCurrentSettingNames({ ...LEGACY, debugMode: true, taskLinks: [] })).toMatchObject({
      debugMode: true,
      taskLinks: [],
    });
  });

  it('takes the old token selection where the new credentials are unreadable', () => {
    expect(withCurrentSettingNames({ ...LEGACY, providerCredentials: 'broken' })).toMatchObject({
      providerCredentials: { apiTokenSecretName: 'old-secret' },
    });
  });

  it.each([[null], [undefined], ['not an object'], [42]])('leaves unreadable settings of %s as they are', (stored) => {
    expect(withCurrentSettingNames(stored)).toBe(stored);
  });
});
