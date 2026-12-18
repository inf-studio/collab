/**
 * Shared test doubles for the Psychoscript GUI tests (`test/gui-psycho.mjs`,
 * later P3/P4 suites). No real host, no DOM, no Electron:
 *
 *   - `createLoader` loads `gui/**` CommonJS modules in a `vm` context with a
 *     custom `require` (stubs for `@opencode/plugin`, `@opencode/ui`, relative
 *     files) — the Psychoscript host evaluates the plugin the same way (CJS,
 *     no Node resolution for package internals);
 *   - `createFakeClock` replaces `setInterval` so the 2 s poll is driven by
 *     `advance(ms)` instead of wall-clock waiting;
 *   - `createFakeCtx` provides the `WindowContext` subset the GUI uses, with
 *     programmable `Sessions` / `Server.RpcAsync` / `Disposing` plus a
 *     contribution registry for P3/P4 entry tests.
 */
import vm from 'node:vm';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '..');

/**
 * @param {{ root?: string, modules?: Record<string, unknown>, globals?: Record<string, unknown> }} [options]
 */
export function createLoader(options = {}) {
  const root = options.root || ROOT;
  const modules = options.modules || {};
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    queueMicrotask,
    AbortController,
    AbortSignal,
    URL,
    ...(options.globals || {})
  };
  const context = vm.createContext(sandbox);
  /** @type {Map<string, { exports: any }>} */
  const cache = new Map();

  function resolveFile(fromDir, spec) {
    const base = resolve(fromDir, spec);
    const candidates = [base, `${base}.js`, `${base}.json`, resolve(base, 'index.js')];
    for (const candidate of candidates) {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    }
    throw new Error(`gui-psycho loader: cannot resolve "${spec}" from ${fromDir}`);
  }

  /**
   * @param {string} absPath
   */
  function loadFile(absPath) {
    const abs = resolve(absPath);
    const cached = cache.get(abs);
    if (cached) return cached.exports;
    if (abs.endsWith('.json')) {
      const module = { exports: JSON.parse(readFileSync(abs, 'utf8')) };
      cache.set(abs, module);
      return module.exports;
    }
    const source = readFileSync(abs, 'utf8');
    const module = { exports: {} };
    cache.set(abs, module);
    const dir = dirname(abs);
    const localRequire = spec => {
      if (Object.prototype.hasOwnProperty.call(modules, spec)) {
        const value = modules[spec];
        return typeof value === 'function' ? value() : value;
      }
      if (spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('/')) {
        return loadFile(resolveFile(dir, spec));
      }
      throw new Error(`gui-psycho loader: unexpected require("${spec}") from ${abs}`);
    };
    try {
      const wrapper = vm.runInContext(
        `(function (exports, require, module, __filename, __dirname) {\n${source}\n})`,
        context,
        { filename: abs }
      );
      wrapper(module.exports, localRequire, module, abs, dir);
    } catch (error) {
      cache.delete(abs);
      throw error;
    }
    return module.exports;
  }

  return {
    context,
    cache,
    load: loadFile,
    /** @param {string} relativePath path relative to the project root */
    fromRoot: relativePath => loadFile(resolve(root, relativePath))
  };
}

/** A `ScriptSignal`-shaped object with inspection helpers for tests. */
export function createFakeSignal() {
  let version = 0;
  const listeners = new Set();
  const signal = {
    Connect(callback) {
      const entry = { callback, connected: true };
      listeners.add(entry);
      return {
        get Connected() {
          return entry.connected;
        },
        Disconnect() {
          if (!entry.connected) return;
          entry.connected = false;
          listeners.delete(entry);
        }
      };
    },
    Once(callback) {
      let connection;
      connection = signal.Connect((...args) => {
        connection.Disconnect();
        callback(...args);
      });
      return connection;
    },
    Wait() {
      return new Promise(resolveWait => {
        let connection;
        connection = signal.Connect((...args) => {
          connection.Disconnect();
          resolveWait(args.length <= 1 ? args[0] : args);
        });
      });
    },
    Fire(...args) {
      version += 1;
      for (const entry of [...listeners]) entry.callback(...args);
    },
    Version() {
      return version;
    }
  };
  return {
    signal,
    listeners,
    fire: (...args) => signal.Fire(...args),
    version: () => version,
    count: () => listeners.size
  };
}

/** Fake `setInterval`/`clearInterval` clock: `advance(ms)` drives the 2 s poll. */
export function createFakeClock(start = 0) {
  let now = start;
  let nextId = 1;
  const intervals = new Map();

  function setIntervalFn(fn, ms) {
    const delay = Math.max(1, Number(ms) || 1);
    const id = nextId++;
    intervals.set(id, { fn, ms: delay, next: now + delay });
    return id;
  }
  function clearIntervalFn(id) {
    intervals.delete(id);
  }
  function advance(ms) {
    const target = now + Math.max(0, Number(ms) || 0);
    let guard = 0;
    for (;;) {
      let due = Infinity;
      for (const entry of intervals.values()) {
        if (entry.next <= target && entry.next < due) due = entry.next;
      }
      if (due === Infinity) break;
      if (++guard > 100000) throw new Error('fake clock runaway');
      now = due;
      const dueIds = [...intervals.keys()].filter(id => intervals.get(id).next <= due);
      for (const id of dueIds) {
        const entry = intervals.get(id);
        if (!entry) continue;
        entry.next = due + entry.ms;
        entry.fn();
      }
    }
    now = target;
  }
  return {
    setInterval: setIntervalFn,
    clearInterval: clearIntervalFn,
    advance,
    now: () => now,
    active: () => intervals.size
  };
}

