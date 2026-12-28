import { recurrenceNotice } from '../../recurrence-notice';
import { ProviderTask } from '../../task-provider';
import { TaskFieldFormat } from '../../tasks-plugin/tasks-fields';
import { Indentation } from '../task-format/indentation';
import { BlockEdit, LineEdit, LineGuard, NoteEdits, StructuralEdit } from '../note-access/note-edits';
import { ResolvedProject } from '../sync-run/project-resolver';
import { SyncOutcome, emptyOutcome } from '../sync-run/sync-outcome';
import { indexTasksByEmbeddedBlockId, indexTasksById } from './task-index';
import {
  ParsedTaskLine,
  TrailingFieldsFinder,
  collectBlockIds,
  formatTaskLine,
  parseTaskLine,
} from '../task-format/task-line';
import {
  DescriptionBlock,
  DescriptionContent,
  leadingWhitespace,
  readDescriptionBlock,
  renderDescriptionBlock,
} from '../task-format/task-description';
import { TaskLink, TaskLinkStore } from '../sync-state/task-links';
import { nearestAncestorLineNumbers, taskLineNumbers } from '../task-format/task-tree';

/** A local task line whose remote parent was found to live in a different in-scope file. */
export interface PendingRelocation {
  readonly blockId: string;
  readonly sourcePath: string;
  readonly targetPath: string;
  readonly newParentBlockId: string;
}

export interface SyncPass {
  readonly lines: readonly string[];
  readonly path: string;
  /** This run's one indentation rule, so no two readers of the note can count its levels differently. */
  readonly indentation: Indentation;
  /** Where the fields another plugin keeps at the end of a task line start, read for this run. */
  readonly findTrailingFields: TrailingFieldsFinder;
  /** How the Tasks plugin's fields are written, or nothing while it is off and they are not synced. */
  readonly fieldFormat: TaskFieldFormat | undefined;
  readonly projectId: string;
  /** What the task manager is called wherever this pass names it, in the log or in the note. */
  readonly providerName: string;
  readonly remoteTasks: ReadonlyMap<string, ProviderTask>;
  readonly remoteTasksByBlockId: ReadonlyMap<string, ProviderTask>;
  readonly takenBlockIds: Set<string>;
  readonly localModifiedAt: number;
  /** Each task line's nearest ancestor task line, fixed for the pass since it reads original content. */
  readonly parentLineNumbers: ReadonlyMap<number, number>;
  /** Which lines are tasks rather than description text, fixed for the pass like parentLineNumbers. */
  readonly taskLineNumbers: ReadonlySet<number>;
  /**
   * The block id each task line is using this pass, recorded as it becomes known so a child
   * processed later in the same top-down pass can resolve its parent's identity even when that
   * parent's block id was only just minted and hasn't been written into the note yet.
   */
  readonly blockIdByLineNumber: Map<number, string>;
  /** Every block id currently anchoring a task line in the note, fixed for the pass like
   *  parentLineNumbers. Where one id anchors two lines, the first is the one it belongs to. */
  readonly lineNumberByBlockId: ReadonlyMap<string, number>;
  /**
   * Each edited task line's latest form, so a field pulled after another builds on it rather than on
   * the line as the pass read it, which would silently undo the earlier pull.
   */
  readonly editedTasks: Map<number, ParsedTaskLine>;
  /** Each edited description's latest form, for the same reason. */
  readonly editedDescriptions: Map<number, EditedDescription>;
  /**
   * The task lines to take out, applied last and from the top down: a parent's description has to be
   * told from what stands below its sub-tasks before any of those are gone.
   */
  readonly removedLineNumbers: Set<number>;
  /** The sub-tasks deleted along with a parent that is created again, which need no grace period. */
  readonly lostWithParent: Set<string>;
  readonly structure: StructuralEdit[];
  /** A remote reparent onto a parent living in another in-scope file, queued for `CrossFileParentSync`. */
  readonly pendingParentRelocations: PendingRelocation[];
  readonly outcome: SyncOutcome;
}

export interface LineUnderSync {
  readonly pass: SyncPass;
  readonly lineNumber: number;
  readonly original: string;
  readonly task: ParsedTaskLine;
}

export interface LinkedLine {
  readonly line: LineUnderSync;
  readonly link: TaskLink;
}

/** A description as the pass read it, and what it is to say instead. */
export interface EditedDescription {
  readonly block: DescriptionBlock;
  readonly content: DescriptionContent;
}

