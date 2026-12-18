// Entry-point view builders for the Psychoscript GUI (contract 1.22):
// session-header counts, composer pill, titlebar pill. `init.js` wires them to
// `ctx.AddSlot` / `ctx.AddComposerPill` / `ctx.AddTitlebarItem`; keeping the
// pure derivations here lets tests exercise them without a host.
'use strict';

const ui = require('@opencode/ui');
const core = require('./core.js');
const fmt = require('./format.js');
const interact = require('./interact.js');

/**
 * How many prompts the app itself still queues for this session (`宿主排队`).
 * The 2.6.x `Session` type carries no pending queue, so this probes the legacy
 * optional shape (`SessionRef.server.data.session.pending`) and answers `null`
 * when it is absent (rendered as `n/a`) — never a throw, never a fake 0. A
 * pending object with a `list` method yields the real count (0 for empty).
 * @param {any} ctx
 * @param {string} [sessionId]
 * @returns {number | null}
 */
function hostPendingCount(ctx, sessionId) {
  try {
    const sessions = ctx.GetService('Sessions');
    const routed = sessions && typeof sessions.Routed === 'function' ? sessions.Routed() : undefined;
    const pending =
      (routed &&
        routed.server &&
        routed.server.data &&
        routed.server.data.session &&
        routed.server.data.session.pending) ||
      (routed && routed.pending) ||
      (routed && routed.server && routed.server.data && routed.server.data.pending);
    if (!pending || typeof pending.list !== 'function') return null;
    return core.pendingCountOf(pending, sessionId || (routed && routed.id) || '');
  } catch {
    return null;
  }
}

/**
 * The always-visible session-header status line (`持有 N · 排队 M · 待受保护 K ·
 * 宿主排队 J`). No snapshot and no error → `null` (nothing rendered). An
 * unreachable server reads `collab: n/a` and stays clickable (opens the panel,
 * whose banner carries the reason).
 *
 * @param {any} view
 * @param {{ sessionId?: string, directory?: string }} props
 * @param {{ ctx: any, store: any, t: (key: string, args?: Record<string, any>) => string, version?: string, panelId?: string }} deps
 * @returns {any | null}
 */
function headerCountsNode(view, props, deps) {
  const { ctx, store, t } = deps;
  const snapshot = store ? store.state : undefined;
  const error = snapshot ? snapshot.error : undefined;
  const data = snapshot ? snapshot.data : undefined;
  let label;
  if (error) {
    label = t('header.unreachable');
  } else if (!data) {
    return null;
  } else {
    const counts = core.countsOf(data);
    const sid = props && props.sessionId ? String(props.sessionId) : '';
    const host = hostPendingCount(ctx, sid);
    label = t('header.counts', {
      held: String(counts.held),
      waiting: String(counts.waiting),
      protected: String(counts.protected),
      host: host === null ? t('header.na') : String(host)
    });
  }
  const sessionId = props && props.sessionId ? String(props.sessionId) : undefined;
  return ui.button({
    key: 'collab-header-counts',
    text: label,
    variant: 'ghost-muted',
    size: 'small',
    help: t('header.title'),
    onPress: () =>
      interact.openPanelOrProbe(
        ctx,
        { t, version: deps.version || '0.0.0', panelId: deps.panelId || 'main' },
        sessionId
      )
  });
}

/**
 * The composer pill: this session's held leases and queue places, read from
 * the same snapshot store. Read-only (rows show state, they release nothing).
 * No held/waiting leases for this session → `undefined` (hidden).
 *
 * @param {any} snapshot
 * @param {string} sessionId
 * @param {(key: string, args?: Record<string, any>) => string} t
 * @returns {any | undefined}
 */
function composerPillView(snapshot, sessionId, t) {
  const sid = String(sessionId ?? '');
  if (!snapshot || !sid) return undefined;
  /** @type {any[]} */
  const locks = Array.isArray(snapshot.locks) ? snapshot.locks : [];
  const held = locks.filter(
    /** @type {(lock: any) => boolean} */ lock =>
      Array.isArray(lock.holders) && lock.holders.includes(sid)
  );
  const waiting = locks.filter(
    /** @type {(lock: any) => boolean} */ lock =>
      Array.isArray(lock.waiting) && lock.waiting.includes(sid)
  );
  if (!held.length && !waiting.length) return undefined;
  /** @param {any} lock @returns {number} */
  const place = lock => {
    const list = Array.isArray(lock.waiting) ? lock.waiting : [];
    const index = list.indexOf(sid);
    return index >= 0 ? index + 1 : 0;
  };
  /** @type {(best: number, lock: any) => number} */
  const nearest = (best, lock) => {
    const index = place(lock);
    return index > 0 && (best === 0 || index < best) ? index : best;
  };
  const position = waiting.reduce(nearest, 0);
  const tone = !waiting.length ? 'success' : position <= 1 ? 'warning' : 'danger';
  const label = [
    held.length ? t('pill.held', { count: held.length }) : '',
    waiting.length ? t('pill.waiting', { count: waiting.length }) : ''
  ]
    .filter(Boolean)
    .join(' · ');
  return {
    icon: 'lock',
    tone,
    label,
    title: t('pill.title'),
    rows: [
      ...held.map(lock => ({
        id: `held:${lock.resource}`,
        label: String(lock.resource ?? ''),
        icon: 'lock',
        tone: 'success',
        detail: t('pill.remaining', { ttl: fmt.fmtTtl(lock.expiresInMs) })
      })),
      ...waiting.map(lock => ({
        id: `waiting:${lock.resource}`,
        label: String(lock.resource ?? ''),
        icon: 'lock',
        tone: place(lock) <= 1 ? 'warning' : 'danger',
        detail: t('pill.position', { position: place(lock) })
      }))
    ]
  };
}

/**
 * The titlebar pill: `collab` until a snapshot arrives, then `collab N` with
 * the legacy count (`locks + handoffs + queue`). Never `collab 0` before data.
 *
 * @param {any} store
 * @param {(key: string, args?: Record<string, any>) => string} t
 * @returns {{ label: string, title: string, icon: string }}
 */
function titlebarView(store, t) {
  const snapshot = store ? store.state : undefined;
  const data = snapshot ? snapshot.data : undefined;
  const locks = data && Array.isArray(data.locks) ? data.locks.length : 0;
  const handoffs = data && Array.isArray(data.handoffs) ? data.handoffs.length : 0;
  const queue = data && Array.isArray(data.queue) ? data.queue.length : 0;
  const counts = locks + handoffs + queue;
  return {
    label: data ? `collab ${counts}` : 'collab',
    title: t('titlebar.title'),
    icon: 'lock'
  };
}

module.exports = {
  composerPillView,
  headerCountsNode,
  hostPendingCount,
  titlebarView
};