export function deferred() {
  let resolvePromise;
  let rejectPromise;
  const promise = new Promise((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });
  return { promise, resolve: resolvePromise, reject: rejectPromise };
}

/** Flush queued microtasks/immediates (chained awaits after a resolved reply). */
export async function flush(rounds = 4) {
  for (let index = 0; index < rounds; index += 1) {
    await new Promise(resolve => setImmediate(resolve));
  }
}

export function okResponse(json) {
  return { ok: true, status: 200, json, text: JSON.stringify(json) };
}

export function failResponse(status = 500, body = { message: 'failed' }, text = JSON.stringify(body)) {
  return { ok: false, status, json: body, text, error: `HTTP ${status}` };
}

export function emptySnapshot(overrides = {}) {
  return {
    at: 1,
    reachable: true,
    sessions: [],
    locks: [],
    handoffs: [],
    queue: [],
    ...overrides
  };
}

export function fakeSession(id, overrides = {}) {
  return {
    id,
    serverId: 'local',
    directory: '/data/project/collab',
    title: id,
    agent: 'build',
    busy: false,
    ...overrides
  };
}

/**
 * @param {{
 *   session?: any,
 *   list?: any[],
 *   rpc?: (rpcId: string, method: string, input: any, options?: any) => Promise<any>,
 *   options?: Record<string, unknown>,
 *   services?: Record<string, any>,
 *   toasts?: any[],
 *   opened?: any[],
 *   id?: string,
 *   contract?: string
 * }} [options]
 */
export function createFakeCtx(options = {}) {
  const toasts = options.toasts || [];
  const opened = options.opened || [];
  const rpcCalls = [];
  const registrations = [];
  let routed = options.session ?? null;
  let listed = options.list;
  const routedSignal = createFakeSignal();
  const changedSignal = createFakeSignal();
  const disposingSignal = createFakeSignal();

  const rpcImpl = options.rpc || (async () => okResponse(emptySnapshot()));
  const sessionsService = {
    Routed: () => routed,
    List: () => (listed !== undefined ? listed : routed ? [routed] : []),
    RoutedChanged: routedSignal.signal,
    Changed: changedSignal.signal
  };
  const serverService = {
    calls: rpcCalls,
    RpcAsync: async (rpcId, method, input, rpcOptions) => {
      rpcCalls.push({ rpcId, method, input, options: rpcOptions });
      return await rpcImpl(rpcId, method, input, rpcOptions);
    }
  };
  const services = {
    Sessions: sessionsService,
    Server: serverService,
    ...(options.services || {})
  };
  const record = kind => spec => {
    registrations.push({ kind, spec });
    return { Withdraw() {}, Refresh() {} };
  };
  const ctx = {
    id: options.id || 'collab',
    half: 'window',
    contract: options.contract || '1.22',
    options: options.options || {},
    Disposing: disposingSignal.signal,
    services,
    GetService(name) {
      if (!(name in services)) throw new Error(`fake ctx: service "${name}" is not provided`);
      return services[name];
    },
    CreateSignal: () => createFakeSignal().signal,
    AddPanel: record('panel'),
    AddCommand: record('command'),
    AddMenuItem: record('menu-item'),
    AddTitlebarItem: record('titlebar-item'),
    AddComposerPill: record('composer-pill'),
    AddSlot: record('slot')
  };
  return {
    ctx,
    services,
    sessionsService,
    serverService,
    toasts,
    opened,
    registrations,
    rpcCalls,
    routedChanged: routedSignal,
    changed: changedSignal,
    disposing: disposingSignal,
    get routed() {
      return routed;
    },
    setRouted(next) {
      routed = next;
      routedSignal.fire(next);
    },
    setList(next) {
      listed = next;
    },
    dispose(reason = 'reload') {
      disposingSignal.fire(reason);
    }
  };
}

/**
 * The plugin's real locale catalogs (`gui/locales/*.json`) with the 2.6.x
 * `I18n.T` rules: `{{name}}` placeholders and `count` plural category lookup
 * (`key.one` / `key.other`). `setLocale` switches the active catalog.
 * @param {'en' | 'zh' | string} [initialLocale]
 */
