import { Logger } from '../../../utils/logger';
import { ProviderTask, TaskProvider } from '../../task-provider';
import { TaskLineCompleter } from '../../tasks-plugin/task-line-completer';
import { DuplicateAnchors } from '../duplicates/duplicate-anchors';
import { SourceNote } from '../note-access/source-note';
import { OrphanHousekeeping } from '../orphans/orphan-housekeeping';
import { GracePeriod } from '../sync-state/grace-period';
import { TaskLink, TaskLinkStore, linkIds } from '../sync-state/task-links';
import { ParsedTaskLine, isDone, parseTaskLine } from '../task-format/task-line';
import { subtreeSpan } from '../task-format/task-tree';
import { LineLinker } from './line-linker';
import { LinkedLineSync } from './linked-line-sync';
import { recordRemoval } from './pass-edits';
import { LineUnderSync, LinkedLine, SyncPass } from './sync-pass';

const logger = new Logger('Mirror Tasks:Sync');

export interface TaskLineSyncDependencies {
  readonly provider: TaskProvider;
  readonly links: TaskLinkStore;
  readonly isTagInScope: (task: ParsedTaskLine) => boolean;
  readonly getDeviceTag: () => string;
  readonly locateParentFile: (blockId: string) => Promise<string | undefined>;
  readonly completeTaskLine: TaskLineCompleter;
  /** These three remember things from one run to the next, so the whole sync has to share one of each. */
  readonly creationGrace: GracePeriod;
  readonly duplicates: DuplicateAnchors;
  readonly orphanHousekeeping: OrphanHousekeeping;
}

/** Decides what happens to one task line: skip, create, re-link, sync, recreate its task or remove it. */
export class TaskLineSync {
  private readonly provider: TaskProvider;
  private readonly links: TaskLinkStore;
  private readonly isTagInScope: (task: ParsedTaskLine) => boolean;
  private readonly creationGrace: GracePeriod;
  private readonly duplicates: DuplicateAnchors;
  private readonly orphanHousekeeping: OrphanHousekeeping;
  private readonly linkedLineSync: LinkedLineSync;
  private readonly lineLinker: LineLinker;

  constructor(dependencies: TaskLineSyncDependencies) {
    const { provider, links, getDeviceTag, locateParentFile, completeTaskLine } = dependencies;
    this.provider = provider;
    this.links = links;
    this.isTagInScope = dependencies.isTagInScope;
    this.creationGrace = dependencies.creationGrace;
    this.duplicates = dependencies.duplicates;
    this.orphanHousekeeping = dependencies.orphanHousekeeping;
    this.linkedLineSync = new LinkedLineSync({ provider, links, locateParentFile, completeTaskLine });
    this.lineLinker = new LineLinker(provider, links, getDeviceTag);
  }

  async sync(pass: SyncPass, lineNumber: number, note: SourceNote): Promise<void> {
    const original = pass.lines[lineNumber];
    const task = pass.taskLineNumbers.has(lineNumber) ? parseTaskLine(original, pass.findTrailingFields) : undefined;

    if (task === undefined || task.title.length === 0 || !this.isTagInScope(task)) {
      return;
    }

    if (task.blockId === undefined && isDone(task)) {
      return;
    }

    if (task.blockId !== undefined) {
      if (this.duplicates.noteOccurrence(task.blockId, pass.path, lineNumber) === 'copy') {
        logger.debug('Skipping a task line whose block id another line already carries', {
          blockId: task.blockId,
          path: pass.path,
        });
        return;
      }

      pass.blockIdByLineNumber.set(lineNumber, task.blockId);
    }

    const line: LineUnderSync = { pass, lineNumber, original, task };
    const link = task.blockId === undefined ? undefined : this.links.get(task.blockId);

    if (link === undefined) {
      await this.createOrRelink(line, note);
      return;
    }

    await this.syncAgainstLink({ line, link });
  }

  private async createOrRelink(line: LineUnderSync, note: SourceNote): Promise<void> {
    const relinked = this.lineLinker.relinkIfAlreadyAnchored(line);

    if (relinked !== undefined) {
      await this.syncAgainstLink(relinked);
      return;
    }

    const { blockId } = line.task;

    if (blockId !== undefined && !line.pass.lostWithParent.has(blockId) && this.creationGrace.isPending(blockId)) {
      logger.debug('New line waiting out the creation grace period', { blockId });
      return;
    }

    await this.lineLinker.create(line, note);
  }