/** What holds for every note of a run: how its lines are read, and what the task manager is called. */
export interface RunSettings {
  readonly providerName: string;
  /** Resolved once, so one run cannot count two lines of the same note by two different rules. */
  readonly indentation: Indentation;
  readonly findTrailingFields: TrailingFieldsFinder;
  /** Nothing while the Tasks plugin is off. */
  readonly fieldFormat: TaskFieldFormat | undefined;
}

export interface NoteSnapshot {
  readonly content: string;
  readonly modifiedAt: number;
}

export function createSyncPass(
  project: ResolvedProject,
  note: NoteSnapshot,
  path: string,
  settings: RunSettings,
): SyncPass {
  const { providerName, indentation, findTrailingFields, fieldFormat } = settings;
  const lines = note.content.split('\n');
  const taskLines = taskLineNumbers(lines, indentation);

  return {
    lines,
    path,
    indentation,
    findTrailingFields,
    fieldFormat,
    projectId: project.id,
    providerName,
    remoteTasks: indexTasksById(project.tasks),
    remoteTasksByBlockId: indexTasksByEmbeddedBlockId(project.tasks),
    takenBlockIds: collectBlockIds(lines),
    localModifiedAt: note.modifiedAt,
    parentLineNumbers: nearestAncestorLineNumbers(lines, indentation),
    taskLineNumbers: taskLines,
    blockIdByLineNumber: new Map(),
    lineNumberByBlockId: lineNumberByBlockId(lines, taskLines),
    editedTasks: new Map(),
    editedDescriptions: new Map(),
    removedLineNumbers: new Set(),
    lostWithParent: new Set(),
    structure: [],
    pendingParentRelocations: [],
    outcome: emptyOutcome(project.resolution),
  };
}

/**
 * Every block id anchoring a task line this run counts as found, plus every one minted this pass,
 * whose line may not be written yet. One carried only by description text is left out: its task
 * has no line. So is one whose line fails the tag filter — that line is out of scope exactly as if
 * it stood in no scanned note at all, which is what puts its task on the out-of-scope lifecycle.
 */
export function anchoredBlockIds(pass: SyncPass, isTagInScope: (task: ParsedTaskLine) => boolean): string[] {
  const inNote = collectBlockIds(pass.lines);

  return [...pass.takenBlockIds].filter((blockId) => {
    const lineNumber = pass.lineNumberByBlockId.get(blockId);

    return lineNumber === undefined ? !inNote.has(blockId) : anchorsLineInScope(pass, lineNumber, isTagInScope);
  });
}

export function collectedEdits(pass: SyncPass): NoteEdits {
  return {
    replacements: taskLineReplacements(pass),
    removals: [],
    blocks: descriptionReplacements(pass),
    structure: [...pass.structure, ...taskRemovals(pass)],
  };
}

/** An earlier field may have just rewritten the link; the next must merge onto it, not revert it. */
export function withLatestLink(linked: LinkedLine, links: TaskLinkStore): LinkedLine {
  return { line: linked.line, link: links.get(linked.link.blockId) ?? linked.link };
}

/** Revises whatever this pass already changed on the line, so every field pulled onto it lands. */
export function recordTaskEdit(line: LineUnderSync, revise: (task: ParsedTaskLine) => ParsedTaskLine): void {
  const { pass, lineNumber } = line;

  pass.editedTasks.set(lineNumber, revise(latestTask(line)));
}

/** A task line as this pass's edits leave it so far. */
export function latestTask(line: LineUnderSync): ParsedTaskLine {
  return line.pass.editedTasks.get(line.lineNumber) ?? line.task;
}

export function recordRemoval(line: LineUnderSync): void {
  line.pass.removedLineNumbers.add(line.lineNumber);
}

/** Revises whatever this pass already changed in the description, so every part of it lands. */
export function recordDescriptionEdit(line: LineUnderSync, block: DescriptionBlock, change: Partial<DescriptionContent>): void {
  const { pass, lineNumber } = line;
  const content = pass.editedDescriptions.get(lineNumber)?.content ?? block;

  pass.editedDescriptions.set(lineNumber, { block, content: { ...content, ...change } });
}

/** Lands directly above and below a task line, wherever the pass's other edits put it. */
export function recordInsertBeside(line: LineUnderSync, before: readonly string[], after: readonly string[]): void {
  line.pass.structure.push({ kind: 'insert-beside', anchor: guardAt(line.pass, line.lineNumber), before, after });
}

