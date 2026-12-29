import { Logger } from '../../../utils/logger';
import { ProviderTask, TaskProvider } from '../../task-provider';
import { GracePeriod } from '../sync-state/grace-period';
import { ResolvedProject } from '../sync-run/project-resolver';
import { OrphanHousekeeping } from '../orphans/orphan-housekeeping';
import { TaskRemovals, removeTaskKeepingChildren } from '../orphans/reparent-children';
import { SyncOutcome, emptyOutcome } from '../sync-run/sync-outcome';
import { indexTasksById } from './task-index';
import { TaskLink, TaskLinkStore, isKnownCompleted, linkIds } from '../sync-state/task-links';

const logger = new Logger('Mirror Tasks:Sync');

export interface MissingLineSyncDependencies {
  readonly provider: TaskProvider;
  readonly links: TaskLinkStore;
  readonly grace: GracePeriod;
  /** Whether a block id still anchors a task line in a non-ignored vault file outside this run's scope. */
  readonly existsOutsideIgnoredFiles: (blockId: string) => Promise<boolean>;
  readonly orphanHousekeeping: OrphanHousekeeping;
}

export interface MissingLineRunContext extends TaskRemovals {
  readonly project: ResolvedProject;
  /** Every block id anchoring a task line in any file scanned this run, across every file. */
  readonly takenBlockIds: ReadonlySet<string>;
  /** The tasks the user chose to have deleted, which the orphan housekeeping does. */
  readonly approvedTaskIds: ReadonlySet<string>;
}

interface MissingLineSweep extends MissingLineRunContext {
  readonly remoteTasks: ReadonlyMap<string, ProviderTask>;
  readonly outcome: SyncOutcome;
}

/**
 * Walks every stored link, not any file's lines: a deleted line is exactly one no scanned file
 * still has. Runs once per whole run rather than once per file, since a link's block id may have
 * moved to a different file within the same scope without ever truly vanishing.
 */
export class MissingLineSync {
  private readonly provider: TaskProvider;
  private readonly links: TaskLinkStore;
  private readonly grace: GracePeriod;
  private readonly existsOutsideIgnoredFiles: (blockId: string) => Promise<boolean>;
  private readonly orphanHousekeeping: OrphanHousekeeping;

  constructor(dependencies: MissingLineSyncDependencies) {
    this.provider = dependencies.provider;
    this.links = dependencies.links;
    this.grace = dependencies.grace;
    this.existsOutsideIgnoredFiles = dependencies.existsOutsideIgnoredFiles;
    this.orphanHousekeeping = dependencies.orphanHousekeeping;
  }

  async run(context: MissingLineRunContext): Promise<SyncOutcome> {
    const sweep: MissingLineSweep = {
      ...context,
      remoteTasks: indexTasksById(context.project.tasks),
      outcome: emptyOutcome(context.project.resolution),
    };

    for (const link of [...this.links.values()]) {
      await this.sweepLink(sweep, link);
    }

    this.grace.sweep();
    return sweep.outcome;
  }

  private async sweepLink(sweep: MissingLineSweep, link: TaskLink): Promise<void> {
    if (sweep.takenBlockIds.has(link.blockId)) {
      return;
    }

    if (isKnownCompleted(link)) {
      await this.leaveCompletedTask(sweep, link);
      return;
    }

    if (this.grace.isPending(link.blockId)) {
      logger.debug('Line missing from every scanned note; waiting out the grace period', linkIds(link));
      return;
    }

    await this.resolve(sweep, link);
  }

  /**
   * A completed task is never deleted here, and one reopened since is left to orphan housekeeping. Only
   * one that was marked while it was reopened, and is missing from the list again, costs a lookup: if it
   * was completed again, its mark announces a deletion that no longer happens.
   */
  private async leaveCompletedTask(sweep: MissingLineSweep, link: TaskLink): Promise<void> {
    if (!sweep.remoteTasks.has(link.providerTaskId) && this.orphanHousekeeping.isMarked(link.providerTaskId)) {
      await this.resolveAgainstAbsentTask(sweep, link);
      return;
    }

    logger.debug('Line gone, but its task was completed; left alone', linkIds(link));
  }

  /**
   * A vanished line says nothing about the task, so the task is checked rather than assumed gone. One
   * still active is removed whatever was edited in it meanwhile: deleting the line settles it.
   */
  private async resolve(sweep: MissingLineSweep, link: TaskLink): Promise<void> {
    if (!sweep.remoteTasks.has(link.providerTaskId)) {
      await this.resolveAgainstAbsentTask(sweep, link);
      return;
    }

    if (sweep.approvedTaskIds.has(link.providerTaskId)) {
      return;
    }

    // Still anchored outside the configured scope: orphan housekeeping flags and removes it on its own
    // timing, the same way re-entering scope resolves an orphan.
    if (await this.existsOutsideIgnoredFiles(link.blockId)) {
      logger.debug('Line moved out of scope; left to orphan housekeeping', linkIds(link));
      return;
    }

    await this.removeTask(sweep, link);
  }

  /** A task completed or moved to another project is kept, and only the completed one loses its mark. */
  private async resolveAgainstAbsentTask(sweep: MissingLineSweep, link: TaskLink): Promise<void> {
    const found = await this.provider.getTask(link.providerTaskId);

    if (found === undefined) {
      logger.debug('Line and task are both gone; dropping the link', linkIds(link));
      this.links.delete(link.blockId);
      return;
    }

    if (found.isCompleted) {
      await this.orphanHousekeeping.restore(found, link.blockId, sweep.outcome);
      this.links.set({ ...link, completedWithoutLine: true });
      logger.debug('Line gone, and its task turned out to be completed; left alone', linkIds(link));
      return;
    }

    logger.debug('Line gone while its task is still active elsewhere; left alone', linkIds(link));
  }

  private async removeTask(sweep: MissingLineSweep, link: TaskLink): Promise<void> {
    await removeTaskKeepingChildren(this.provider, sweep, link.providerTaskId);
    this.links.delete(link.blockId);
    sweep.outcome.removedTask += 1;
    logger.info('Deleted the task of a line that is gone from every note', linkIds(link));
  }
}
