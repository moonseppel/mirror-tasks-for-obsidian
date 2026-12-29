import { TASK_PRIORITIES, TaskPriority } from '../../task-provider';
import { isBoolean, isNonEmptyString, isRecord, isString, isStringArray } from '../../../utils/type-guards';
import { warnAboutUnreadableEntries } from '../../../utils/unreadable-entries';

/**
 * Ties one Obsidian block id to one provider task, plus what both sides last agreed on for each
 * synced field. Fields added after a link may already exist are optional, both because a link
 * loaded from an older data.json never had them and because "unknown" is itself a safe default:
 * it just means the next pass treats that field as freshly changed on whichever side set it.
 */
export interface TaskLink {
  blockId: string;
  providerTaskId: string;
  lastSyncedTitle: string;
  lastSyncedDone?: boolean;
  /**
   * The task was found completed while its line was gone. Kept apart from `lastSyncedDone`, which would
   * have an unchecked line that comes back look as if the user had just unchecked it.
   */
  completedWithoutLine?: boolean;
  lastSyncedDescription?: string;
  lastSyncedTags?: readonly string[];
  /** The block id of the parent task both sides last agreed on, or undefined for top-level. */
  lastSyncedParentBlockId?: string;
  lastSyncedPriority?: TaskPriority;
  lastSyncedDueDate?: string;
  /** Undefined as well while either side has a rule the other cannot express. */
  lastSyncedRecurrence?: string;
  /** The path of the file this block id was last found anchored in, across any pass. */
  lastKnownFilePath?: string;
}

/** Both ids of a linked parent, or neither while the parent is not linked yet. */
export interface LinkedParent {
  readonly blockId?: string;
  readonly providerTaskId?: string;
}

/** How a task is named in the debug log: by its ids alone, never by anything the task says. */
export interface LinkIds {
  readonly blockId: string;
  readonly taskId: string;
}

export class TaskLinkStore {
  private readonly byBlockId: Map<string, TaskLink>;

  constructor(links: readonly TaskLink[] = []) {
    this.byBlockId = new Map(links.map((link): [string, TaskLink] => [link.blockId, link]));
  }

  /**
   * Keeps this instance, so whatever already holds it sees the links that were just loaded.
   * Anything malformed is dropped rather than trusted: a bad link would duplicate a task.
   */
  replaceAll(stored: unknown): void {
    const links = toTaskLinks(stored);

    warnAboutUnreadableEntries('task links', stored, links.length);
    this.byBlockId.clear();

    for (const link of links) {
      this.byBlockId.set(link.blockId, link);
    }
  }

  get(blockId: string): TaskLink | undefined {
    return this.byBlockId.get(blockId);
  }

  set(link: TaskLink): void {
    this.byBlockId.set(link.blockId, link);
  }

  delete(blockId: string): void {
    this.byBlockId.delete(blockId);
  }

  /** A parent that is not linked yet counts as none, so its child is top-level until it is. */
  linkedParent(blockId: string | undefined): LinkedParent {
    const link = blockId === undefined ? undefined : this.byBlockId.get(blockId);

    return link === undefined ? {} : { blockId: link.blockId, providerTaskId: link.providerTaskId };
  }

  values(): IterableIterator<TaskLink> {
    return this.byBlockId.values();
  }

  get size(): number {
    return this.byBlockId.size;
  }

  /** Every block id a currently stored link says lives in the given file. */
  blockIdsIn(path: string): string[] {
    return [...this.byBlockId.values()]
      .filter((link) => link.lastKnownFilePath === path)
      .map((link) => link.blockId);
  }

  toStored(): TaskLink[] {
    return [...this.byBlockId.values()];
  }
}

/** Whether the task was completed when last seen, on both sides or while its line was gone. */
export function isKnownCompleted(link: TaskLink): boolean {
  return link.lastSyncedDone === true || link.completedWithoutLine === true;
}

export function linkIds(link: TaskLink): LinkIds {
  return { blockId: link.blockId, taskId: link.providerTaskId };
}

function toTaskLinks(stored: unknown): TaskLink[] {
  return Array.isArray(stored) ? stored.filter(isTaskLink) : [];
}

function isTaskPriority(value: unknown): value is TaskPriority {
  return TASK_PRIORITIES.some((priority) => priority === value);
}

type FieldCheck = (value: unknown) => boolean;

/** Typed by the link itself, so the build fails when a new field gets no check. */
const FIELD_CHECKS: Readonly<Record<keyof TaskLink, FieldCheck>> = {
  blockId: isNonEmptyString,
  providerTaskId: isNonEmptyString,
  lastSyncedTitle: isString,
  lastSyncedDone: optional(isBoolean),
  completedWithoutLine: optional(isBoolean),
  lastSyncedDescription: optional(isString),
  lastSyncedTags: optional(isStringArray),
  lastSyncedParentBlockId: optional(isNonEmptyString),
  lastSyncedPriority: optional(isTaskPriority),
  lastSyncedDueDate: optional(isNonEmptyString),
  lastSyncedRecurrence: optional(isNonEmptyString),
  lastKnownFilePath: optional(isNonEmptyString),
};

function optional(check: FieldCheck): FieldCheck {
  return (value) => value === undefined || check(value);
}

function isTaskLink(value: unknown): value is TaskLink {
  return isRecord(value) && Object.entries(FIELD_CHECKS).every(([field, check]) => check(value[field]));
}
