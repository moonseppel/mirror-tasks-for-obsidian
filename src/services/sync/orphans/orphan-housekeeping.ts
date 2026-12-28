import { Logger } from '../../../utils/logger';
import { ProviderTask, TaskProvider } from '../../task-provider';
import { carriesOrphanNotice, orphanNoticeDescription, stripOrphanNotice } from './orphan-notice';
import { OrphanTracker } from './orphan-tracker';
import { ResolvedProject } from '../sync-run/project-resolver';
import { TaskRemovals, removeTaskKeepingChildren } from './reparent-children';
import { sameTagSet } from '../sync-pass/tag-set';
import { SyncOutcome, emptyOutcome } from '../sync-run/sync-outcome';
import { composeRemoteDescription, extractUserDescription } from '../task-format/task-footer';
import { LinkIds, TaskLinkStore } from '../sync-state/task-links';

const logger = new Logger('Mirror Tasks:Sync');

/** How long a task stays orphaned before its description is flagged with a removal notice. */
const FLAG_AFTER_MS = 60 * 60_000;
/** How long a flagged orphan is given to be re-linked before it is actually removed. */
const REMOVAL_GRACE_MS = 2 * 24 * 60 * 60_000;

type AnchoredTask = ProviderTask & { readonly embeddedBlockId: string };

/** What one housekeeping run checks against. */
export interface HousekeepingContext extends TaskRemovals {
  readonly project: ResolvedProject;
  readonly scannedBlockIds: ReadonlySet<string>;
  /** The tag a marked task carries, empty for none. */
  readonly deletionTag: string;
  /** The tasks the user chose to have deleted now, as long as they are still up for deletion. */
  readonly approvedTaskIds: ReadonlySet<string>;
}

/** A task that will be deleted unless its line comes back. */
export interface PendingRemoval {
  readonly taskId: string;
  readonly title: string;
  /** Whether it carries the removal notice already. */
  readonly isMarked: boolean;
}

/** The moment a housekeeping run started, and what it has done so far. */
interface HousekeepingSweep extends HousekeepingContext {
  readonly now: number;
  readonly stillTracked: Set<string>;
  readonly outcome: SyncOutcome;
}

/**
 * A task is tracked on this same delayed-removal schedule for either of two reasons: its block id
 * carries no link that points back at it (orphaned), or its link is intact but the block id was
 * not found anywhere this run scanned (moved out of the configured scope — rule 31). Every task in
 * the project is checked regardless of reason, since re-linking or scope re-entry can resolve one
 * the note never mentions.
 */
export class OrphanHousekeeping {
  private readonly provider: TaskProvider;
  private readonly links: TaskLinkStore;
  private readonly orphans: OrphanTracker;

  constructor(provider: TaskProvider, links: TaskLinkStore, orphans: OrphanTracker) {
    this.provider = provider;
    this.links = links;
    this.orphans = orphans;
  }

  async run(context: HousekeepingContext): Promise<SyncOutcome> {
    const sweep: HousekeepingSweep = {
      ...context,
      now: Date.now(),
      stillTracked: new Set(),
      outcome: emptyOutcome(context.project.resolution),
    };

    for (const anchored of anchoredTasksIn(context.project.tasks)) {
      // The list was fetched before the run removed anything, so it still names what is gone by now.
      if (!context.removedTaskIds.has(anchored.id)) {
        await this.housekeep(anchored, sweep);
      }
    }

    this.keepTagsOfAbsentTasks(sweep);
    this.orphans.keepOnly(sweep.stillTracked);
    return sweep.outcome;
  }

  /** Which of the given tasks the last run left up for deletion. */
  pendingRemovals(tasks: readonly ProviderTask[]): PendingRemoval[] {
    return tasks
      .filter((task) => this.orphans.get(task.id) !== undefined)
      .map((task) => ({ taskId: task.id, title: task.title, isMarked: this.isMarked(task.id) }));
  }

  /**
   * Takes a mark off again, and answers the task as it reads afterwards. A line that is back is synced
   * against that, since the notice and the deletion tag would otherwise be taken for edits and pulled into
   * the note. The notice alone is enough to go by, as its record is lost once the task leaves the project's list.
   */
  async restore(task: ProviderTask, blockId: string, outcome: SyncOutcome): Promise<ProviderTask> {
    if (!this.isMarked(task.id) && !carriesOrphanNotice(task.description)) {
      return task;
    }

    const userText = stripOrphanNotice(extractUserDescription(task.description));
    const description = composeRemoteDescription(userText, blockId);

    await this.provider.updateTaskDescription(task.id, description);
    const labels = await this.takeOffDeletionTag(task);
    this.orphans.forget(task.id);
    outcome.unflaggedOrphans += 1;
    logger.debug('Un-flagged a task that is linked and in scope again', { blockId, taskId: task.id });

    return { ...task, description, labels };
  }

  private async takeOffDeletionTag(task: ProviderTask): Promise<readonly string[]> {
    const tag = this.orphans.get(task.id)?.deletionTag;

    if (tag === undefined || !task.labels.includes(tag)) {
      return task.labels;
    }

    const labels = task.labels.filter((label) => label !== tag);
    await this.provider.updateTaskLabels(task.id, labels);

    return labels;
  }

