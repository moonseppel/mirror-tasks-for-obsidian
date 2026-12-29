import { OrphanTracker } from '../../services/sync/orphans/orphan-tracker';
import { TaskSync, TaskSyncDependencies } from '../../services/sync/sync-pass/task-sync';
import { TaskLinkStore } from '../../services/sync/sync-state/task-links';
import { FakeTodoist, makeTodoistSync, settle } from './fake-todoist';
import { FakeNote, PROJECT } from './sync-harness';

export const HOUR_MS = 60 * 60_000;
export const REMOVAL_GRACE_MS = 48 * HOUR_MS;
/** How long a line has to be missing from every note before its task is deleted. */
export const DELETION_GRACE_MS = 5 * 60_000;
const CREATION_GRACE_MS = 60_000;

/** A note and Todoist in memory, on one clock, whose lines can leave the scope and come back. */
export class MarkedTaskScenario {
  readonly note: FakeNote;
  readonly todoist = new FakeTodoist();
  links = new TaskLinkStore();
  orphans = new OrphanTracker();
  sync: TaskSync;
  deletionTag = '';
  /** Whether a line missing from the note still exists elsewhere in the vault, or was deleted. */
  isLineElsewhere = true;
  private stored = { links: '[]', orphans: '[]' };

  /** Needs jest's fake timers. */
  constructor(content: string) {
    this.note = new FakeNote(content);
    this.sync = this.newSync();
    this.syncClocks();
  }

  static async synced(content: string): Promise<MarkedTaskScenario> {
    const scenario = new MarkedTaskScenario(content);
    await settle(scenario.sync);

    return scenario;
  }

  async run(): Promise<void> {
    await this.sync.run(PROJECT);
  }

  pass(durationMs: number): void {
    jest.advanceTimersByTime(durationMs);
    this.syncClocks();
  }

  /** Edits the note now, so its edit is the latest one. */
  edit(content: string): void {
    this.note.content = content;
    this.note.modifiedAt = Date.now();
  }

  /** Takes every line out of scope for long enough to have its task marked, and answers what was there. */
  async markAll(): Promise<string> {
    const content = this.note.content;

    this.edit('');
    await this.run();
    this.pass(HOUR_MS);
    await this.run();

    return content;
  }

  async waitOutCreationGrace(): Promise<void> {
    await this.run();
    this.pass(CREATION_GRACE_MS);
    await this.run();
  }

  /** Starts over from what was last saved, as after closing and opening Obsidian. */
  restart(): void {
    this.links = new TaskLinkStore();
    this.links.replaceAll(JSON.parse(this.stored.links));
    this.orphans = new OrphanTracker();
    this.orphans.replaceAll(JSON.parse(this.stored.orphans));
    this.sync = this.newSync();
  }

  newSync(overrides: Partial<TaskSyncDependencies> = {}): TaskSync {
    return makeTodoistSync(this.note, this.links, this.todoist, false, {
      orphans: this.orphans,
      readDeletionTag: () => this.deletionTag,
      existsOutsideIgnoredFiles: () => Promise.resolve(this.isLineElsewhere),
      saveLinks: () => {
        this.stored = {
          links: JSON.stringify(this.links.toStored()),
          orphans: JSON.stringify(this.orphans.toStored()),
        };
        return Promise.resolve();
      },
      ...overrides,
    });
  }

  private syncClocks(): void {
    this.todoist.now = Date.now();
  }
}
