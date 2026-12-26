import { DataAdapter, Vault, normalizePath } from 'obsidian';
import { Logger } from '../utils/logger';
import { isRecord } from '../utils/type-guards';
import { LEGACY_PLUGIN_ID } from './legacy-plugin';

const logger = new Logger('Mirror Tasks:Migration');

export type ImportResult = 'imported' | 'has-own-data' | 'nothing-found' | 'unreadable';

export interface LegacyData {
  readonly result: ImportResult;
  readonly data?: Record<string, unknown>;
}

type LegacyFiles = Pick<Vault, 'configDir'> & { readonly adapter: Pick<DataAdapter, 'exists' | 'read'> };

/** TaskBridge's `data.json`, only ever read, so going back to TaskBridge stays possible. */
export async function readLegacyData(vault: LegacyFiles): Promise<LegacyData> {
  const path = normalizePath(`${vault.configDir}/plugins/${LEGACY_PLUGIN_ID}/data.json`);

  try {
    if (!(await vault.adapter.exists(path))) {
      return { result: 'nothing-found' };
    }

    const data: unknown = JSON.parse(await vault.adapter.read(path));

    if (isRecord(data)) {
      return { result: 'imported', data };
    }
  } catch (error) {
    logger.warn('TaskBridge\'s data file could not be read; nothing is imported', error);
    return { result: 'unreadable' };
  }

  logger.warn('TaskBridge\'s data file holds no settings; nothing is imported');
  return { result: 'unreadable' };
}