export function createFakeI18n(initialLocale = 'en') {
  let locale = initialLocale;
  /** @type {Map<string, Record<string, string>>} */
  const catalogs = new Map();
  const catalogue = id => {
    if (catalogs.has(id)) return catalogs.get(id);
    const path = resolve(ROOT, `gui/locales/${id}.json`);
    const loaded = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
    catalogs.set(id, loaded);
    return loaded;
  };
  const changed = createFakeSignal();
  const has = key => {
    const catalog = catalogue(locale) || catalogue('en') || {};
    if (Object.prototype.hasOwnProperty.call(catalog, key)) return true;
    return ['.one', '.other'].some(suffix => Object.prototype.hasOwnProperty.call(catalog, `${key}${suffix}`));
  };
  const t = (key, args) => {
    const catalog = catalogue(locale) || catalogue('en') || {};
    let lookup = key;
    if (args && typeof args === 'object' && typeof args.count === 'number') {
      const category = args.count === 1 ? 'one' : 'other';
      if (Object.prototype.hasOwnProperty.call(catalog, `${key}.${category}`)) lookup = `${key}.${category}`;
      else if (Object.prototype.hasOwnProperty.call(catalog, `${key}.other`)) lookup = `${key}.other`;
    }
    let text = Object.prototype.hasOwnProperty.call(catalog, lookup) ? String(catalog[lookup]) : key;
    if (args && typeof args === 'object') {
      text = text.replace(/\{\{(\w+)\}\}/g, (_, name) => {
        const value = args[name];
        return value === undefined || value === null ? '' : String(value);
      });
    }
    return text;
  };
  const service = {
    T: t,
    Has: has,
    Locale: () => ({ id: locale, tag: locale, name: locale, direction: 'ltr' }),
    Changed: changed.signal
  };
  return {
    service,
    t,
    changed,
    get locale() {
      return locale;
    },
    setLocale(next) {
      locale = next;
      changed.fire({ id: next });
    }
  };
}

/**
 * A node-descriptor fake of `@opencode/ui`: every constructor returns
 * `{ type, props, content?, children }`. `ui.each` eagerly builds its items and
 * records each call's keys and versions so tests can assert stable-row
 * semantics.
 */
export function createFakeUi() {
  /** @type {Array<{ keys: any[], versions: any[], items: any[] }>} */
  const eachCalls = [];
  const construct = type => (props, ...rest) => {
    if (type === 'text') {
      const content = props;
      const textProps = rest[0] && typeof rest[0] === 'object' ? rest[0] : {};
      return { type: 'text', content, props: textProps, children: [] };
    }
    const nodeProps = props && typeof props === 'object' ? props : {};
    const children = [];
    const add = value => {
      if (Array.isArray(value)) {
        for (const entry of value) add(entry);
      } else if (value !== undefined && value !== null && value !== false) {
        children.push(value);
      }
    };
    for (const part of rest) add(part);
    return { type, props: nodeProps, children };
  };
  const ui = {
    box: construct('box'),
    row: construct('row'),
    col: construct('col'),
    frame: construct('frame'),
    spacer: construct('spacer'),
    divider: construct('divider'),
    text: construct('text'),
    icon: construct('icon'),
    button: construct('button'),
    iconButton: construct('iconButton'),
    badge: construct('badge'),
    pill: construct('pill'),
    image: construct('image'),
    canvas: construct('canvas'),
    each(items, key, version, build) {
      const list = Array.isArray(items) ? items : [];
      const keyOf = typeof key === 'function' ? key : item => item?.[key];
      const versionOf = typeof version === 'function' ? version : item => item?.[version];
      const keys = list.map((item, index) => keyOf(item, index));
      const versions = list.map((item, index) => versionOf(item, index));
      const nodes = list.map((item, index) => build(item, index));
      eachCalls.push({ keys, versions, items: list.slice() });
      return nodes;
    }
  };
  return { ui, eachCalls };
}

/**
 * A `View` fake with a real key+version memo cache so tests can prove a memo
 * was hit (unchanged data) or rebuilt (only the changed version).
 */
export function createFakeView() {
  /** @type {Map<string, { version: any, node: any }>} */
  const cache = new Map();
  /** @type {Array<{ key: string, version: any, hit: boolean }>} */
  const memoCalls = [];
  return {
    dark: false,
    reducedMotion: false,
    Memo(key, version, build) {
      const existing = cache.get(key);
      if (existing && existing.version === version) {
        memoCalls.push({ key, version, hit: true });
        return existing.node;
      }
      const node = build();
      cache.set(key, { version, node });
      memoCalls.push({ key, version, hit: false });
      return node;
    },
    Handler(callback) {
      return callback;
    },
    memoCalls,
    cache
  };
}

/** A simple mutable store double whose `changed` signal drives panel state. */
export function createFakeStore(initial = {}) {
  const changed = createFakeSignal();
  const store = {
    state: { at: 0, loading: true, data: undefined, error: undefined, sourceKey: '', source: {}, ...initial },
    changed: changed.signal,
    version: () => changed.version(),
    set(patch) {
      store.state = { ...store.state, ...patch };
      changed.fire();
    },
    fire() {
      changed.fire();
    }
  };
  return store;
}
