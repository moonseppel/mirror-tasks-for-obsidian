import { Logger } from '../utils/logger';
beforeEach(() => { jest.spyOn(Logger.prototype, 'warn').mockImplementation(); jest.spyOn(Logger.prototype, 'info').mockImplementation(); jest.spyOn(Logger.prototype, 'debug').mockImplementation(); });
afterEach(() => { jest.restoreAllMocks(); });
import type { MarkdownPostProcessorContext } from 'obsidian';
import { isDebugLogging, setDebugLogging } from '../utils/logger';
import {
  makePlugin,
  settingsWith,
} from './support/plugin-harness';

afterEach(() => {
  jest.restoreAllMocks();
});

describe('MirrorTasksPlugin debug mode', () => {
  afterEach(() => {
    setDebugLogging(false);
  });

  it.each([[false], [true]])('mirrors debug mode %s into debug logging', (debugMode) => {
    const { plugin } = makePlugin();
    plugin.settings = settingsWith({ debugMode });

    plugin.applyDebugMode();

    expect(isDebugLogging()).toBe(debugMode);
  });

  it.each([[false], [true]])('hides the block ids in reading view with debug mode %s', async (debugMode) => {
    const { plugin, loadData } = makePlugin();
    loadData.mockResolvedValue({ debugMode });
    const register = jest.spyOn(plugin, 'registerMarkdownPostProcessor');
    const rendered = { nodeType: 3, textContent: 'Buy milk ^mt-a1b2c3', childNodes: [] };

    await plugin.onload();
    const [hideAnchors] = register.mock.calls[0];
    void hideAnchors({ childNodes: [rendered] } as unknown as HTMLElement, {} as MarkdownPostProcessorContext);

    expect(rendered.textContent).toBe('Buy milk');
  });

  it('remembers the stored choice', async () => {
    const { plugin, loadData } = makePlugin();
    loadData.mockResolvedValue({ debugMode: true });

    await plugin.loadSettings();

    expect(plugin.settings.debugMode).toBe(true);
  });

  it.each([['yes'], [1], [null]])('falls back to off when the stored value is %s', async (stored) => {
    const { plugin, loadData } = makePlugin();
    loadData.mockResolvedValue({ debugMode: stored });

    await plugin.loadSettings();

    expect(plugin.settings.debugMode).toBe(false);
  });
});
