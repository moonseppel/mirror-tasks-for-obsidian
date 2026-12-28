import { TaskLinkStore } from '../../../../services/sync/sync-state/task-links';
import { Logger } from '../../../../utils/logger';
import { StubProviderOptions } from '../../../support/stub-provider';
import { FakeNote, PROJECT, TASK_ID, makeSync, projectExists, remoteTasks } from '../../../support/sync-harness';

const NAME = 'Other Tasks';
const DESCRIPTION = { displayName: NAME, defaultProjectName: 'Backlog', notConfiguredHint: 'Sign in.' };

interface Run {
  readonly note: FakeNote;
  readonly messages: string[];
}

/** Runs one sync against a provider of another name and answers everything it logged. */
async function runWith(
  content: string,
  provider: StubProviderOptions,
  completeTaskLine?: () => readonly string[],
): Promise<Run> {
  const messages: string[] = [];
  const log = (message: string): void => void messages.push(message);
  jest.spyOn(Logger.prototype, 'debug').mockImplementation(log);
  jest.spyOn(Logger.prototype, 'info').mockImplementation(log);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(log);
  const note = new FakeNote(content);
  const links = new TaskLinkStore([{ blockId: 'mt-a1', providerTaskId: TASK_ID, lastSyncedTitle: 'Water' }]);

  await makeSync(note, links, { listProjects: projectExists, description: DESCRIPTION, ...provider }, {
    isTasksPluginEnabled: () => Promise.resolve(true),
    completeTaskLine,
  }).run(PROJECT);

  return { note, messages };
}

describe('TaskSync with a provider of another name', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('names it when a line is removed', async () => {
    const { messages } = await runWith('- [ ] Water ^mt-a1', {
      listTasks: remoteTasks(),
      getTask: () => Promise.resolve(undefined),
    });

    expect(messages).toContain(`Removing the line of a task deleted in ${NAME}`);
  });

  it('names it when a task is created again', async () => {
    const { messages } = await runWith('- [ ] Water plants ^mt-a1', {
      listTasks: remoteTasks(),
      getTask: () => Promise.resolve(undefined),
      createTask: ({ title }) => Promise.resolve({ id: 'recreated', title }),
    });

    expect(messages).toContain(`Recreated a task deleted in ${NAME}, since its line carried a newer edit`);
  });

  it('names it when a line is added for a sub-task', async () => {
    const { messages } = await runWith('- [ ] Water ^mt-a1', {
      listTasks: remoteTasks({ id: TASK_ID, title: 'Water' }, { id: 'child', title: 'Child', parentId: TASK_ID }),
    });

    expect(messages).toContain(`Adding a line for a sub-task created in ${NAME}`);
  });

  it('names it when a line is added for the next occurrence', async () => {
    const { messages } = await runWith(
      '- [ ] Water 🔁 every blue moon ^mt-a1',
      {
        listTasks: remoteTasks({
          id: TASK_ID,
          title: 'Water',
          isCompleted: true,
          notedRecurrence: 'every blue moon',
        }),
        storedRecurrence: () => undefined,
      },
      () => ['- [ ] Water 🔁 every blue moon', '- [x] Water 🔁 every blue moon ^mt-a1'],
    );

    expect(messages).toContain(`Added the line of the next occurrence of a task completed in ${NAME}`);
  });

  it('names it in the sentence about a recurrence that could not be read', async () => {
    const { note } = await runWith('- [ ] Water ^mt-a1', {
      listTasks: remoteTasks({ id: TASK_ID, title: 'Water', unsupportedRecurrence: 'every blue moon' }),
    });

    expect(note.content.split('\n')[1]).toBe(
      `\tMirror Tasks could not add the recurrence of this task, because it could not read the rule set in ${NAME}: ` +
        'every blue moon',
    );
  });

  it('keeps a sentence that still gives another name', async () => {
    const { note } = await runWith(
      '- [ ] Water ^mt-a1\n\tMirror Tasks could not add the recurrence of this task, because it could not read ' +
        'the rule set in Todoist: every blue moon',
      { listTasks: remoteTasks({ id: TASK_ID, title: 'Water', unsupportedRecurrence: 'every blue moon' }) },
    );

    expect(note.saves).toBe(0);
  });
});
