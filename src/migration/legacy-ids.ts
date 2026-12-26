import { BLOCK_ID_PREFIX } from '../services/sync/task-format/block-id';

/** Obsidian block ids are case-insensitive. */
const LEGACY_BLOCK_ID_PREFIX = /^tb-/i;

/** TaskBridge's `tb-a1b2c3` and Mirror Tasks' `mt-a1b2c3` name the same task; the sync only ever sees the latter. */
export function canonicalBlockId(blockId: string): string {
  return blockId.replace(LEGACY_BLOCK_ID_PREFIX, BLOCK_ID_PREFIX);
}
