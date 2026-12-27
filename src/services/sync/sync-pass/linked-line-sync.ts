import { Logger } from '../../../utils/logger';
import { taskFieldsOf, withTaskField, withoutCancelledDate } from '../../tasks-plugin/task-line-fields';
import { TaskLineCompleter } from '../../tasks-plugin/task-line-completer';
import { ProviderTask, TaskProvider } from '../../task-provider';
import { FieldChange, syncField } from './field-sync';
import { NextOccurrence } from './next-occurrence';
import { ParentSync } from './parent-sync';
import { LinkedLine, recordDescriptionEdit, latestTask, recordTaskEdit, withLatestLink } from './sync-pass';
import { TasksFieldSync } from './tasks-field-sync';
import { canonicalTags, sameTagSet } from './tag-set';
import { DescriptionBlock, readDescriptionBlock } from '../task-format/task-description';
import { composeRemoteDescription, extractUserDescription } from '../task-format/task-footer';
import { ParsedTaskLine, isDone, isRepresentableAsTag, withTags, withTitle } from '../task-format/task-line';
import { TaskLinkStore, linkIds } from '../sync-state/task-links';

const logger = new Logger('Mirror Tasks:Sync');

export interface LinkedLineSyncDependencies {
  readonly provider: TaskProvider;
  readonly links: TaskLinkStore;
  readonly locateParentFile: (blockId: string) => Promise<string | undefined>;
  readonly completeTaskLine: TaskLineCompleter;
}

export class LinkedLineSync {
  private readonly provider: TaskProvider;
  private readonly links: TaskLinkStore;
  private readonly parentSync: ParentSync;
  private readonly tasksFieldSync: TasksFieldSync;

  private readonly nextOccurrence: NextOccurrence;

  constructor({ provider, links, locateParentFile, completeTaskLine }: LinkedLineSyncDependencies) {
    this.provider = provider;
    this.links = links;
    this.parentSync = new ParentSync(provider, links, locateParentFile);
    this.nextOccurrence = new NextOccurrence(links, completeTaskLine);
    this.tasksFieldSync = new TasksFieldSync(provider, links);
  }

  async syncEveryField(linked: LinkedLine, remoteTask: ProviderTask): Promise<void> {
    const { fieldFormat } = linked.line.pass;

    await this.syncTitle(linked, remoteTask);

    if (fieldFormat !== undefined) {
      await this.tasksFieldSync.sync(withLatestLink(linked, this.links), remoteTask, fieldFormat);
    }

    await this.syncDescription(withLatestLink(linked, this.links), remoteTask);
    await this.syncTags(withLatestLink(linked, this.links), remoteTask);
    // After every value the line carries, since a line for the next occurrence is copied from it.
    await this.syncCompletion(withLatestLink(linked, this.links), remoteTask);

    // Completing the line may have removed it, and with it the link.
    if (this.links.get(linked.link.blockId) !== undefined) {
      await this.parentSync.sync(withLatestLink(linked, this.links), remoteTask);
    }
  }

  /**
   * Whether the line says anything else than what both sides last agreed on, judged by the comparisons
   * the sync itself makes, so what only looks different, such as high for highest, is no change. Its
   * place below another task does not count.
   */
  hasLocalEdit(linked: LinkedLine): boolean {
    const { line, link } = linked;
    const { task, pass } = line;
    const description = readDescriptionBlock(pass.lines, line.lineNumber, pass.indentation).text;

    return (
      task.title !== link.lastSyncedTitle ||
      isDone(task) !== (link.lastSyncedDone ?? false) ||
      !this.storedAlike(description, link.lastSyncedDescription ?? '', link.blockId) ||
      !sameTagSet(task.tags, link.lastSyncedTags ?? []) ||
      (pass.fieldFormat !== undefined && this.tasksFieldSync.hasLocalEdit(linked))
    );
  }

  private async syncCompletion(linked: LinkedLine, remoteTask: ProviderTask): Promise<void> {
    const { line, link } = linked;
    const localDone = isDone(line.task);

    await syncField(line, {
      field: 'completion',
      local: localDone,
      remote: remoteTask.isCompleted,
      lastSynced: link.lastSyncedDone ?? false,
      remoteUpdatedAt: remoteTask.updatedAt,
      settle: () => this.links.set({ ...link, lastSyncedDone: remoteTask.isCompleted }),
      push: () =>
        localDone && recursOnlyInProvider(linked, remoteTask)
          ? this.completeOccurrence(linked)
          : this.pushDone(linked, localDone),
      pull: () => this.pullDone(linked, remoteTask),
    });
  }