/** Lands after everything nested under the anchor once the pass's other edits are in, whatever they added. */
export function recordInsertUnder(pass: SyncPass, anchorLineNumber: number, lines: readonly string[]): void {
  if (lines.length > 0) {
    pass.structure.push({ kind: 'insert-under', anchor: guardAt(pass, anchorLineNumber), lines });
  }
}

export function recordMoveUnder(line: LineUnderSync, newParentLineNumber: number): void {
  const { pass } = line;

  pass.structure.push({
    kind: 'move-under',
    task: guardAt(pass, line.lineNumber),
    newParent: guardAt(pass, newParentLineNumber),
  });
}

export function recordReindent(line: LineUnderSync, indent: string): void {
  line.pass.structure.push({ kind: 'reindent', task: guardAt(line.pass, line.lineNumber), indent });
}

/** Queues a relocation for `CrossFileParentSync` instead of touching this pass's own edits directly:
 *  the target file may not have been read yet, so nothing here is safe to apply until every file's
 *  own pass has committed its normal edits. */
export function recordPendingRelocation(line: LineUnderSync, newParentBlockId: string, targetPath: string): void {
  const { pass, task } = line;

  if (task.blockId === undefined) {
    return;
  }

  pass.pendingParentRelocations.push({
    blockId: task.blockId,
    sourcePath: pass.path,
    targetPath,
    newParentBlockId,
  });
}

/** The line a task is nested under once this pass is done: one being removed leaves its place to its own parent. */
export function localParentLineNumber(pass: SyncPass, lineNumber: number): number | undefined {
  const parent = pass.parentLineNumbers.get(lineNumber);

  return parent !== undefined && pass.removedLineNumbers.has(parent) ? localParentLineNumber(pass, parent) : parent;
}

/**
 * The block id of a line's nearest ancestor task line, or undefined for a top-level line or one
 * whose ancestor has no block id of its own yet (an empty-titled line, or one not synced at all).
 */
export function localParentBlockId(pass: SyncPass, lineNumber: number): string | undefined {
  const parentLineNumber = localParentLineNumber(pass, lineNumber);

  return parentLineNumber === undefined ? undefined : pass.blockIdByLineNumber.get(parentLineNumber);
}

function anchorsLineInScope(
  pass: SyncPass,
  lineNumber: number,
  isTagInScope: (task: ParsedTaskLine) => boolean,
): boolean {
  const task = parseTaskLine(pass.lines[lineNumber], pass.findTrailingFields);

  return task !== undefined && isTagInScope(task);
}

function taskLineReplacements(pass: SyncPass): LineEdit[] {
  return [...pass.editedTasks]
    .map(([lineNumber, task]) => ({ ...guardAt(pass, lineNumber), replacement: formatTaskLine(task) }))
    .filter((edit) => edit.replacement !== edit.expected);
}

function taskRemovals(pass: SyncPass): StructuralEdit[] {
  return [...pass.removedLineNumbers].map((lineNumber) => {
    const { startLine, lineCount } = readDescriptionBlock(pass.lines, lineNumber, pass.indentation);
    const description = Array.from({ length: lineCount }, (_, offset) => guardAt(pass, startLine + offset));

    return { kind: 'remove-task', task: guardAt(pass, lineNumber), description };
  });
}

function descriptionReplacements(pass: SyncPass): BlockEdit[] {
  return [...pass.editedDescriptions].map(([taskLineNumber, { block, content }]) => ({
    taskLineNumber,
    expectedTaskLine: pass.lines[taskLineNumber],
    startLine: block.startLine,
    lineCount: block.lineCount,
    replacementLines: renderDescriptionBlock(
      leadingWhitespace(pass.lines[taskLineNumber]),
      content.text,
      unreadableRecurrenceNotice(pass, content.notedRecurrence),
    ),
  }));
}

function unreadableRecurrenceNotice(pass: SyncPass, recurrence: string | undefined): string | undefined {
  const reason = `it could not read the rule set in ${pass.providerName}`;

  return recurrence === undefined ? undefined : recurrenceNotice(reason, recurrence);
}

function guardAt(pass: SyncPass, lineNumber: number): LineGuard {
  return { lineNumber, expected: pass.lines[lineNumber] };
}

function lineNumberByBlockId(lines: readonly string[], taskLines: ReadonlySet<number>): ReadonlyMap<string, number> {
  const found = new Map<string, number>();

  for (const lineNumber of taskLines) {
    const blockId = parseTaskLine(lines[lineNumber])?.blockId;

    if (blockId !== undefined && !found.has(blockId)) {
      found.set(blockId, lineNumber);
    }
  }

  return found;
}
