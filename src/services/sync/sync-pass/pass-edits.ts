import { recurrenceNotice } from '../../recurrence-notice';
import { BlockEdit, LineEdit, LineGuard, NoteEdits, StructuralEdit } from '../note-access/note-edits';
import {
  DescriptionBlock,
  DescriptionContent,
  leadingWhitespace,
  readDescriptionBlock,
  renderDescriptionBlock,
} from '../task-format/task-description';
import { ParsedTaskLine, formatTaskLine } from '../task-format/task-line';
import { LineUnderSync, SyncPass } from './sync-pass';

export function collectedEdits(pass: SyncPass): NoteEdits {
  return {
    replacements: taskLineReplacements(pass),
    removals: [],
    blocks: descriptionReplacements(pass),
    structure: [...pass.structure, ...taskRemovals(pass)],
  };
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