  private async syncTitle(linked: LinkedLine, remoteTask: ProviderTask): Promise<void> {
    const { link } = linked;
    // An empty remote title never counts as a change: it would blank the line rather than rename it.
    const remote = remoteTask.title.length > 0 ? remoteTask.title : link.lastSyncedTitle;

    await syncField(linked.line, {
      field: 'title',
      local: linked.line.task.title,
      remote,
      lastSynced: link.lastSyncedTitle,
      remoteUpdatedAt: remoteTask.updatedAt,
      settle: () => this.links.set({ ...link, lastSyncedTitle: remote }),
      push: () => this.pushTitle(linked),
      pull: () => this.pullTitle(linked, remote),
    });
  }

  private async syncDescription(linked: LinkedLine, remoteTask: ProviderTask): Promise<void> {
    const { line, link } = linked;
    const localBlock = readDescriptionBlock(line.pass.lines, line.lineNumber, line.pass.indentation);
    const remote = extractUserDescription(remoteTask.description);

    await syncField(line, {
      field: 'description',
      local: localBlock.text,
      remote,
      lastSynced: link.lastSyncedDescription ?? '',
      remoteUpdatedAt: remoteTask.updatedAt,
      equals: (left, right) => this.storedAlike(left, right, link.blockId),
      settle: () => this.links.set({ ...link, lastSyncedDescription: remote }),
      push: () => this.pushDescription(linked, localBlock.text),
      pull: () => this.pullDescription(linked, localBlock, remote),
    });
  }

  /**
   * Two description texts are the same when the provider would store them the same, so a difference
   * the provider cannot keep — Todoist strips the whole string — is never misread as a remote edit
   * and pulled into the note. The whole composed description is compared rather than the bare text,
   * because where the user's text sits inside it decides which of its ends is at risk at all.
   */
  private storedAlike(left: string, right: string, blockId: string): boolean {
    const stored = (text: string): string => this.asStored(composeRemoteDescription(text, blockId));

    return stored(left) === stored(right);
  }

  /** A provider that declares nothing stores what it is given (architecture-rules.md #39). */
  private asStored(description: string): string {
    return this.provider.storedDescription?.(description) ?? description;
  }

  /** A label no `#tag` could express is dropped before comparing, so it is left alone every pass. */
  private async syncTags(linked: LinkedLine, remoteTask: ProviderTask): Promise<void> {
    const { line, link } = linked;
    const local = line.task.tags;
    const remote = remoteTask.labels.filter(isRepresentableAsTag);
    const unsyncable = remoteTask.labels.filter((label) => !isRepresentableAsTag(label));

    const change: FieldChange<readonly string[]> = {
      field: 'tags',
      local,
      remote,
      lastSynced: link.lastSyncedTags ?? [],
      remoteUpdatedAt: remoteTask.updatedAt,
      equals: sameTagSet,
      settle: () => this.links.set({ ...link, lastSyncedTags: canonicalTags(remote) }),
      push: () => this.pushTags(linked, local, unsyncable),
      pull: () => this.pullTags(linked, remote),
    };

    await syncField(line, change);
  }

  private async pushTitle(linked: LinkedLine): Promise<void> {
    const { line, link } = linked;

    await this.provider.updateTaskTitle(link.providerTaskId, line.task.title);
    this.links.set({ ...link, lastSyncedTitle: line.task.title });
    line.pass.outcome.pushed += 1;
  }

  private pullTitle(linked: LinkedLine, title: string): void {
    const { line, link } = linked;

    this.links.set({ ...link, lastSyncedTitle: title });
    recordTaskEdit(line, (task) => withTitle(task, title));
    line.pass.outcome.pulled += 1;
  }

  private async pushDone(linked: LinkedLine, done: boolean): Promise<void> {
    const { line, link } = linked;

    await (done ? this.complete(linked) : this.provider.reopenTask(link.providerTaskId));
    this.links.set({ ...link, lastSyncedDone: done });
    line.pass.outcome.pushed += 1;
  }

  /**
   * With the Tasks plugin, a completed recurring line is done for good: the next occurrence is a line
   * of its own, which becomes a task of its own. The completion date can only be sent along with it,
   * so changing it later has no effect in the provider.
   */
  private async complete({ line, link }: LinkedLine): Promise<void> {
    await (line.pass.fieldFormat === undefined
      ? this.provider.completeTask(link.providerTaskId)
      : this.provider.completeTask(link.providerTaskId, { date: taskFieldsOf(line.task).completionDate }));
  }

