import { Logger } from '../../../utils/logger';
import { TaskLineCompleter } from '../../tasks-plugin/task-line-completer';
import { withTaskField } from '../../tasks-plugin/task-line-fields';
import { TaskFieldFormat } from '../../tasks-plugin/tasks-fields';
import { formatTaskLine, parseTaskLine } from '../task-format/task-line';
import { TaskLinkStore, linkIds } from '../sync-state/task-links';
import { LinkedLine, latestTask, recordInsertBeside, recordRemoval, recordTaskEdit } from './sync-pass';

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
      recordInsertBeside(line, lines, []);
      this.removeLine(linked);
      return true;
    }

    // The day of the sync is the only one the Tasks plugin knows, so the one it was completed on replaces it.
    recordTaskEdit(line, () => withTaskField(completed, 'completion', completionDate, format));
    recordInsertBeside(line, lines.slice(0, position), lines.slice(position + 1));
    logger.info('Added the line of the next occurrence of a task completed in Todoist', linkIds(link));
    return true;
  }

  /** The line's own fields say to delete it once it is done. */
  private removeLine({ line, link }: LinkedLine): void {
    logger.info('Removing a completed line, since its Tasks plugin fields say so', linkIds(link));
    recordRemoval(line);
    this.links.delete(link.blockId);
    line.pass.outcome.removedLine += 1;
  }
}