  private async syncAgainstLink(linked: LinkedLine): Promise<void> {
    const remoteTask = linked.line.pass.remoteTasks.get(linked.link.providerTaskId);

    if (remoteTask === undefined) {
      await this.syncAgainstMissingRemoteTask(linked);
      return;
    }

    await this.restoreAndSync(linked, remoteTask);
  }

  /**
   * Todoist's active list excludes a completed task exactly as it excludes a deleted one, so
   * absence is ambiguous and costs a direct lookup before anything destructive happens — unless
   * both sides were already completed and the line still is, which leaves nothing to sync.
   */
  private async syncAgainstMissingRemoteTask(linked: LinkedLine): Promise<void> {
    const { line, link } = linked;

    if (link.lastSyncedDone === true && isDone(line.task)) {
      logger.debug('Skipping the lookup of a task completed on both sides', linkIds(link));
      return;
    }

    const found = await this.provider.getTask(link.providerTaskId);

    if (found !== undefined) {
      await this.syncAgainstTaskFoundElsewhere(linked, found);
      return;
    }

    if (this.linkedLineSync.hasLocalEdit(linked)) {
      await this.recreateWithSubTasks(linked);
      return;
    }

    logger.info(`Removing the line of a task deleted in ${line.pass.providerName}`, linkIds(link));
    recordRemoval(line);
    this.links.delete(link.blockId);
    line.pass.outcome.removedLine += 1;
  }

  /**
   * Todoist deletes sub-tasks along with their parent, so the ones of a line that is kept are created
   * again too. Their links are dropped at once: should the pass fail before it reaches them, they are
   * lines without a task by then, rather than lines whose task was deleted.
   */
  private async recreateWithSubTasks(linked: LinkedLine): Promise<void> {
    const { pass } = linked.line;
    const lost = await this.deletedSubTasksOf(linked.line);

    await this.lineLinker.recreate(linked);

    for (const link of lost) {
      this.links.delete(link.blockId);
      pass.lostWithParent.add(link.blockId);
      logger.debug('A sub-task was deleted with its parent; creating it again', linkIds(link));
    }
  }

  /** Checked sub-tasks stay as they are, and one Todoist still has was not deleted at all. */
  private async deletedSubTasksOf(line: LineUnderSync): Promise<TaskLink[]> {
    const deleted: TaskLink[] = [];

    for (const link of openLinksBelow(line, this.links)) {
      const isActive = line.pass.remoteTasks.has(link.providerTaskId);

      if (!isActive && (await this.provider.getTask(link.providerTaskId)) === undefined) {
        deleted.push(link);
      }
    }

    return deleted;
  }

  /**
   * A task the active-list fetch didn't return but a direct lookup still finds — completed, moved
   * to another project, or both — still carries this plugin's block id, so it keeps syncing exactly
   * like a task found in the configured project.
   */
  private async syncAgainstTaskFoundElsewhere(linked: LinkedLine, found: ProviderTask): Promise<void> {
    await this.restoreAndSync(linked, found);
  }

  /** The mark comes off first, so nothing of it can be taken for an edit made in the provider. */
  private async restoreAndSync(linked: LinkedLine, remoteTask: ProviderTask): Promise<void> {
    const { line, link } = linked;
    const restored = await this.orphanHousekeeping.restore(remoteTask, link.blockId, line.pass.outcome);

    await this.linkedLineSync.syncEveryField(linked, restored);
  }
}

/** A copied line is left out: its block id, and so the link, belongs to the line it was copied from. */
function openLinksBelow({ pass, lineNumber }: LineUnderSync, links: TaskLinkStore): TaskLink[] {
  const { endLineExclusive } = subtreeSpan(pass.lines, lineNumber, pass.indentation);
  const found: TaskLink[] = [];

  for (const [blockId, position] of pass.lineNumberByBlockId) {
    const link = links.get(blockId);
    const isBelow = position > lineNumber && position < endLineExclusive;
    const isOwnLine = (link?.lastKnownFilePath ?? pass.path) === pass.path;
    const task = parseTaskLine(pass.lines[position]);

    if (link !== undefined && isBelow && isOwnLine && task !== undefined && !isDone(task)) {
      found.push(link);
    }
  }

  return found;
}
