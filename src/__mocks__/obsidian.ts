// Mirror of the subset of Obsidian's global `HTMLElement` augmentation the plugin uses.
declare global {
  interface HTMLElement {
    empty(): void;
    setText(value: string | DocumentFragment): void;
    addClass(...classNames: string[]): void;
    removeClass(...classNames: string[]): void;
    toggleClass(classNames: string | string[], force: boolean): void;
    hasClass(className: string): boolean;
  }
}

interface CreatedElement {
  readonly tag: string;
  readonly text: string;
  readonly element: MockElement;
}

export class MockElement {
  private readonly classes = new Set<string>();
  private readonly listeners = new Map<string, Array<() => void>>();
  textContent = '';
  /** Not part of an element: lets tests read back what was put into it. */
  readonly created: CreatedElement[];
  /** Not part of an element either: what this one was created in. */
  parent?: MockElement;

  constructor(created: CreatedElement[] = []) {
    this.created = created;
  }

  empty(): void {
    this.textContent = '';
    this.created.length = 0;
  }

  createDiv(info: { text?: string; cls?: string } = {}): MockElement {
    return this.createEl('div', info);
  }

  createEl(tag: string, info: { text?: string; cls?: string } = {}): MockElement {
    const child = new MockElement(this.created);
    child.textContent = info.text ?? '';
    child.parent = this;

    if (info.cls !== undefined) {
      child.addClass(info.cls);
    }

    this.created.push({ tag, text: child.textContent, element: child });

    return child;
  }

  setText(value: string | DocumentFragment): void {
    this.textContent = typeof value === 'string' ? value : '';
  }

  addClass(...classNames: string[]): void {
    for (const className of classNames) {
      this.classes.add(className);
    }
  }

  removeClass(...classNames: string[]): void {
    for (const className of classNames) {
      this.classes.delete(className);
    }
  }

  toggleClass(classNames: string | string[], force: boolean): void {
    const classList = Array.isArray(classNames) ? classNames : [classNames];
    
    for (const className of classList) {
      if (force) {
        this.addClass(className);
      } else {
        this.removeClass(className);
      }
    }
  }

  hasClass(className: string): boolean {
    return this.classes.has(className);
  }

  addEventListener(type: string, callback: () => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(callback);
    this.listeners.set(type, list);
  }

  removeEventListener(): void {}

  dispatch(type: string): void {
    for (const callback of this.listeners.get(type) ?? []) {
      callback();
    }
  }
}

function createMockElement(): HTMLElement {
  return new MockElement() as unknown as HTMLElement;
}

class MockFragment {
  textContent = '';
  readonly links: Array<{ text: string; href: string }> = [];

  appendText(value: string): void {
    this.textContent += value;
  }

  createEl(tag: string, info: { text?: string; href?: string } = {}): HTMLElement {
    if (tag === 'a') {
      this.links.push({ text: info.text ?? '', href: info.href ?? '' });
    }

    this.textContent += info.text ?? '';
    return createMockElement();
  }
}

(globalThis as Record<string, unknown>).createFragment = (
  callback?: (fragment: DocumentFragment) => void,
): DocumentFragment => {
  const fragment = new MockFragment();
  callback?.(fragment as unknown as DocumentFragment);

  return fragment as unknown as DocumentFragment;
};

// The offline suite runs on the node environment, where the plugin's `window` timers are absent.
// Each call reaches through to the current global, so `jest.useFakeTimers()` is picked up even
// though this shim is installed when the module is first imported. Handles are unref'd so a timer
// the plugin schedules cannot keep the test runner alive.
type Scheduler = (...args: never[]) => unknown;

function releasedTimer(name: 'setTimeout' | 'setInterval') {
  return (...args: never[]): unknown => {
    const handle = (globalThis[name] as unknown as Scheduler)(...args);

    if (typeof handle === 'object' && handle !== null && 'unref' in handle) {
      (handle as { unref: () => void }).unref();
    }

    return handle;
  };
}

function passThrough(name: 'clearTimeout' | 'clearInterval') {
  return (...args: never[]): unknown => (globalThis[name] as unknown as Scheduler)(...args);
}

if ((globalThis as Record<string, unknown>).document === undefined) {
  (globalThis as Record<string, unknown>).document = { body: createMockElement() };
}

function inMemoryStorage(): Storage {
  const values = new Map<string, string>();

  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
    clear: () => values.clear(),
    key: (index) => [...values.keys()][index] ?? null,
    get length() {
      return values.size;
    },
  };
}

if ((globalThis as Record<string, unknown>).window === undefined) {
  (globalThis as Record<string, unknown>).window = {
    setInterval: releasedTimer('setInterval'),
    clearInterval: passThrough('clearInterval'),
    setTimeout: releasedTimer('setTimeout'),
    clearTimeout: passThrough('clearTimeout'),
    localStorage: inMemoryStorage(),
  };
}

export function normalizePath(path: string): string {
  return path
    .replace(/\\/g, '/')
    .replace(/\/{2,}/g, '/')
    .replace(/^\/+|\/+$/g, '')
    .trim();
}

export class Notice {
  message: string;

  constructor(message: string | DocumentFragment, _duration?: number) {
    this.message = typeof message === 'string' ? message : '';
  }
}

export const Platform = {
  isMobile: false,
};

export interface RequestUrlParam {
  url: string;
  method?: string;
  contentType?: string;
  body?: string | ArrayBuffer;
  headers?: Record<string, string>;
  throw?: boolean;
}

