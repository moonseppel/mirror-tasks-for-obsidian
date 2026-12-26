import { TFile, Vault } from 'obsidian';
import { BLOCK_ID_PREFIX } from '../services/sync/task-format/block-id';
import { Logger } from '../utils/logger';

const logger = new Logger('Mirror Tasks:Migration');

const LEGACY_ANCHOR = /(^|[ \t])\^tb-(?=[A-Za-z0-9-]+[ \t]*$)/gim;
/** A link to a block, `[[Tasks#^tb-a1b2c3]]`, would lead nowhere once the anchor itself is rewritten. */
const LEGACY_REFERENCE = /(#(?:\^|%5E))tb-(?=[A-Za-z0-9-])/gi;

export function withCurrentBlockIds(content: string): string {
  return content
    .replace(LEGACY_ANCHOR, `$1^${BLOCK_ID_PREFIX}`)
    .replace(LEGACY_REFERENCE, `$1${BLOCK_ID_PREFIX}`);
}

/** Rewrites every note of the vault, whatever the sync's own scope and ignore patterns say. */
export class NoteRewriter {
  private readonly vault: Vault;
  /** When each note already found clean was last modified, so an untouched one is not read again. */
  private readonly cleanSince = new Map<string, number>();
  private readonly failedPaths = new Set<string>();

  constructor(vault: Vault) {
    this.vault = vault;
  }

  /** Resolves to whether no note carries an old block id any more. */
  async run(): Promise<boolean> {
    let allClean = true;

    for (const file of this.vault.getMarkdownFiles()) {
      if (this.cleanSince.get(file.path) !== file.stat.mtime) {
        allClean = (await this.rewrite(file)) && allClean;
      }
    }

    return allClean;
  }

  private async rewrite(file: TFile): Promise<boolean> {
    const readAt = file.stat.mtime;

    try {
      const content = await this.vault.cachedRead(file);

      if (withCurrentBlockIds(content) === content) {
        this.cleanSince.set(file.path, readAt);
      } else {
        await this.vault.process(file, withCurrentBlockIds);
        logger.debug('Rewrote the block ids of a note', { path: file.path });
      }

      this.failedPaths.delete(file.path);
      return true;
    } catch (error) {
      this.reportFailure(file.path, error);
      return false;
    }
  }

  private reportFailure(path: string, error: unknown): void {
    if (this.failedPaths.has(path)) {
      logger.debug('The block ids of a note still could not be rewritten', { path });
      return;
    }

    this.failedPaths.add(path);
    logger.warn(`Could not rewrite the block ids of "${path}"; it is retried after the next sync`, error);
  }
}