  /**
   * No line follows for the next occurrence of a series only the provider knows, so its task is moved
   * on instead and the line opened again. The completion is remembered before the task is read again:
   * should that fail, the next pass pulls the open task rather than completing another occurrence.
   */
  private async completeOccurrence(linked: LinkedLine): Promise<void> {
    const { line, link } = linked;

    await this.provider.completeTask(link.providerTaskId);
    this.links.set({ ...link, lastSyncedDone: true });
    line.pass.outcome.pushed += 1;

    const next = await this.provider.getTask(link.providerTaskId);

    if (next === undefined || next.isCompleted) {
      logger.debug('Completed the last occurrence of a task only the task manager repeats', linkIds(link));
      return;
    }

    logger.debug('Moved a task only the task manager repeats to its next date', linkIds(link));
    this.pullDone(withLatestLink(linked, this.links), next);
    this.tasksFieldSync.pullNextDueDate(withLatestLink(linked, this.links), next.dueDate);
  }

  private pullDone(linked: LinkedLine, remoteTask: ProviderTask): void {
    const { line, link } = linked;
    const { fieldFormat } = line.pass;
    const { isCompleted, completionDate } = remoteTask;

    this.links.set({ ...link, lastSyncedDone: isCompleted });
    line.pass.outcome.pulled += 1;

    if (fieldFormat === undefined) {
      recordTaskEdit(line, (task) => ({ ...task, checkbox: isCompleted ? 'x' : ' ' }));
      return;
    }

    if (!isCompleted) {
      recordTaskEdit(line, (task) => ({ ...task, checkbox: ' ' }));
      recordTaskEdit(line, (task) => withTaskField(withoutCancelledDate(task), 'completion', undefined, fieldFormat));
      return;
    }

    const isCompletedAlready =
      recursOnlyInNote(latestTask(line), remoteTask) &&
      this.nextOccurrence.completeLine(linked, completionDate, fieldFormat);

    if (!isCompletedAlready) {
      recordTaskEdit(line, (task) => withTaskField({ ...task, checkbox: 'x' }, 'completion', completionDate, fieldFormat));
    }
  }

  private async pushDescription(linked: LinkedLine, text: string): Promise<void> {
    const { line, link } = linked;

    await this.provider.updateTaskDescription(link.providerTaskId, composeRemoteDescription(text, link.blockId));
    this.links.set({ ...link, lastSyncedDescription: text });
    line.pass.outcome.pushed += 1;
  }

  private pullDescription(linked: LinkedLine, currentBlock: DescriptionBlock, text: string): void {
    const { line, link } = linked;

    this.links.set({ ...link, lastSyncedDescription: text });
    recordDescriptionEdit(line, currentBlock, { text });
    line.pass.outcome.pulled += 1;
  }

  /** The provider replaces the whole label list, so labels this plugin never synced are sent back too. */
  private async pushTags(
    linked: LinkedLine,
    tags: readonly string[],
    unsyncableLabels: readonly string[],
  ): Promise<void> {
    const { line, link } = linked;

    await this.provider.updateTaskLabels(link.providerTaskId, [...tags, ...unsyncableLabels]);
    this.links.set({ ...link, lastSyncedTags: canonicalTags(tags) });
    line.pass.outcome.pushed += 1;
  }

  private pullTags(linked: LinkedLine, tags: readonly string[]): void {
    const { line, link } = linked;

    this.links.set({ ...link, lastSyncedTags: canonicalTags(tags) });
    recordTaskEdit(line, (task) => withTags(task, tags));
    line.pass.outcome.pulled += 1;
  }
}

/**
 * Whether the task still recurs, its schedule already synced, by a rule its line did not have when the
 * pass read it. One pulled in this same pass does not count: the Tasks plugin knew no rule when the
 * line was completed, so it wrote no next occurrence.
 */
function recursOnlyInProvider({ line, link }: LinkedLine, remoteTask: ProviderTask): boolean {
  const recursInProvider = link.lastSyncedRecurrence !== undefined || remoteTask.unsupportedRecurrence !== undefined;

  return line.pass.fieldFormat !== undefined && recursInProvider && taskFieldsOf(line.task).recurrence === undefined;
}

/** The mirror of `recursOnlyInProvider`: completing the task there added no next occurrence anywhere. */
function recursOnlyInNote(task: ParsedTaskLine, remoteTask: ProviderTask): boolean {
  const recursInProvider = remoteTask.recurrence !== undefined || remoteTask.unsupportedRecurrence !== undefined;

  return !recursInProvider && taskFieldsOf(task).recurrence !== undefined;
}