export interface RequestUrlResponse {
  status: number;
  headers: Record<string, string>;
  arrayBuffer: ArrayBuffer;
  json: unknown;
  text: string;
}

export function requestUrl(_request: RequestUrlParam | string): Promise<RequestUrlResponse> {
  throw new Error('requestUrl reaches the network and must be mocked in tests.');
}

export class App {
  vault: unknown;
  workspace: unknown;
}

export class TAbstractFile {
  path = '';
  name = '';
}

export class TFile extends TAbstractFile {
  basename = '';
  extension = '';
  stat = { ctime: 0, mtime: 0, size: 0 };
}

export class TFolder extends TAbstractFile {
  children: TAbstractFile[] = [];
}

export class Plugin {
  app: App;
  manifest: unknown;

  constructor(app: App, manifest: unknown) {
    this.app = app;
    this.manifest = manifest;
  }

  onload(): void {}

  onunload(): void {}

  async loadData(): Promise<unknown> {
    return undefined;
  }

  async saveData(_data: unknown): Promise<void> {}

  addSettingTab(_tab: PluginSettingTab): void {}

  addCommand(command: unknown): unknown {
    return command;
  }

  registerEvent(_eventRef: unknown): void {}

  registerInterval(_id: number): void {}

  registerMarkdownPostProcessor(_processor: unknown): void {}

  register(_callback: () => unknown): void {}
}

/** Older than any version asked for, unless a test says otherwise. */
export function requireApiVersion(_version: string): boolean {
  return false;
}

export class PluginSettingTab {
  app: App;
  containerEl: HTMLElement;

  constructor(app: App, _plugin: Plugin) {
    this.app = app;
    this.containerEl = createMockElement();
  }

  display(): void {}

  update(): void {}

  hide(): void {}
}

export class Modal {
  app: App;
  contentEl: HTMLElement = createMockElement();

  constructor(app: App) {
    this.app = app;
  }

  setTitle(_title: string): this {
    return this;
  }

  open(): void {
    void this.onOpen();
  }

  close(): void {
    this.onClose();
  }

  onOpen(): Promise<void> | void {}

  onClose(): void {}
}

export class SearchComponent {
  inputEl: HTMLInputElement = createMockElement() as unknown as HTMLInputElement;
  private value = '';

  setPlaceholder(_placeholder: string): this {
    return this;
  }

  setValue(value: string): this {
    this.value = value;
    return this;
  }

  getValue(): string {
    return this.value;
  }

  onChange(_handler: (value: string) => unknown): this {
    return this;
  }

  setDisabled(_disabled: boolean): this {
    return this;
  }
}

export class SecretComponent {
  app: App;

  constructor(app: App, _containerEl: HTMLElement) {
    this.app = app;
  }

  setValue(_value: string): this {
    return this;
  }

  onChange(_handler: (value: string) => unknown): this {
    return this;
  }

  setDisabled(_disabled: boolean): this {
    return this;
  }
}

export class ToggleComponent {
  private value = false;

  setValue(value: boolean): this {
    this.value = value;
    return this;
  }

  getValue(): boolean {
    return this.value;
  }

  onChange(_handler: (value: boolean) => unknown): this {
    return this;
  }
}

export class ButtonComponent {
  buttonEl: HTMLElement = createMockElement();

  setButtonText(_text: string): this {
    return this;
  }

  setCta(): this {
    return this;
  }

  setTooltip(_tooltip: string): this {
    return this;
  }

  setDisabled(_disabled: boolean): this {
    return this;
  }

  onClick(_handler: (event: MouseEvent) => unknown): this {
    return this;
  }
}

export class Setting {
  settingEl: HTMLElement = createMockElement();
  /** Not part of Obsidian's Setting — lets tests read a row's current text back. */
  description = '';
  /** Not part of Obsidian's Setting either — lets tests see where a row was put. */
  readonly containerEl: HTMLElement;

  constructor(containerEl: HTMLElement) {
    this.containerEl = containerEl;
  }

  setName(_name: string): this {
    return this;
  }

  setDesc(description: string | DocumentFragment): this {
    this.description = typeof description === 'string' ? description : description.textContent ?? '';
    return this;
  }

  setHeading(): this {
    return this;
  }

  addSearch(callback: (component: SearchComponent) => void): this {
    callback(new SearchComponent());
    return this;
  }

  addText(callback: (component: SearchComponent) => void): this {
    return this.addSearch(callback);
  }

  addToggle(callback: (component: ToggleComponent) => void): this {
    callback(new ToggleComponent());
    return this;
  }

  addButton(callback: (component: ButtonComponent) => void): this {
    callback(new ButtonComponent());
    return this;
  }

  addComponent<T>(callback: (el: HTMLElement) => T): this {
    callback(createMockElement());
    return this;
  }
}

export abstract class AbstractInputSuggest<T> {
  limit = 100;
  app: App;

  constructor(app: App, _textInputEl: HTMLInputElement | HTMLDivElement) {
    this.app = app;
  }

  setValue(_value: string): void {}

  getValue(): string {
    return '';
  }

  close(): void {}

  onSelect(_callback: (value: T, event: MouseEvent | KeyboardEvent) => unknown): this {
    return this;
  }

  protected abstract getSuggestions(query: string): T[] | Promise<T[]>;
  abstract renderSuggestion(value: T, el: HTMLElement): void;

  selectSuggestion(_value: T, _event?: MouseEvent | KeyboardEvent): void {}
}
