import { Logger } from '../../../utils/logger';
import { TaskLineCompleter } from '../../tasks-plugin/task-line-completer';
import { withTaskField } from '../../tasks-plugin/task-line-fields';
import { TaskFieldFormat } from '../../tasks-plugin/tasks-fields';
import { ParsedTaskLine, formatTaskLine, parseTaskLine } from '../task-format/task-line';
import { TaskLinkStore, linkIds } from '../sync-state/task-links';
import { latestTask, recordInsertBeside, recordRemoval, recordTaskEdit } from './pass-edits';
import { LinkedLine } from './sync-pass';

const logger = new Logger('Mirror Tasks:Sync');

/**
 * Completes a line whose recurrence only the Tasks plugin knows through that plugin, so its next
 * occurrence is added as if the line had been completed in Obsidian. The new line carries no block id
 * and becomes a task of its own with the following run.
 */
export class NextOccurrence {
  private readonly links: TaskLinkStore;
  private readonly completeTaskLine: TaskLineCompleter;

  constructor(links: TaskLinkStore, completeTaskLine: TaskLineCompleter) {
    this.links = links;
    this.completeTaskLine = completeTaskLine;
  }

  /** Answers whether the line was completed; where it was not, nothing about it is changed. */
  completeLine(linked: LinkedLine, completionDate: string | undefined, format: TaskFieldFormat): boolean {
    const { line, link } = linked;
    const { pass } = line;
    const lines = this.completeTaskLine(formatTaskLine(latestTask(line)), pass.path);

    if (lines === undefined) {
      return false;
    }

    const parsed = lines.map((text) => parseTaskLine(text, pass.findTrailingFields));
    const position = parsed.findIndex((task) => task?.blockId === link.blockId);
    const completed = parsed[position];

    if (completed === undefined) {
      this.replaceLine(linked, parsed[0], lines.slice(1));
      return true;
    }

    // The day of the sync is the only one the Tasks plugin knows, so the one it was completed on replaces it.
    recordTaskEdit(line, () => withTaskField(completed, 'completion', completionDate, format));
    recordInsertBeside(line, lines.slice(0, position), lines.slice(position + 1));
    logger.info(`Added the line of the next occurrence of a task completed in ${pass.providerName}`, linkIds(link));
    return true;
  }

  /**
   * The line's own fields say to delete it once it is done. The next occurrence takes its place, and
   * so what stands below it; the completed task is no longer followed and stays in the provider.
   */
  private replaceLine({ line, link }: LinkedLine, next: ParsedTaskLine | undefined, others: readonly string[]): void {
    logger.info('Removing a completed line, since its Tasks plugin fields say so', linkIds(link));
    this.links.delete(link.blockId);

    if (next === undefined) {
      recordRemoval(line);
      line.pass.outcome.removedLine += 1;
      return;
    }

    recordTaskEdit(line, () => next);
    recordInsertBeside(line, [], others);
  }
}