  private async housekeep(anchored: AnchoredTask, sweep: HousekeepingSweep): Promise<void> {
    if (this.isConfirmedInScope(anchored, sweep.scannedBlockIds)) {
      // Most were restored when their line was synced; what is left has a line that was not.
      if (this.isMarked(anchored.id)) {
        await this.restore(anchored, anchored.embeddedBlockId, sweep.outcome);
      }

      return;
    }

    if (this.orphans.get(anchored.id) === undefined) {
      logger.debug('Task has no link back to it or its line left scope; tracking it for removal', idsOf(anchored));
    }

    this.orphans.track(anchored.id, sweep.now);

    // A removed task is gone rather than merely pending removal, so only one still standing stays tracked.
    if (!(await this.removeIfDue(anchored, sweep))) {
      sweep.stillTracked.add(anchored.id);
      await this.flagIfDue(anchored, sweep);
      await this.syncDeletionTag(anchored, sweep.deletionTag);
    }
  }

  private isConfirmedInScope(anchored: AnchoredTask, scannedBlockIds: ReadonlySet<string>): boolean {
    return this.isLinkedBack(anchored) && scannedBlockIds.has(anchored.embeddedBlockId);
  }

  private isMarked(taskId: string): boolean {
    const record = this.orphans.get(taskId);

    return record?.removalDueAt !== undefined || record?.deletionTag !== undefined;
  }

  private isLinkedBack(anchored: AnchoredTask): boolean {
    return this.links.get(anchored.embeddedBlockId)?.providerTaskId === anchored.id;
  }

  /** Most orphans resolve themselves via a re-link a pass or two later, so flagging waits. */
  private async flagIfDue(anchored: AnchoredTask, sweep: HousekeepingSweep): Promise<void> {
    const record = this.orphans.get(anchored.id);

    if (record === undefined || record.removalDueAt !== undefined) {
      return;
    }

    if (sweep.now - record.firstSeenOrphanedAt < FLAG_AFTER_MS) {
      return;
    }

    const removalDueAt = sweep.now + REMOVAL_GRACE_MS;
    // A notice may be there already, its record lost along with the plugin's stored data.
    const userText = stripOrphanNotice(extractUserDescription(anchored.description));
    const notice = orphanNoticeDescription(anchored.embeddedBlockId, removalDueAt, userText);

    await this.provider.updateTaskDescription(anchored.id, notice);
    this.orphans.flag(anchored.id, removalDueAt);
    sweep.outcome.flaggedOrphans += 1;
    logger.debug('Flagged an orphaned task for removal', { ...idsOf(anchored), removalDueAt });
  }

  /**
   * Compared with what was recorded rather than with the task's labels, so a quiet run sends nothing
   * and a tag the user took off stays off. The provider replaces the whole list, so every other label
   * is sent back with it.
   */
  private async syncDeletionTag(anchored: AnchoredTask, configured: string): Promise<void> {
    const recorded = this.orphans.get(anchored.id)?.deletionTag;

    if (!this.isMarked(anchored.id) || (recorded ?? '') === configured) {
      return;
    }

    const others = anchored.labels.filter((label) => label !== recorded);
    const isAdded = configured.length > 0 && !others.includes(configured);
    const labels = isAdded ? [...others, configured] : others;

    if (!sameTagSet(labels, anchored.labels)) {
      await this.provider.updateTaskLabels(anchored.id, labels);
      logger.debug('Changed the deletion tag of a task marked for removal', idsOf(anchored));
    }

    this.orphans.recordDeletionTag(anchored.id, isAdded ? configured : undefined);
  }

  /**
   * A linked task completed or moved to another project is missing from the list, but its line may
   * still come back, and the tag has to be known then. Its removal starts over should it return itself.
   */
  private keepTagsOfAbsentTasks(sweep: HousekeepingSweep): void {
    const listed = new Set(sweep.project.tasks.map((task) => task.id));

    for (const { providerTaskId } of this.links.values()) {
      if (!listed.has(providerTaskId) && this.orphans.get(providerTaskId)?.deletionTag !== undefined) {
        this.orphans.unflag(providerTaskId);
        sweep.stillTracked.add(providerTaskId);
      }
    }
  }

  private async removeIfDue(anchored: AnchoredTask, sweep: HousekeepingSweep): Promise<boolean> {
    const removalDueAt = this.orphans.get(anchored.id)?.removalDueAt ?? Infinity;
    const isApproved = sweep.approvedTaskIds.has(anchored.id);

    if (!isApproved && sweep.now < removalDueAt) {
      return false;
    }

    await this.remove(anchored, sweep);
    sweep.outcome.removedOrphans += 1;
    logger.info(
      isApproved ? 'Deleted an orphaned task as chosen by the user' : 'Deleted an orphaned task once its removal date passed',
      idsOf(anchored),
    );

    return true;
  }

  /** The link goes with its task: left behind, it would have a returning line taken for one deleted in the provider. */
  private async remove(anchored: AnchoredTask, sweep: HousekeepingSweep): Promise<void> {
    await removeTaskKeepingChildren(this.provider, sweep, anchored.id);
    this.orphans.forget(anchored.id);

    if (this.isLinkedBack(anchored)) {
      this.links.delete(anchored.embeddedBlockId);
    }
  }
}

function* anchoredTasksIn(tasks: Iterable<ProviderTask>): Generator<AnchoredTask> {
  for (const task of tasks) {
    if (task.embeddedBlockId !== undefined) {
      yield { ...task, embeddedBlockId: task.embeddedBlockId };
    }
  }
}

function idsOf(anchored: AnchoredTask): LinkIds {
  return { blockId: anchored.embeddedBlockId, taskId: anchored.id };
}
