// Window-level snapshot store for the Psychoscript GUI (OpenCode >= 2.6.x).
//
// One store is created per window (in `init.js` `setup`) and shared by the
// panel, the titlebar pill, the session-header counts and the composer pill:
// one 2 s poll, one RPC per tick — never a second stream per contribution.
//
// Zero-build CommonJS: requires only relative files (or host-provided
// `@opencode/*` modules). No `node:*`, no DOM, no Solid.
'use strict';

/** Two seconds: a lease list changes on human timescales, and this is cheap. */
const POLL_MS = 2000;
/** The server RPC namespace/method pair (`src/rpc.ts` `CollabState`). */
const RPC_ID = 'collab.state';

/**
 * One-line description of a failure, capped at `max` characters.
 * @param {unknown} error
 * @param {number} [max]
 * @returns {string}
 */
function describeError(error, max = 160) {
  let text = '';
  if (error && typeof error === 'object' && 'message' in error) {
    text = String(/** @type {{ message?: unknown }} */ (error).message ?? '');
  } else {
    text = String(error ?? '');
  }
  text = text.replace(/\s+/g, ' ').trim() || 'unknown error';
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/**
 * The source a snapshot must come from: the window's routed session (and its
 * server). In 2.6.x `Server.RpcAsync` already talks to the server of the
 * session or draft the window shows, so no manual client switch is needed —
 * the key still names both so a reply is matched to the request that asked for
 * it (`server\nsession`; `local\n` with no routed session).
 *
 * @param {WindowContext} ctx
 * @returns {{ key: string, server?: string, session?: string, workspace?: string }}
 */
function sourceFor(ctx) {
  const session = ctx.GetService('Sessions').Routed();
  const server = session && session.serverId ? String(session.serverId) : 'local';
  const sid = session && session.id ? String(session.id) : '';
  return {
    key: `${server}\n${sid}`,
    server: session && session.serverId ? String(session.serverId) : undefined,
    session: sid || undefined,
    workspace: session && session.directory ? String(session.directory) : undefined
  };
}

/**
 * Unwraps a `ServerResponse<T>` (`{ ok, status, json?, text, error? }`).
 * RPCs answer the payload directly in `json`; a readable refusal (`ok:false`)
 * is turned into an `Error` message so the store can keep the last snapshot
 * and show the banner.
 *
 * @param {ServerResponse<any> | undefined} reply
 * @param {string} label
 * @returns {any}
 */
function unwrapRpc(reply, label) {
  if (!reply || typeof reply !== 'object') throw new Error(`empty ${label} response`);
  if (reply.ok !== true) {
    const body = reply.json;
    let detail = '';
    if (body && typeof body === 'object') {
      const record = /** @type {{ message?: unknown, error?: unknown, detail?: unknown }} */ (body);
      detail = String(record.message ?? record.error ?? record.detail ?? '');
    }
    if (!detail) detail = reply.error ? String(reply.error) : '';
    const status = reply.status ? `HTTP ${reply.status}` : 'request failed';
    throw new Error(detail ? `${detail} (${status})` : status);
  }
  let json = reply.json;
  if ((json === undefined || json === null) && typeof reply.text === 'string' && reply.text.trim()) {
    try {
      json = JSON.parse(reply.text);
    } catch {
      throw new Error(`${label}: invalid JSON response`);
    }
  }
  if (json === undefined || json === null) throw new Error(`${label}: empty response`);
  // 2.6.x wire format (`POST /api/rpc/<id>/<method>`): the request body is
  // `{ input }` and the reply is `{ output }`. `Server.RpcAsync` may hand us the
  // decoded envelope (`json.output`) or already unwrap it; accept both.
  if (typeof json === 'object' && !Array.isArray(json)) {
    const keys = Object.keys(json);
    if (keys.length === 1 && keys[0] === 'output') {
      if (json.output === undefined || json.output === null) throw new Error(`${label}: empty response`);
      return json.output;
    }
  }
  return json;
}

/**
 * Reads one `collab.state.snapshot`. `input` names the routed session so
 * `queue` is the *requester's* owner-queue (empty without a session); sessions,
 * leases and hand-offs are unchanged by it (same single call as the TUI).
 *
 * @param {WindowContext} ctx
 * @param {{ session?: string }} [input]
 * @returns {Promise<any>}
 */
async function rpcSnapshot(ctx, input) {
  const server = ctx.GetService('Server');
  const reply = await server.RpcAsync(RPC_ID, 'snapshot', input || {});
  const snapshot = unwrapRpc(reply, 'snapshot');
  if (!snapshot || typeof snapshot !== 'object') throw new Error('empty snapshot');
  return snapshot;
}

/**
 * Calls one write RPC (`escalate` / `freeze` / `unfreeze` / `archive`) and
 * returns its `ActionReceipt` (`{ ok, action, target, detail }`). The caller
 * (P4 action row) owns the confirmation dialog and the toast; a transport
 * failure rejects, a readable refusal is `ok:false` with `detail`.
 *
 * @param {WindowContext} ctx
 * @param {string} method
 * @param {Record<string, unknown>} [input]
 * @returns {Promise<{ ok: boolean, action: string, target: string, detail: string }>}
 */
async function performAction(ctx, method, input) {
  const server = ctx.GetService('Server');
  const reply = await server.RpcAsync(RPC_ID, method, input || {});
  return unwrapRpc(reply, String(method));
}

/**
 * @typedef {object} SnapshotState
 * @property {number} at
 * @property {any} [data]
 * @property {string} [error]
 * @property {boolean} loading
 * @property {string} sourceKey
 * @property {{ server?: string, session?: string }} source
 */

/**
 * @typedef {object} SnapshotStoreOptions
 * @property {(fn: () => void, ms: number) => any} [setInterval]
 * @property {(id: any) => void} [clearInterval]
 * @property {AbortSignal} [signal]
 */

/**
 * @typedef {object} SnapshotStore
 * @property {SnapshotState} state
 * @property {boolean} disposed
 * @property {boolean} polling
 * @property {() => number} version
 * @property {ScriptSignal<any[]>} changed
 * @property {() => Promise<void>} load
 * @property {() => void} start
 * @property {() => void} stop
 * @property {() => void} dispose
 */

/**
 * Creates the window's snapshot store.
 *
 * Single-flight: a tick (or a routed-session change) while a request is out
 * never starts a second one; the `finally` block re-runs once if the source
 * changed meanwhile. The source key is adopted *before* the request so the
 * old source's rows are dropped immediately, and a late reply from a previous
 * source is discarded rather than written into the new source's state.
 *
 * @param {WindowContext} ctx
 * @param {SnapshotStoreOptions} [opts]
 * @returns {SnapshotStore}
 */
function createSnapshotStore(ctx, opts) {
  const options = opts || {};
  const timers = {
    setInterval: options.setInterval || ((fn, ms) => setInterval(fn, ms)),
    clearInterval: options.clearInterval || ((id) => clearInterval(id))
  };
  const changed = ctx.CreateSignal();

  /** @type {SnapshotState} */
  let state = {
    at: 0,
    data: undefined,
    error: undefined,
    loading: true,
    sourceKey: '',
    source: { server: undefined, session: undefined }
  };
  let inFlight = false;
  let disposed = false;
  /** Window visibility (false while hidden/minimised): hidden windows stop polling. */
  let visible = true;
  /** @type {any} */
  let timer;
  /** The source the rows on screen belong to; '' before the first request. */
  let shown = '';
  /** @type {Connection[]} */
  let connections = [];
  /** @type {Array<() => void>} */
  let detachers = [];

  /**
   * @param {Partial<SnapshotState>} patch
   */
  function publish(patch) {
    state = { ...state, ...patch };
    changed.Fire();
  }

  /**
   * Switching server or session means the rows on screen belong to a source
   * that is no longer routed. Drop them **before** the new request, so a slow
   * answer from the previous source is never rendered as the new one's. Runs
   * even while a request is in flight, which is why it is separate from
   * `load`'s single-flight guard.
   *
   * @param {{ key: string, server?: string, session?: string }} source
   */
  function adopt(source) {
    if (source.key === shown) return;
    shown = source.key;
    publish({
      at: 0,
      data: undefined,
      error: undefined,
      loading: true,
      sourceKey: source.key,
      source: { server: source.server, session: source.session }
    });
  }

  /**
   * Asks the routed session's server for one snapshot. Resolves once the state
   * has been published (or the failure recorded); never rejects.
   * @returns {Promise<void>}
   */
  async function load() {
    if (disposed) return;
    // Resolve the source on every call: the routed session (and with it the
    // server) changes while this window stays open.
    const source = sourceFor(ctx);
    adopt(source);
    if (inFlight) return;
    inFlight = true;
    try {
      const input = source.session ? { session: source.session } : {};
      const next = await rpcSnapshot(ctx, input);
      if (disposed) return;
      // A reply that lands after the window switched servers or sessions
      // answers a source that is no longer routed. Drop it; the `finally`
      // below re-runs for the source that is routed now.
      if (sourceFor(ctx).key !== source.key) return;
      publish({
        at: Number(next.at) || Date.now(),
        data: next,
        error: undefined,
        loading: false,
        sourceKey: source.key,
        source: { server: source.server, session: source.session }
      });
    } catch (error) {
      if (disposed) return;
      if (sourceFor(ctx).key !== source.key) return;
      // Keep the last snapshot: a blip shows the stale rows *and* the banner,
      // which is more honest than replacing data with an error screen.
      publish({
        error: describeError(error),
        loading: false,
        sourceKey: source.key,
        source: { server: source.server, session: source.session }
      });
    } finally {
      inFlight = false;
      // One re-run, not a loop: the next `load` records its own source, so a
      // second change queues a second run and an unchanged one queues none.
      if (!disposed && sourceFor(ctx).key !== source.key) void load();
    }
  }

  function hasSessions() {
    try {
      return ctx.GetService('Sessions').List().length > 0;
    } catch {
      return false;
    }
  }

  /**
   * Starts the single window poller (2 s). Loads once at once; no-op when a
   * timer exists, the store is disposed, the window is hidden, or the host
   * lists no session at all.
   */
  function start() {
    if (disposed || timer !== undefined) return;
    if (!visible) return;
    if (!hasSessions()) return;
    void load();
    timer = timers.setInterval(() => {
      void load();
    }, POLL_MS);
  }

  /** Clears the poller without disposing the store (can be restarted). */
  function stop() {
    if (timer === undefined) return;
    timers.clearInterval(timer);
    timer = undefined;
  }

  /** Stops polling, disconnects listeners and ignores late replies. Idempotent. */
  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    for (const connection of connections) {
      try {
        connection?.Disconnect?.();
      } catch {
        /* ignore: already disconnected */
      }
    }
    connections = [];
    for (const detach of detachers) {
      try {
        detach();
      } catch {
        /* ignore */
      }
    }
    detachers = [];
  }

  const sessions = ctx.GetService('Sessions');
  if (sessions && sessions.RoutedChanged && typeof sessions.RoutedChanged.Connect === 'function') {
    // Switching the routed session (or its server) adopts the new source at
    // once and reloads immediately instead of waiting up to 2 s — `queue` is
    // per-requester, so a stale one is a wrong number, not a slow one.
    const connection = sessions.RoutedChanged.Connect(() => {
      if (disposed) return;
      adopt(sourceFor(ctx));
      if (!hasSessions()) {
        stop();
        return;
      }
      if (timer !== undefined) stop();
      start();
    });
    connections.push(connection);
  }
  // A window can open with no session listed (the store's `start()` is then a
  // no-op); once a session appears the poller must start on its own. `Changed`
  // also catches a routed-session change that did not fire `RoutedChanged`.
  if (sessions && sessions.Changed && typeof sessions.Changed.Connect === 'function') {
    const connection = sessions.Changed.Connect(() => {
      if (disposed) return;
      if (!hasSessions()) {
        stop();
        return;
      }
      if (timer === undefined) {
        adopt(sourceFor(ctx));
        start();
        return;
      }
      const source = sourceFor(ctx);
      if (source.key !== shown) {
        adopt(source);
        void load();
      }
    });
    connections.push(connection);
  }

  // Visibility: the host fires `App.VisibilityChanged(false)` when the window
  // hides/minimises and `(true)` when it is visible again. Stop the poller
  // while hidden (the spec's "hidden page does not poll") and restart the one
  // poller on return — never a second timer. A host without the service (or an
  // older App) is assumed visible throughout.
  try {
    const app = ctx.GetService('App');
    if (app && app.VisibilityChanged && typeof app.VisibilityChanged.Connect === 'function') {
      const connection = app.VisibilityChanged.Connect((isVisible) => {
        if (disposed) return;
        visible = isVisible !== false;
        if (!visible) {
          stop();
          return;
        }
        start();
      });
      connections.push(connection);
    }
  } catch {
    /* no App service (older window / test host): always visible */
  }

  // Disposal: the host fires `ctx.Disposing` and aborts `task.signal` on hot
  // reload / teardown / window close. Hook whichever the host provides so the
  // timer and listeners never outlive the plugin half.
  if (ctx.Disposing && typeof ctx.Disposing.Connect === 'function') {
    connections.push(ctx.Disposing.Connect(() => dispose()));
  }
  /** @type {AbortSignal | undefined} */
  let abortSignal = options.signal;
  if (!abortSignal) {
    try {
      if (typeof task !== 'undefined' && task && task.signal) abortSignal = task.signal;
    } catch {
      abortSignal = undefined;
    }
  }
  if (abortSignal) {
    if (abortSignal.aborted) {
      dispose();
    } else if (typeof abortSignal.addEventListener === 'function') {
      const onAbort = () => dispose();
      abortSignal.addEventListener('abort', onAbort, { once: true });
      detachers.push(() => abortSignal?.removeEventListener?.('abort', onAbort));
    }
  }

  return {
    get state() {
      return state;
    },
    get disposed() {
      return disposed;
    },
    get polling() {
      return timer !== undefined;
    },
    /** The signal's fire count; feed it to `view.Memo` / `view.each` versions. */
    version() {
      return changed.Version();
    },
    changed,
    load,
    start,
    stop,
    dispose
  };
}

module.exports = {
  POLL_MS,
  RPC_ID,
  createSnapshotStore,
  describeError,
  performAction,
  rpcSnapshot,
  sourceFor,
  unwrapRpc
};
