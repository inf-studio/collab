// Read-only board UI for the Psychoscript GUI (OpenCode >= 2.6.x).
//
// Renders the snapshot that `store.js` polls: the workspace/session tree, the
// archived fold, spawned rows, orphan rows, the decision inbox, the selected
// session's detail (header, contract block, items) and the status lines. P4
// mounts the relation graph and the action row through `deps.slots` (between
// the contract block and the detail items), so this file keeps the layout's
// order fixed without rendering half-built action buttons.
//
// Declarative `ui.*` nodes only — no DOM, no CSS classes, no Solid. Every list
// is built through `ui.each(items, key, version, build)` with a key derived
// from the row's identity and a version derived from exactly the fields the row
// renders: a 2 s poll that changes nothing keeps every key and version stable,
// a field change rebuilds only that row, and membership changes add/remove
// only the affected keys.
'use strict';

const ui = require('@opencode/ui');
const core = require('./core.js');
const fmt = require('./format.js');
const interact = require('./interact.js');

/** The one split-layout breakpoint (legacy `max-width: 640px`). */
const NARROW_MAX_WIDTH = 640;

/** Contract row labels: core owns the row keys and order, the catalog the words. */
/** @type {Record<string, string>} */
const CONTRACT_LABEL_KEYS = {
  mission: 'panel.contract.mission',
  scope: 'panel.contract.scope',
  progress: 'panel.contract.progress',
  todos: 'panel.contract.todos',
  drift: 'panel.contract.drift'
};

/* ------------------------------------------------------------------ helpers */

/**
 * Flattens child arrays and drops falsey entries (the host skips them anyway).
 * @param {...any} parts
 * @returns {any[]}
 */
function kids(...parts) {
  /** @type {any[]} */
  const out = [];
  for (const part of parts) {
    if (Array.isArray(part)) {
      for (const item of part) out.push(item);
    } else {
      out.push(part);
    }
  }
  return out.filter(item => item !== null && item !== undefined && item !== false);
}

/**
 * @param {any} ctx
 * @returns {string}
 */
function routedId(ctx) {
  try {
    const sessions = ctx.GetService('Sessions');
    const routed = sessions && typeof sessions.Routed === 'function' ? sessions.Routed() : undefined;
    return routed && routed.id ? String(routed.id) : '';
  } catch {
    return '';
  }
}

/** The active locale id (shared with graph/actions/format). */
const localeKey = fmt.localeKey;

/**
 * @param {any} props
 * @returns {boolean}
 */
function isNarrow(props) {
  if (!props) return false;
  if (props.placement === 'mobile') return true;
  return typeof props.width === 'number' && props.width > 0 && props.width <= NARROW_MAX_WIDTH;
}

/**
 * @param {any[]} board
 * @param {string | null} sid
 * @returns {any | undefined}
 */
function findSession(board, sid) {
  if (!sid) return undefined;
  for (const group of board) {
    for (const session of group.sessions) if (session.sid === sid) return session;
    for (const session of group.archived) if (session.sid === sid) return session;
  }
  return undefined;
}

/* -------------------------------------------------------------- session tree */

/** Left indent per tree level (points); the base row padding is 4. */
const TREE_INDENT = 14;

/**
 * Deterministic sibling order: busy first, then sid (same rule `buildBoard`
 * uses for active sessions).
 * @param {any} left
 * @param {any} right
 */
function compareSessions(left, right) {
  return (
    Number(Boolean(right && right.busy)) - Number(Boolean(left && left.busy)) ||
    String(left && left.sid).localeCompare(String(right && right.sid))
  );
}

/**
 * Builds the per-workspace session tree from the board's **active** sessions
 * (`BoardSession.parent`, passed through by `core/board.ts`).
 *
 * - Only a parent that is also an active session of the same group makes an
 *   edge; missing / archived / cross-workspace / self parents fall back to a
 *   root (no cross-workspace nesting).
 * - Roots and siblings sort by `compareSessions`; children are emitted in
 *   depth-first pre-order with their depth.
 * - After the real roots, any still-unvisited session (a self/multi-node cycle)
 *   becomes a top-level root in the same deterministic order, so every session
 *   appears exactly once and no traversal can loop.
 * - `descendants` counts every nested child (used by the fold indicator).
 * @param {any[]} sessions
 * @returns {any[]} root nodes `{ sid, session, depth, children, descendants }`
 */
function buildSessionTree(sessions) {
  const list = Array.isArray(sessions) ? sessions : [];
  /** @type {Map<string, any>} */
  const bySid = new Map();
  for (const session of list) {
    if (!session || !session.sid) continue;
    const sid = String(session.sid);
    if (!bySid.has(sid)) bySid.set(sid, session);
  }
  const entries = [...bySid.values()].sort(compareSessions);
  /** @type {Map<string, any[]>} */
  const childrenOf = new Map();
  /** @type {any[]} */
  const roots = [];
  for (const session of entries) {
    const sid = String(session.sid);
    const parent = session.parent ? String(session.parent) : '';
    if (parent && parent !== sid && bySid.has(parent)) {
      const siblings = childrenOf.get(parent);
      if (siblings) siblings.push(session);
      else childrenOf.set(parent, [session]);
    } else {
      roots.push(session);
    }
  }
  for (const siblings of childrenOf.values()) siblings.sort(compareSessions);


  /** @type {Set<string>} */
  const visited = new Set();
  /** @param {any} session @param {number} depth */
  const visit = (session, depth) => {
    const sid = String(session.sid);
    visited.add(sid);
    const node =
      /** @type {{ sid: string, session: any, depth: number, children: any[], descendants: number }} */ ({
        sid,
        session,
        depth,
        children: [],
        descendants: 0
      });
    for (const child of childrenOf.get(sid) || []) {
      if (visited.has(String(child.sid))) continue;
      node.children.push(visit(child, depth + 1));
    }
    node.descendants = node.children.reduce((total, child) => total + 1 + child.descendants, 0);
    return node;
  };

  /** @type {any[]} */
  const treeRoots = [];
  for (const session of roots) {
    if (visited.has(String(session.sid))) continue;
    treeRoots.push(visit(session, 0));
  }
  for (const session of entries) {
    if (visited.has(String(session.sid))) continue;
    treeRoots.push(visit(session, 0));
  }
  return treeRoots;
}

/* ------------------------------------------------- finished children (bulk) */

/** Action ids shared with `actions.js` (arm lookup only). */
const BULK_ACTION = 'archiveChildren';
const ARCHIVE_HANDOFF_ID = 'archiveHandoff';
const RESTORE_HANDOFF_ID = 'restoreHandoff';

/**
 * R2.1: a finished child session is eligible for one-click archive when it has
 * a parent, is active, not busy, not the routed/current or locally selected
 * session, is not protected, and has no open hand-off / lease / owner-queue
 * item. The snapshot `protected` marker is a read-only prefilter; the server
 * still refuses protected targets as the final guard.
 * @param {any} session
 * @param {string} current
 * @param {string} [selected]
 * @returns {boolean}
 */
function isFinishedChildCandidate(session, current, selected) {
  if (!session || !session.sid) return false;
  if (!session.parent) return false;
  if (session.archived) return false;
  if (session.busy) return false;
  if (session.protected) return false;
  const sid = String(session.sid);
  if (current && sid === String(current)) return false;
  if (selected && sid === String(selected)) return false;
  if ((session.handoffs || []).length > 0) return false;
  if ((session.locks || []).length > 0) return false;
  if ((session.queue || []).length > 0) return false;
  return true;
}

/**
 * All eligible finished children of one workspace (active sessions only),
 * stable sid order.
 * @param {any} group
 * @param {string} current
 * @param {string} [selected]
 * @returns {any[]}
 */
function workspaceFinishedChildSessions(group, current, selected) {
  /** @type {any[]} */
  const sessions = Array.isArray(group && group.sessions) ? group.sessions : [];
  return sessions
    .filter(
      /** @param {any} session */
      session => isFinishedChildCandidate(session, current, selected)
    )
    .sort(
      /** @param {any} left @param {any} right */
      (left, right) => String(left.sid).localeCompare(String(right.sid))
    );
}

/**
 * All eligible finished children across every workspace (board order = sorted
 * workspace, then sid).
 * @param {any[]} board
 * @param {string} current
 * @param {string} [selected]
 * @returns {any[]}
 */
function allFinishedChildSessions(board, current, selected) {
  /** @type {any[]} */
  const out = [];
  for (const group of Array.isArray(board) ? board : []) {
    for (const session of workspaceFinishedChildSessions(group, current, selected)) out.push(session);
  }
  return out;
}

/**
 * R2.2 parent detail scope: every multi-level descendant of `rootSid` along
 * same-workspace active `parent` links (cycle-safe, root itself excluded),
 * filtered by R2.1, stable sid order.
 * @param {any[]} board
 * @param {string} current
 * @param {string} rootSid
 * @param {string} [selected]
 * @returns {any[]}
 */
function descendantFinishedChildSessions(board, current, rootSid, selected) {
  const root = String(rootSid ?? '');
  if (!root) return [];
  /** @type {any | undefined} */
  let group;
  for (const candidate of Array.isArray(board) ? board : []) {
    const inActive = (candidate.sessions || []).some(
      /** @param {any} session */
      session => String(session.sid) === root
    );
    const inArchived = (candidate.archived || []).some(
      /** @param {any} session */
      session => String(session.sid) === root
    );
    if (inActive || inArchived) {
      group = candidate;
      break;
    }
  }
  if (!group) return [];
  const active = Array.isArray(group.sessions) ? group.sessions : [];
  /** @type {Map<string, any[]>} */
  const childrenOf = new Map();
  for (const session of active) {
    const sid = String(session && session.sid ? session.sid : '');
    const parent = session && session.parent ? String(session.parent) : '';
    if (!sid || !parent || parent === sid) continue;
    const siblings = childrenOf.get(parent);
    if (siblings) siblings.push(session);
    else childrenOf.set(parent, [session]);
  }
  /** @type {Set<string>} */
  const visited = new Set([root]);
  /** @type {string[]} */
  const queue = [root];
  /** @type {any[]} */
  const out = [];
  while (queue.length > 0) {
    const cursor = queue.shift();
    if (cursor === undefined) break;
    for (const child of childrenOf.get(cursor) || []) {
      const sid = String(child.sid);
      if (visited.has(sid)) continue;
      visited.add(sid);
      queue.push(sid);
      if (isFinishedChildCandidate(child, current, selected)) out.push(child);
    }
  }
  return out.sort((left, right) => String(left.sid).localeCompare(String(right.sid)));
}

/**
 * Read the action row's public state when a host wired it through `slots`.
 * @param {any} deps
 */
function actionUiOf(deps) {
  /** @type {any} */
  let raw = null;
  try {
    if (deps && deps.slots && typeof deps.slots.actionUi === 'function') {
      raw = deps.slots.actionUi();
    }
  } catch {
    raw = null;
  }
  return {
    busy: raw && raw.busy ? String(raw.busy) : null,
    armed: raw && raw.armed ? raw.armed : null,
    enabled: !raw || raw.enabled !== false
  };
}

/**
 * Per-scope sidebar action fingerprint (arm in one scope never rebuilds another).
 * @param {any} deps
 * @param {string} scopeKey
 * @param {any} ui
 */
function sidebarActionVersion(deps, scopeKey, ui) {
  let slotVersion = '';
  try {
    if (deps && deps.slots && typeof deps.slots.sidebarVersion === 'function') {
      slotVersion = String(deps.slots.sidebarVersion(scopeKey));
    }
  } catch {
    slotVersion = '';
  }
  const armed = ui.armed && ui.armed.sid === scopeKey ? [ui.armed.id, ui.armed.sid, ui.armed.kind] : null;
  return [slotVersion, ui.busy, ui.enabled, armed];
}

/* --------------------------------------------------------------- panel state */

/**
 * Window-local UI state (not snapshot data): selection, selected workspace,
 * archived folds and the decision inbox fold. A 2 s poll replacing `data` can
 * never reset any of it. Mutations fire the local signal so the host redraws;
 * rows whose visible state changed rebuild through their versions.
 *
 * The selection is cleared (with the legacy toast) only when the snapshot no
 * longer contains it — a poll with no data (loading / failed) is not a
 * disappearance.
 *
 * @param {any} ctx
 * @param {any} store
 * @param {{ t?: (key: string, args?: Record<string, any>) => string }} [deps]
 */
function createPanelState(ctx, store, deps) {
  /** @param {string} key @returns {string} */
  const fallbackT = key => key;
  const t = deps && typeof deps.t === 'function' ? deps.t : fallbackT;
  const local = ctx.CreateSignal();
  /** @type {{ selected: string | null, selectedWorkspace: string | null, expanded: Set<string>, decisionOpen: boolean, revealKey: string | null }} */
  const data = {
    selected: null,
    selectedWorkspace: null,
    expanded: new Set(),
    decisionOpen: false,
    revealKey: null
  };
  let disposed = false;
  /** @type {any[]} */
  const connections = [];

  const emit = () => {
    if (!disposed) local.Fire();
  };
  /** @param {string} key */
  const toast = key => {
    interact.toastShow(ctx, { title: t('panel.title'), description: t(key), variant: 'default' });
  };

  /** @param {string} sid */
  const select = sid => {
    data.selected = data.selected === sid ? null : sid;
    data.selectedWorkspace = null;
    emit();
  };
  /** Absolute selection (graph node click semantics, P4). @param {string} sid */
  const pickSession = sid => {
    data.selected = sid;
    data.selectedWorkspace = null;
    emit();
  };
  /** @param {string} workspace */
  const selectWorkspace = workspace => {
    data.selectedWorkspace = data.selectedWorkspace === workspace ? null : workspace;
    data.selected = null;
    emit();
  };
  const back = () => {
    data.selected = null;
    data.selectedWorkspace = null;
    emit();
  };
  /** @param {string} key */
  const toggleExpanded = key => {
    if (data.expanded.has(key)) data.expanded.delete(key);
    else data.expanded.add(key);
    emit();
  };
  const toggleDecisions = () => {
    data.decisionOpen = !data.decisionOpen;
    emit();
  };

  /**
   * Auto-expands the ancestor chain of the routed (`current`) and selected
   * session, default-collapsed tree nodes otherwise. The reveal signature
   * includes each target's resolved ancestor chain in the current board, so:
   *
   *  - an empty / partial first snapshot never locks the signature (the target
   *    or a later-appearing parent changes the chain → next render reveals);
   *  - a parent session appearing on a later poll (root → child topology)
   *    changes the chain and reveals once;
   *  - a user who collapses a node by hand keeps it collapsed across 2 s polls
   *    while the chain is unchanged.
   *
   * Never calls `emit()`: callers run this during render, before the sidebar
   * rows are derived.
   * @param {any[]} board
   * @param {string} current
   */
  const syncTreeReveal = (board, current) => {
    const routed = current ? String(current) : '';
    const selected = data.selected ? String(data.selected) : '';
    /** @type {Map<string, string[] | null>} target → resolved ancestor sids (nearest first) */
    const chains = new Map();
    /** @param {string} target @returns {string[] | null} */
    const chainFor = target => {
      for (const group of Array.isArray(board) ? board : []) {
        /** @type {Map<string, any>} */
        const active = new Map();
        for (const session of group.sessions || []) {
          if (session && session.sid) active.set(String(session.sid), session);
        }
        if (!active.has(target)) continue;
        /** @type {string[]} */
        const chain = [];
        /** @type {Set<string>} */
        const seen = new Set([target]);
        let parent = active.get(target).parent ? String(active.get(target).parent) : '';
        while (parent && active.has(parent) && !seen.has(parent)) {
          chain.push(parent);
          seen.add(parent);
          const node = active.get(parent);
          parent = node && node.parent ? String(node.parent) : '';
        }
        return chain;
      }
      return null;
    };
    /** @type {string[]} */
    const targets = [];
    if (routed) targets.push(routed);
    if (selected && selected !== routed) targets.push(selected);
    for (const target of targets) chains.set(target, chainFor(target));
    /** @param {string} target */
    const chainSig = target => {
      if (!target) return '';
      const chain = chains.get(target);
      return chain ? chain.join(',') : '?';
    };
    const signature = `${routed}\u0000${selected}\u0000${chainSig(routed)}\u0000${chainSig(selected)}`;
    if (data.revealKey === signature) return;
    data.revealKey = signature;
    for (const chain of chains.values()) {
      if (!chain) continue;
      for (const ancestor of chain) data.expanded.add(`tree:${ancestor}`);
    }
  };

  function checkGone() {
    if (disposed) return;
    const snapshot = store && store.state ? store.state.data : undefined;
    if (!snapshot) return;
    const board = core.buildBoard(snapshot, [], Date.now(), routedId(ctx));
    if (data.selected !== null) {
      if (!findSession(board, data.selected)) {
        data.selected = null;
        toast('panel.selectedGone');
        emit();
      }
    }
    if (data.selectedWorkspace !== null) {
      if (!board.some(group => group.workspace === data.selectedWorkspace)) {
        data.selectedWorkspace = null;
        toast('panel.workspaceGone');
        emit();
      }
    }
  }

  const controller = {
    get selected() {
      return data.selected;
    },
    get selectedWorkspace() {
      return data.selectedWorkspace;
    },
    get decisionOpen() {
      return data.decisionOpen;
    },
    /** @param {string} key */
    isExpanded: key => data.expanded.has(key),
    get revealKey() {
      return data.revealKey;
    },
    version: () => local.Version(),
    select,
    pickSession,
    selectWorkspace,
    back,
    toggleExpanded,
    toggleDecisions,
    syncTreeReveal,
    checkGone,
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const connection of connections) {
        try {
          connection?.Disconnect?.();
        } catch {
          /* already disconnected */
        }
      }
      connections.length = 0;
    }
  };

  if (store && store.changed && typeof store.changed.Connect === 'function') {
    connections.push(store.changed.Connect(checkGone));
  }
  if (ctx.Disposing && typeof ctx.Disposing.Connect === 'function') {
    connections.push(ctx.Disposing.Connect(() => controller.dispose()));
  }
  return controller;
}

/* ------------------------------------------------------------------- rows */

/**
 * @param {any} lock
 * @param {string} current
 */
function lockVersionParts(lock, current) {
  /** @type {string[]} */
  const holders = Array.isArray(lock.holders) ? lock.holders : [];
  /** @type {string[]} */
  const waiting = Array.isArray(lock.waiting) ? lock.waiting : [];
  return [
    'lock',
    lock.resource,
    lock.kind,
    lock.mode,
    holders,
    lock.waiters ?? 0,
    waiting,
    lock.expiresInMs ?? 0,
    lock.reason ?? '',
    Boolean(lock.stale),
    holders.includes(current),
    waiting.includes(current)
  ];
}

/** @param {any} handoff */
function handoffVersionParts(handoff) {
  return [
    'handoff',
    handoff.bid,
    handoff.state,
    handoff.ageMs,
    handoff.priority ?? '',
    Boolean(handoff.archived),
    handoff.freeze ? [handoff.freeze.scope, handoff.freeze.until, handoff.freeze.reason] : null,
    handoff.title ?? '',
    handoff.from ?? '',
    handoff.claimBy ?? '',
    handoff.workspace ?? ''
  ];
}

/** @param {any} item */
function queueVersionParts(item) {
  return [
    'queue',
    item.queueId,
    item.target,
    Boolean(item.seen),
    item.priority ?? '',
    item.ageMs,
    item.summary ?? ''
  ];
}

/** @param {any} spawn */
function spawnVersionParts(spawn) {
  return ['spawn', spawn.sid, spawn.state, Boolean(spawn.archived), spawn.title ?? ''];
}

/**
 * Session badges (held / waiting / handoffs / queue + archived / frozen /
 * urgent), matching the legacy row's wording and order.
 * @param {any} session
 * @param {(key: string, args?: Record<string, any>) => string} t
 * @returns {any[]}
 */
function sessionBadges(session, t) {
  const badges = session && session.badges ? session.badges : {};
  const out = [];
  if ((Number(badges.held) || 0) > 0) {
    out.push(ui.badge({ key: 'badge:held', text: `🔒${badges.held}`, variant: 'success', help: t('panel.badgeHeld') }));
  }
  if ((Number(badges.waiting) || 0) > 0) {
    out.push(ui.badge({ key: 'badge:waiting', text: `⏳${badges.waiting}`, variant: 'warning', help: t('panel.badgeWaiting') }));
  }
  if ((Number(badges.handoffs) || 0) > 0) {
    out.push(
      ui.badge({ key: 'badge:handoffs', text: `‹${badges.handoffs}›`, variant: 'neutral', help: t('panel.badgeHandoffs') })
    );
  }
  if ((Number(badges.queue) || 0) > 0) {
    out.push(ui.badge({ key: 'badge:queue', text: `⇢${badges.queue}`, variant: 'neutral', help: t('panel.badgeQueue') }));
  }
  if (session.archived) {
    out.push(ui.badge({ key: 'badge:archived', text: '[archived]', variant: 'subtle' }));
  }
  if (session.protected) {
    out.push(
      ui.badge({
        key: 'badge:protected',
        text: '[protected]',
        variant: 'danger',
        help: t('panel.badgeProtected')
      })
    );
  }
  if (session.frozen) {
    out.push(
      ui.badge({
        key: 'badge:frozen',
        text: '[frozen]',
        variant: 'danger',
        help: fmt.freezeTitle(session.frozen)
      })
    );
  }
  if (session.urgent) {
    out.push(ui.badge({ key: 'badge:urgent', text: '[urgent]', variant: 'warning' }));
  }
  return out;
}

/**
 * @param {any} contract
 * @returns {any | null}
 */
function contractBadgeNode(contract) {
  const badge = core.contractBadge(contract);
  if (!badge) return null;
  const variant =
    badge.tone === 'danger'
      ? 'danger'
      : badge.tone === 'warning'
        ? 'warning'
        : badge.tone === 'info'
          ? 'accent'
          : 'neutral';
  const text = `${badge.glyph}${badge.count === undefined ? '' : badge.count}`;
  return ui.badge({ key: 'contract-badge', text, variant, mono: true, help: badge.title });
}

/**
 * @param {any} lock
 * @param {string} current
 * @param {(key: string, args?: Record<string, any>) => string} t
 * @param {string} keyPrefix
 * @param {string} keySuffix
 */
function lockRow(lock, current, t, keyPrefix, keySuffix) {
  /** @type {string[]} */
  const holders = Array.isArray(lock.holders) ? lock.holders : [];
  /** @type {string[]} */
  const waiting = Array.isArray(lock.waiting) ? lock.waiting : [];
  const mine = holders.includes(current) || waiting.includes(current);
  const color = !holders.length
    ? 'text-weaker'
    : holders.includes(current)
      ? 'status-success'
      : lock.mode === 'shared'
        ? 'status-success'
        : 'status-danger';
  const children = [
    ui.text(String(lock.resource ?? ''), {
      key: 'lock-resource',
      mono: true,
      size: 11,
      color,
      truncate: true,
      noWrap: true
    }),
    ui.text(String(lock.mode ?? ''), { key: 'lock-mode', size: 11, color: 'text-weak', noWrap: true })
  ];
  if (holders.length) {
    children.push(
      ui.text(holders.map(sid => fmt.shortSid(sid)).join(', '), {
        key: 'lock-holders',
        mono: true,
        size: 11,
        noWrap: true
      })
    );
    children.push(
      ui.text(t('panel.remaining', { ttl: fmt.fmtTtl(lock.expiresInMs) }), {
        key: 'lock-ttl',
        size: 11,
        color: 'text-weak',
        noWrap: true
      })
    );
  } else {
    children.push(ui.text(t('panel.free'), { key: 'lock-free', size: 11, color: 'text-weak', noWrap: true }));
  }
  if ((Number(lock.waiters) || 0) > 0) {
    children.push(
      ui.badge({
        key: 'lock-waiting',
        text: t('panel.waiting', { count: Number(lock.waiters) || 0 }),
        variant: 'warning'
      })
    );
  }
  if (mine) children.push(ui.badge({ key: 'lock-mine', text: t('panel.mine'), variant: 'neutral' }));
  return ui.row(
    { key: keyPrefix + keySuffix, gap: 6, align: 'center', wrap: true, help: lock.reason ?? lock.resource ?? undefined },
    children
  );
}

/**
 * @param {any} handoff
 * @param {(key: string, args?: Record<string, any>) => string} t
 * @param {string} keyPrefix
 * @param {string} keySuffix
 */
function handoffRow(handoff, t, keyPrefix, keySuffix) {
  const children = [
    ui.text(String(handoff.bid ?? ''), { key: 'handoff-bid', mono: true, size: 11, noWrap: true }),
    ui.badge({ key: 'handoff-state', text: String(handoff.state ?? ''), variant: 'neutral' })
  ];
  if (handoff.priority === 'urgent') {
    children.push(ui.badge({ key: 'handoff-urgent', text: 'urgent', variant: 'warning' }));
  }
  if (handoff.archived) {
    children.push(ui.badge({ key: 'handoff-archived', text: '[archived]', variant: 'subtle' }));
  }
  if (handoff.freeze) {
    children.push(
      ui.badge({ key: 'handoff-frozen', text: 'frozen', variant: 'danger', help: fmt.freezeTitle(handoff.freeze) })
    );
  }
  children.push(ui.text(fmt.fmtTtl(handoff.ageMs), { key: 'handoff-age', size: 11, color: 'text-weak', noWrap: true }));
  children.push(
    ui.text(String(handoff.title ?? ''), {
      key: 'handoff-title',
      size: 11,
      color: 'text-weak',
      truncate: true,
      noWrap: true
    })
  );
  return ui.row({ key: keyPrefix + keySuffix, gap: 6, align: 'center', wrap: true, help: handoff.bid }, children);
}

/**
 * Interactive unclaimed hand-off row: click toggles the expanded detail
 * (bid/state/flags/age/title summary + from/claimBy/workspace, copy bid, and
 * the record-level archive/restore action when actions are enabled).
 * @param {any} handoff
 * @param {{
 *   t: any,
 *   ctx: any,
 *   deps: any,
 *   expanded: boolean,
 *   archived: boolean,
 *   actionsOn: boolean,
 *   busy: string | null,
 *   armed: any,
 *   onToggle: () => void
 * }} opts
 */
function orphanHandoffRow(handoff, opts) {
  const { t, ctx, deps, expanded, archived, actionsOn, busy, armed, onToggle } = opts;
  const bid = String(handoff.bid ?? '');
  const summaryChildren = [
    ui.text(expanded ? '▾' : '▸', { key: 'handoff-expand', size: 11, color: 'text-weak', noWrap: true }),
    ui.text(bid, { key: 'handoff-bid', mono: true, size: 11, noWrap: true }),
    ui.badge({ key: 'handoff-state', text: String(handoff.state ?? ''), variant: 'neutral' })
  ];
  if (handoff.priority === 'urgent') {
    summaryChildren.push(ui.badge({ key: 'handoff-urgent', text: 'urgent', variant: 'warning' }));
  }
  if (handoff.archived) {
    summaryChildren.push(ui.badge({ key: 'handoff-archived', text: '[archived]', variant: 'subtle' }));
  }
  if (handoff.freeze) {
    summaryChildren.push(
      ui.badge({ key: 'handoff-frozen', text: 'frozen', variant: 'danger', help: fmt.freezeTitle(handoff.freeze) })
    );
  }
  summaryChildren.push(
    ui.text(fmt.fmtTtl(handoff.ageMs), { key: 'handoff-age', size: 11, color: 'text-weak', noWrap: true })
  );
  summaryChildren.push(
    ui.text(String(handoff.title ?? ''), {
      key: 'handoff-title',
      size: 11,
      color: 'text-weak',
      truncate: true,
      noWrap: true
    })
  );
  const summary = ui.row(
    { key: 'handoff-summary', gap: 6, align: 'center', wrap: true },
    summaryChildren
  );
  /** @type {any[]} */
  const body = [summary];
  if (expanded) {
    /**
     * @param {string} labelKey
     * @param {any} value
     */
    const field = (labelKey, value) =>
      ui.text(`${t(labelKey)}: ${value ? String(value) : '-'}`, {
        key: `handoff-field:${labelKey}`,
        size: 11,
        color: 'text-weak',
        noWrap: true,
        truncate: true
      });
    body.push(
      ui.row({ key: 'handoff-fields', gap: 8, align: 'center', wrap: true }, [
        field('panel.handoffFrom', handoff.from),
        field('panel.handoffClaimBy', handoff.claimBy),
        field('panel.handoffWorkspace', handoff.workspace)
      ])
    );
    /** @type {any[]} */
    const buttons = [
      ui.button({
        key: `orphan-handoff-copy:${bid}`,
        text: t('row.copyBid'),
        variant: 'neutral',
        size: 'small',
        help: `${bid} · ${t('row.copyBidHint')}`,
        onPress: () => interact.copyBid(ctx, t, bid)
      })
    ];
    if (actionsOn) {
      const restore = archived === true;
      const id = restore ? RESTORE_HANDOFF_ID : ARCHIVE_HANDOFF_ID;
      const isArmed = Boolean(armed && armed.id === id && armed.sid === bid);
      const baseText = t(restore ? 'action.restoreHandoff' : 'action.archiveHandoff');
      buttons.push(
        ui.button({
          key: restore ? `orphan-handoff-restore:${bid}` : `orphan-handoff-archive:${bid}`,
          text: isArmed ? `${t('action.armed')} ${baseText}` : baseText,
          variant: restore ? 'neutral' : 'danger',
          size: 'small',
          disabled: busy !== null,
          help: `${baseText} · ${bid}`,
          onPress: () => {
            const fn = deps && deps.slots ? deps.slots.handoffArchive : undefined;
            if (typeof fn === 'function') fn(bid, restore);
          }
        })
      );
    }
    body.push(ui.row({ key: 'handoff-actions', gap: 6, align: 'center', wrap: true }, buttons));
  }
  return ui.box(
    {
      key: archived ? `orphan-archived-handoff-row:${bid}` : `orphan-handoff-row:${bid}`,
      role: 'button',
      cursor: 'pointer',
      radius: 4,
      px: 4,
      py: 2,
      hover: 'surface-hover',
      help: `${bid} · ${t('panel.handoffToggle')}`,
      onPress: onToggle
    },
    [ui.col({ key: 'handoff-body', gap: 2, minW: 0 }, body)]
  );
}

/**
 * @param {any} item
 * @param {(key: string, args?: Record<string, any>) => string} t
 * @param {string} keyPrefix
 * @param {string} keySuffix
 */
function queueRow(item, t, keyPrefix, keySuffix) {
  const children = [
    ui.text(String(item.queueId ?? ''), { key: 'queue-id', mono: true, size: 11, noWrap: true }),
    ui.text(fmt.shortSid(item.target), { key: 'queue-target', mono: true, size: 11, color: 'text-weak', noWrap: true }),
    ui.badge({
      key: 'queue-seen',
      text: item.seen ? t('panel.seen') : t('panel.pending'),
      variant: 'neutral'
    })
  ];
  if (item.priority === 'urgent') {
    children.push(ui.badge({ key: 'queue-urgent', text: '[urgent]', variant: 'warning' }));
  }
  children.push(ui.text(fmt.fmtTtl(item.ageMs), { key: 'queue-age', size: 11, color: 'text-weak', noWrap: true }));
  children.push(
    ui.text(String(item.summary ?? ''), {
      key: 'queue-summary',
      size: 11,
      color: 'text-weak',
      truncate: true,
      noWrap: true
    })
  );
  return ui.row({ key: keyPrefix + keySuffix, gap: 6, align: 'center', wrap: true, help: item.queueId }, children);
}

/**
 * @param {any} child
 * @param {(key: string, args?: Record<string, any>) => string} t
 * @param {string} keyPrefix
 * @param {string} keySuffix
 */
function spawnRow(child, t, keyPrefix, keySuffix) {
  const children = [
    ui.text('↳', { key: 'spawn-mark', size: 11, color: 'text-weak' }),
    ui.text(fmt.shortSid(child.sid), { key: 'spawn-sid', mono: true, size: 11, color: 'text-weak', noWrap: true }),
    ui.badge({ key: 'spawn-state', text: String(child.state ?? ''), variant: 'neutral' })
  ];
  if (child.archived) {
    children.push(ui.badge({ key: 'spawn-archived', text: '[archived]', variant: 'subtle' }));
  }
  if (child.title) {
    children.push(
      ui.text(String(child.title), {
        key: 'spawn-title',
        size: 11,
        color: 'text-weak',
        truncate: true,
        noWrap: true
      })
    );
  }
  return ui.row({ key: keyPrefix + keySuffix, gap: 6, align: 'center', wrap: true, help: child.sid }, children);
}

/**
 * @param {any} session
 * @param {{
 *   selected: boolean,
 *   current: string,
 *   t: any,
 *   ctx: any,
 *   store: any,
 *   onSelect: () => void,
 *   locale?: string,
 *   tree?: {
 *     depth: number,
 *     hasChildren: boolean,
 *     expanded: boolean,
 *     descendants: number,
 *     onToggle: () => void
 *   },
 *   protect?: {
 *     armed?: boolean,
 *     disabled?: boolean,
 *     help?: string,
 *     onPress?: () => void
 *   }
 * }} opts
 */
function sessionRowNode(session, opts) {
  const { selected, current, t, ctx, store, onSelect } = opts;
  const tree = opts.tree || null;
  const depth = tree && typeof tree.depth === 'number' ? tree.depth : 0;
  const toggleNode =
    tree && tree.hasChildren
      ? ui.box(
          {
            key: 'session-tree-toggle',
            role: 'button',
            cursor: 'pointer',
            px: 2,
            radius: 2,
            minW: 28,
            shrink: false,
            hover: 'surface-hover',
            help: t('panel.treeToggle', { count: tree.descendants }),
            onPress: () => tree.onToggle()
          },
          [
            ui.text(`${tree.expanded ? '▾' : '▸'} ${tree.descendants}`, {
              key: 'session-tree-toggle-text',
              size: 11,
              color: 'text-weak',
              noWrap: true
            })
          ]
        )
      : ui.box({ key: 'session-tree-spacer', minW: 28, shrink: false }, []);
  const titleBox = ui.box(
    {
      key: 'session-title',
      role: 'button',
      cursor: 'pointer',
      shrink: true,
      help: `${session.title} · ${t('row.jumpHint')}`,
      onPress: () => interact.jumpToSession(ctx, store, t, session.sid, 'row.jumpFailed')
    },
    [
      ui.text(String(session.title ?? ''), {
        key: 'session-title-text',
        weight: selected ? 'semibold' : 'regular',
        truncate: true,
        noWrap: true
      })
    ]
  );
  const sidBox = ui.box(
    {
      key: 'session-sid',
      role: 'button',
      cursor: 'pointer',
      help: `${session.sid} · ${t('row.copyHint')}`,
      onPress: () => interact.copySid(ctx, t, session.sid)
    },
    [
      ui.text(fmt.shortSid(session.sid), {
        key: 'session-sid-text',
        mono: true,
        size: 11,
        color: 'text-weak',
        noWrap: true
      })
    ]
  );
  const main = ui.row(
    { key: 'session-main', gap: 6, align: 'center', wrap: true },
    kids(
      titleBox,
      session.sid === current
        ? ui.badge({ key: 'session-current', text: t('panel.current'), variant: 'success' })
        : null,
      sessionBadges(session, t)
    )
  );
  const protect = opts.protect || null;
  const protectButton = protect
    ? ui.button({
        key: `session-protect:${session.sid}`,
        text: protect.armed
          ? `${t('action.armed')} ${t(session.protected ? 'action.unprotect' : 'action.protect')}`
          : t(session.protected ? 'action.unprotect' : 'action.protect'),
        variant: 'neutral',
        size: 'small',
        disabled: Boolean(protect.disabled),
        help: protect.help,
        onPress: () => {
          if (typeof protect.onPress === 'function') protect.onPress();
        }
      })
    : null;
  const meta = ui.row(
    { key: 'session-meta', gap: 6, align: 'center', wrap: true },
    kids(
      ui.badge({ key: 'session-agent', text: String(session.agent ?? ''), variant: 'neutral' }),
      sidBox,
      contractBadgeNode(session.contract),
      protectButton
    )
  );
  const dot = ui.box({
    key: 'session-dot',
    w: 6,
    h: 6,
    radius: 999,
    mt: 4,
    fill: session.busy ? 'status-success' : 'text-weaker',
    opacity: session.busy ? 1 : 0.35
  });
  return ui.box(
    {
      key: `session-row:${session.sid}`,
      role: 'button',
      selected: Boolean(selected),
      cursor: 'pointer',
      radius: 4,
      pl: 4 + depth * TREE_INDENT,
      pr: 4,
      py: 2,
      hover: 'surface-hover',
      help: session.sid,
      onPress: onSelect
    },
    [
      ui.row({ key: 'session-inner', gap: 6, align: 'start', minW: 0 }, [
        toggleNode,
        ui.text(selected ? '›' : '·', { key: 'session-caret', size: 11, color: 'text-weak', w: 10 }),
        dot,
        ui.col({ key: 'session-body', gap: 1, grow: 1, minW: 0 }, [main, meta])
      ])
    ]
  );
}

/**
 * @param {any} group
 * @param {{
 *   selectedWorkspace: string | null,
 *   t: any,
 *   onSelectWorkspace: (workspace: string) => void,
 *   deps?: any,
 *   childTargets?: any[],
 *   actionsOn?: boolean,
 *   ui?: any
 * }} opts
 */
function workspaceRowNode(group, opts) {
  const { selectedWorkspace, t, onSelectWorkspace, deps, childTargets, actionsOn, ui: actionUi } = opts;
  const label = fmt.workspaceLabel(group.workspace) || t('panel.global');
  const countsText = t('panel.workspaceCounts', {
    sessions: group.counts.sessions,
    locks: group.counts.locks,
    handoffs: group.counts.handoffs,
    archived: group.counts.archived
  });
  const name = ui.box(
    {
      key: 'workspace-name',
      role: 'button',
      cursor: 'pointer',
      radius: 4,
      px: 2,
      selected: selectedWorkspace === group.workspace,
      shrink: true,
      help: group.workspace || undefined,
      onPress: () => onSelectWorkspace(group.workspace)
    },
    [
      ui.text(label, {
        key: 'workspace-label',
        weight: 'semibold',
        truncate: true,
        noWrap: true
      })
    ]
  );
  /** @type {any[]} */
  const rowChildren = [
    name,
    ui.text(countsText, { key: 'workspace-counts', size: 11, color: 'text-weak', noWrap: true })
  ];
  const targets = Array.isArray(childTargets) ? childTargets : [];
  if (actionsOn && targets.length > 0) {
    const scopeKey = `workspace:${group.workspace}`;
    const armed = Boolean(actionUi && actionUi.armed && actionUi.armed.id === BULK_ACTION && actionUi.armed.sid === scopeKey);
    const baseText = t('action.archiveChildrenCount', { count: targets.length });
    rowChildren.push(
      ui.button({
        key: `workspace-archive-children:${group.workspace}`,
        text: armed ? `${t('action.armed')} ${baseText}` : baseText,
        variant: 'neutral',
        size: 'small',
        disabled: Boolean(actionUi && actionUi.busy !== null),
        help: t('action.archiveChildrenHelp'),
        onPress: () => {
          const fn = deps && deps.slots ? deps.slots.archiveChildren : undefined;
          if (typeof fn === 'function') fn(targets, { scopeKey, scopeLabel: label });
        }
      })
    );
  }
  return ui.row(
    { key: `workspace-row:${group.workspace}`, gap: 8, align: 'center', wrap: true, mt: 6 },
    rowChildren
  );
}

/**
 * @param {any} group
 * @param {boolean} expanded
 * @param {number} count
 * @param {any} t
 * @param {() => void} onToggle
 */
function archivedToggleNode(group, expanded, count, t, onToggle) {
  return ui.box(
    {
      key: `arch-toggle-row:${group.workspace}`,
      role: 'button',
      cursor: 'pointer',
      radius: 4,
      px: 4,
      py: 2,
      hover: 'surface-hover',
      onPress: onToggle
    },
    [
      ui.text(`${expanded ? '▾' : '▸'} ${t('panel.archived', { count })}`, {
        key: 'arch-toggle-text',
        size: 11,
        color: 'text-weak',
        noWrap: true,
        truncate: true
      })
    ]
  );
}

/** @param {any} session @param {any} opts */
function sessionRowDescriptor(session, opts) {
  return {
    key: `session:${session.sid}`,
    version: fmt.versionOf([
      'session',
      session.sid,
      session.title,
      session.agent,
      Boolean(session.busy),
      Boolean(session.archived),
      Boolean(session.protected),
      Boolean(session.protectedDirect),
      opts.protect
        ? [Boolean(opts.protect.armed), opts.protect.disabled, opts.protect.help]
        : null,
      opts.actionVersion ?? null,
      session.frozen
        ? [session.frozen.scope, session.frozen.until, session.frozen.reason]
        : null,
      Boolean(session.urgent),
      session.badges || null,
      session.contract || null,
      Boolean(opts.selected),
      opts.current === session.sid,
      opts.tree
        ? [
            opts.tree.depth,
            Boolean(opts.tree.hasChildren),
            Boolean(opts.tree.expanded),
            opts.tree.descendants
          ]
        : null,
      opts.locale
    ]),
    build: () => sessionRowNode(session, opts)
  };
}

/**
 * Every sidebar row — workspace headers, active sessions, archived toggles and
 * their sessions, orphan headings and orphan rows — as one flat keyed list.
 * Flattening is deliberate: a single `ui.each` lets the host keep each row's
 * node independently (a title change rebuilds one session row, not its whole
 * workspace), which is the documented stable-row guarantee.
 * @param {any} deps
 * @param {any[]} board
 * @param {any[]} visibleGroups
 * @param {any} orphans
 * @param {any} state
 * @param {string} current
 * @param {boolean} [actionsFlag]
 */
function sidebarRows(deps, board, visibleGroups, orphans, state, current, actionsFlag) {
  const { t, ctx, store } = deps;
  const locale = localeKey(ctx);
  const actionUi = actionUiOf(deps);
  const actionsOn = actionsFlag !== false && actionUi.enabled;
  const slots = deps && deps.slots ? deps.slots : undefined;
  const canBulkWrite = actionsOn && Boolean(slots) && typeof slots.archiveChildren === 'function';
  const canHandoffWrite = actionsOn && Boolean(slots) && typeof slots.handoffArchive === 'function';
  const canProtectWrite = actionsOn && Boolean(slots) && typeof slots.protectSession === 'function';
  /** @param {any} session */
  const protectOpts = session => {
    if (!canProtectWrite) return null;
    const sid = String(session.sid);
    const isProtected = Boolean(session.protected);
    const isDirect = Boolean(session.protectedDirect);
    const inherited = isProtected && !isDirect;
    const armed = Boolean(
      actionUi.armed &&
        actionUi.armed.sid === sid &&
        (actionUi.armed.id === 'protect' || actionUi.armed.id === 'unprotect')
    );
    return {
      armed,
      disabled: inherited || actionUi.busy !== null,
      help: inherited ? t('action.protectInherited') : `${t(isProtected ? 'action.unprotect' : 'action.protect')} · ${sid}`,
      onPress: () => slots.protectSession(sid, !isProtected)
    };
  };

  /** @type {Array<{ key: string, version: string, build: () => any }>} */
  const rows = [];
  const selected = state && state.selected ? String(state.selected) : '';
  const globalTargets = allFinishedChildSessions(board, current, selected);
  if (canBulkWrite && globalTargets.length > 0) {
    const scopeKey = 'all';
    const actionVersion = sidebarActionVersion(deps, scopeKey, actionUi);
    const targetSids = globalTargets.map(session => String(session.sid));
    rows.push({
      key: 'sidebar:archive-all-children',
      version: fmt.versionOf(['archive-all-children', targetSids, actionVersion, locale]),
      build: () => {
        const armed = Boolean(actionUi.armed && actionUi.armed.id === BULK_ACTION && actionUi.armed.sid === scopeKey);
        const baseText = t('action.archiveAllChildrenCount', { count: globalTargets.length });
        return ui.row({ key: 'archive-all-row', gap: 6, align: 'center', minW: 0 }, [
          ui.button({
            key: 'archive-all-children',
            text: armed ? `${t('action.armed')} ${baseText}` : baseText,
            variant: 'neutral',
            size: 'small',
            disabled: actionUi.busy !== null,
            help: t('action.archiveChildrenHelp'),
            onPress: () => {
              const fn = deps && deps.slots ? deps.slots.archiveChildren : undefined;
              if (typeof fn === 'function') {
                fn(globalTargets, { scopeKey, scopeLabel: t('panel.global') });
              }
            }
          })
        ]);
      }
    });
  }
  for (const group of visibleGroups) {
    const childTargets = workspaceFinishedChildSessions(group, current, selected);
    const childSids = childTargets.map(session => String(session.sid));
    const workspaceActionVersion =
      canBulkWrite && childTargets.length > 0
        ? sidebarActionVersion(deps, `workspace:${group.workspace}`, actionUi)
        : null;
    rows.push({
      key: `workspace:${group.workspace}`,
      version: fmt.versionOf([
        'workspace',
        group.workspace,
        fmt.workspaceLabel(group.workspace) || '',
        group.counts,
        state.selectedWorkspace === group.workspace,
        childSids,
        workspaceActionVersion,
        locale
      ]),
      build: () =>
        workspaceRowNode(group, {
          selectedWorkspace: state.selectedWorkspace,
          t,
          deps,
          childTargets,
          actionsOn: canBulkWrite,
          ui: actionUi,
          onSelectWorkspace: workspace => state.selectWorkspace(workspace)
        })
    });
    // Active sessions are nested by `parent` (core board pass-through). Tree
    // nodes are collapsed by default; `state.expanded` holds `tree:${sid}` for
    // user toggles and auto-revealed ancestor chains. Hidden children are not
    // emitted as rows; a leaf renders the same `session:${sid}` key at depth 0.
    /** @param {any[]} nodes */
    const pushTreeRows = nodes => {
      for (const node of nodes) {
        const sid = node.sid;
        const hasChildren = node.children.length > 0;
        const expandKey = `tree:${sid}`;
        const expanded = hasChildren && state.isExpanded(expandKey);
        rows.push(
          sessionRowDescriptor(node.session, {
            selected: state.selected === sid,
            current,
            t,
            ctx,
            store,
            locale,
            onSelect: () => state.select(sid),
            protect: protectOpts(node.session),
            actionVersion: canProtectWrite ? sidebarActionVersion(deps, sid, actionUi) : null,
            tree: {
              depth: node.depth,
              hasChildren,
              expanded,
              descendants: node.descendants,
              onToggle: () => state.toggleExpanded(expandKey)
            }
          })
        );
        if (expanded) pushTreeRows(node.children);
      }
    };
    pushTreeRows(buildSessionTree(group.sessions));
    if (group.archived.length > 0) {
      const expandKey = `archived:${group.workspace}`;
      const expanded = state.isExpanded(expandKey);
      rows.push({
        key: `archived-toggle:${group.workspace}`,
        version: fmt.versionOf(['archived-toggle', group.workspace, group.archived.length, expanded, locale]),
        build: () =>
          archivedToggleNode(group, expanded, group.archived.length, t, () => state.toggleExpanded(expandKey))
      });
      if (expanded) {
        for (const session of group.archived) {
          rows.push(
            sessionRowDescriptor(session, {
              selected: state.selected === session.sid,
              current,
              t,
              ctx,
              store,
              locale,
              onSelect: () => state.select(session.sid),
              protect: protectOpts(session),
              actionVersion: canProtectWrite
                ? sidebarActionVersion(deps, String(session.sid), actionUi)
                : null
            })
          );
        }
      }
    }
  }
  if (orphans.locks.length > 0) {
    rows.push({
      key: 'orphan:locks-head',
      version: fmt.versionOf(['orphan-locks-head', orphans.locks.length, locale]),
      build: () =>
        ui.text(t('panel.orphanLocks', { count: orphans.locks.length }), {
          key: 'orphan-locks-head',
          size: 11,
          weight: 'semibold',
          color: 'text-weak'
        })
    });
    for (const lock of orphans.locks) {
      rows.push({
        key: `orphan-lock:${lock.resource}`,
        version: fmt.versionOf([...lockVersionParts(lock, current), locale]),
        build: () => lockRow(lock, current, t, 'orphan-lock-row:', lock.resource)
      });
    }
  }
  const openHandoffs = orphans.handoffs.filter(
    /** @param {any} handoff */
    handoff => !handoff.archived
  );
  const archivedHandoffs = orphans.handoffs.filter(
    /** @param {any} handoff */
    handoff => Boolean(handoff.archived)
  );
  if (openHandoffs.length > 0) {
    rows.push({
      key: 'orphan:handoffs-head',
      version: fmt.versionOf(['orphan-handoffs-head', openHandoffs.length, locale]),
      build: () =>
        ui.text(t('panel.orphanHandoffs', { count: openHandoffs.length }), {
          key: 'orphan-handoffs-head',
          size: 11,
          weight: 'semibold',
          color: 'text-weak'
        })
    });
    for (const handoff of openHandoffs) {
      const bid = String(handoff.bid ?? '');
      const expandKey = `orphan-handoff:${bid}`;
      const expanded = state.isExpanded(expandKey);
      rows.push({
        key: `orphan-handoff:${bid}`,
        version: fmt.versionOf([
          ...handoffVersionParts(handoff),
          'orphan',
          expanded,
          canHandoffWrite,
          sidebarActionVersion(deps, bid, actionUi),
          locale
        ]),
        build: () =>
          orphanHandoffRow(handoff, {
            t,
            ctx,
            deps,
            expanded,
            archived: false,
            actionsOn: canHandoffWrite,
            busy: actionUi.busy,
            armed: actionUi.armed,
            onToggle: () => state.toggleExpanded(expandKey)
          })
      });
    }
  }
  if (archivedHandoffs.length > 0) {
    const foldKey = 'orphan-archived-handoffs';
    const expanded = state.isExpanded(foldKey);
    rows.push({
      key: 'orphan:archived-handoffs-toggle',
      version: fmt.versionOf([
        'orphan-archived-handoffs-toggle',
        archivedHandoffs.length,
        expanded,
        locale
      ]),
      build: () =>
        ui.box(
          {
            key: 'orphan:archived-handoffs-toggle',
            role: 'button',
            cursor: 'pointer',
            radius: 4,
            px: 4,
            py: 2,
            hover: 'surface-hover',
            onPress: () => state.toggleExpanded(foldKey)
          },
          [
            ui.text(`${expanded ? '▾' : '▸'} ${t('panel.orphanArchivedHandoffs', { count: archivedHandoffs.length })}`, {
              key: 'orphan-archived-handoffs-text',
              size: 11,
              weight: 'semibold',
              color: 'text-weak',
              noWrap: true,
              truncate: true
            })
          ]
        )
    });
    if (expanded) {
      for (const handoff of archivedHandoffs) {
        const bid = String(handoff.bid ?? '');
        const expandKey = `orphan-handoff:${bid}`;
        const rowExpanded = state.isExpanded(expandKey);
        rows.push({
          key: `orphan-archived-handoff:${bid}`,
          version: fmt.versionOf([
            ...handoffVersionParts(handoff),
            'orphan-archived',
            rowExpanded,
            canHandoffWrite,
            sidebarActionVersion(deps, bid, actionUi),
            locale
          ]),
          build: () =>
            orphanHandoffRow(handoff, {
              t,
              ctx,
              deps,
              expanded: rowExpanded,
              archived: true,
              actionsOn: canHandoffWrite,
              busy: actionUi.busy,
              armed: actionUi.armed,
              onToggle: () => state.toggleExpanded(expandKey)
            })
        });
      }
    }
  }
  if (orphans.queue.length > 0) {
    rows.push({
      key: 'orphan:queue-head',
      version: fmt.versionOf(['orphan-queue-head', orphans.queue.length, locale]),
      build: () =>
        ui.text(t('panel.orphanQueue', { count: orphans.queue.length }), {
          key: 'orphan-queue-head',
          size: 11,
          weight: 'semibold',
          color: 'text-weak'
        })
    });
    for (const item of orphans.queue) {
      rows.push({
        key: `orphan-queue:${item.queueId}`,
        version: fmt.versionOf([...queueVersionParts(item), locale]),
        build: () => queueRow(item, t, 'orphan-queue-row:', item.queueId)
      });
    }
  }
  return rows;
}

/**
 * @param {any} view
 * @param {any} deps
 * @param {{ board: any[], visibleGroups: any[], orphans: any, current: string, narrow: boolean, actionsFlag?: boolean }} info
 */
function sidebarNode(view, deps, info) {
  const state = deps.state;
  const rows = sidebarRows(
    deps,
    info.board,
    info.visibleGroups,
    info.orphans,
    state,
    info.current,
    info.actionsFlag
  );
  const list = ui.each(
    rows,
    row => row.key,
    row => row.version,
    row => row.build()
  );
  return ui.col(
    {
      key: 'sidebar',
      gap: 2,
      minW: 0,
      minH: 0,
      h: 'full',
      shrink: true,
      scrollY: true,
      ...(info.narrow ? { w: 'full' } : { w: 320 })
    },
    list
  );
}

/* ---------------------------------------------------------------- detail */

/**
 * @param {any} session
 * @param {string} current
 * @param {any} deps
 */
function detailHeaderNode(session, current, deps) {
  const { ctx, t } = deps;
  const sidBox = ui.box(
    {
      key: 'detail-sid',
      role: 'button',
      cursor: 'pointer',
      help: `${session.sid} · ${t('row.copyHint')}`,
      onPress: () => interact.copySid(ctx, t, session.sid)
    },
    [
      ui.text(session.sid, {
        key: 'detail-sid-text',
        mono: true,
        size: 11,
        color: 'text-weak',
        noWrap: true
      })
    ]
  );
  const meta = ui.row(
    { key: 'detail-meta', gap: 6, align: 'center', wrap: true },
    kids(
      ui.badge({ key: 'detail-agent', text: String(session.agent ?? ''), variant: 'neutral' }),
      sidBox,
      sessionBadges(session, t),
      session.sid === current
        ? ui.badge({ key: 'detail-current', text: t('panel.current'), variant: 'success' })
        : null
    )
  );
  return ui.col({ key: 'detail-header', gap: 3, minW: 0 }, [
    ui.text(String(session.title ?? ''), {
      key: 'detail-title',
      weight: 'semibold',
      truncate: true,
      noWrap: true,
      help: session.title
    }),
    meta
  ]);
}

/**
 * The contract block: fixed order 主线 → 边界 → 进度 → 待办 → 漂移, each row
 * from `core.contractRows`; no contract → nothing rendered at all.
 * @param {any} contract
 * @param {(key: string, args?: Record<string, any>) => string} t
 * @param {string} locale
 */
function contractSection(contract, t, locale) {
  const rows = core.contractRows(contract);
  if (!rows.length) return null;
  const rowNodes = ui.each(
    rows,
    row => `contract:${row.key}`,
    row => fmt.versionOf([row.key, row.text, CONTRACT_LABEL_KEYS[row.key] || '', locale]),
    row => {
      const labelKey = CONTRACT_LABEL_KEYS[row.key] || `panel.contract.${row.key}`;
      const label = t(labelKey);
      return ui.row({ key: `contract-row:${row.key}`, gap: 8, align: 'center', minW: 0, help: row.text }, [
        ui.text(label, { key: `contract-label:${row.key}`, size: 11, color: 'text-weak', minW: 34 }),
        ui.text(row.text, { key: `contract-text:${row.key}`, size: 11, truncate: true, noWrap: true })
      ]);
    }
  );
  return ui.col({ key: 'slot-contract', gap: 2, minW: 0 }, [
    ui.text(t('panel.contract'), { key: 'contract-heading', size: 11, weight: 'semibold', color: 'text-weak' }),
    ...rowNodes
  ]);
}

/**
 * @param {any} session
 * @param {string} current
 * @param {any} deps
 */
function detailItemsNode(session, current, deps) {
  const { t } = deps;
  const locks = session.locks || [];
  const handoffs = session.handoffs || [];
  const queue = session.queue || [];
  const spawned = session.spawned || [];
  if (!locks.length && !handoffs.length && !queue.length && !spawned.length) {
    return ui.col({ key: 'detail-items', gap: 2, minW: 0 }, [
      ui.text(t('panel.detailEmpty'), { key: 'detail-empty', size: 11, color: 'text-weak' })
    ]);
  }
  const parts = [];
  if (locks.length) {
    parts.push(
      ui.text(t('panel.detailLocks', { count: locks.length }), {
        key: 'detail-locks-head',
        size: 11,
        weight: 'semibold',
        color: 'text-weak'
      })
    );
    parts.push(
      ...ui.each(
        locks,
        lock => `detail-lock:${lock.resource}`,
        lock => fmt.versionOf([...lockVersionParts(lock, current), localeKey(deps.ctx)]),
        lock => lockRow(lock, current, t, 'detail-lock-row:', lock.resource)
      )
    );
  }
  if (handoffs.length) {
    parts.push(
      ui.text(t('panel.detailHandoffs', { count: handoffs.length }), {
        key: 'detail-handoffs-head',
        size: 11,
        weight: 'semibold',
        color: 'text-weak'
      })
    );
    parts.push(
      ...ui.each(
        handoffs,
        handoff => `detail-handoff:${handoff.bid}`,
        handoff => fmt.versionOf([...handoffVersionParts(handoff), localeKey(deps.ctx)]),
        handoff => handoffRow(handoff, t, 'detail-handoff-row:', handoff.bid)
      )
    );
  }
  if (queue.length) {
    parts.push(
      ui.text(t('panel.detailQueue', { count: queue.length }), {
        key: 'detail-queue-head',
        size: 11,
        weight: 'semibold',
        color: 'text-weak'
      })
    );
    parts.push(
      ...ui.each(
        queue,
        item => `detail-queue:${item.queueId}`,
        item => fmt.versionOf([...queueVersionParts(item), localeKey(deps.ctx)]),
        item => queueRow(item, t, 'detail-queue-row:', item.queueId)
      )
    );
  }
  if (spawned.length) {
    parts.push(
      ui.text(t('panel.detailSpawned', { count: spawned.length }), {
        key: 'detail-spawned-head',
        size: 11,
        weight: 'semibold',
        color: 'text-weak'
      })
    );
    parts.push(
      ...ui.each(
        spawned,
        child => `detail-spawn:${child.sid}`,
        child => fmt.versionOf([...spawnVersionParts(child), localeKey(deps.ctx)]),
        child => spawnRow(child, t, 'detail-spawn-row:', child.sid)
      )
    );
  }
  return ui.col({ key: 'detail-items', gap: 2, minW: 0 }, parts);
}

/**
 * @param {any} view
 * @param {any} props
 * @param {any} deps
 * @param {any | undefined} session
 * @param {string} current
 * @param {boolean} narrow
 * @param {any[]} [childTargets]
 */
function detailNode(view, props, deps, session, current, narrow, childTargets) {
  const { t, state } = deps;
  const children = [];
  if (narrow) {
    children.push(
      ui.box(
        {
          key: 'detail-back',
          role: 'button',
          cursor: 'pointer',
          radius: 4,
          py: 2,
          mb: 2,
          onPress: () => state.back()
        },
        [
          ui.text(`← ${t('panel.back')}`, {
            key: 'detail-back-text',
            size: 11,
            color: 'text-weak',
            noWrap: true
          })
        ]
      )
    );
  }
  if (!session) {
    // P4: the global/workspace graph level mounts here through `deps.slots.graph`.
    if (deps.slots && typeof deps.slots.graph === 'function') {
      const graphNode = deps.slots.graph({ view, props, session: undefined, deps });
      if (graphNode) children.push(graphNode);
    }
    children.push(ui.text(t('panel.pick'), { key: 'detail-pick', color: 'text-weak' }));
    return ui.col({ key: 'detail', gap: 8, minW: 0 }, children);
  }
  children.push(detailHeaderNode(session, current, deps));
  const contractNode = contractSection(session.contract, t, localeKey(deps.ctx));
  if (contractNode) children.push(contractNode);
  // P4 extension points: graph slot (between contract and actions) and the
  // action row (between graph and items), matching the legacy fixed order.
  if (deps.slots && typeof deps.slots.graph === 'function') {
    const graphNode = deps.slots.graph({ view, props, session, deps });
    if (graphNode) children.push(graphNode);
  }
  if (deps.slots && typeof deps.slots.actions === 'function') {
    const actionNode = deps.slots.actions({
      view,
      props,
      session,
      deps,
      childTargets: Array.isArray(childTargets) ? childTargets : []
    });
    if (actionNode) children.push(actionNode);
  }
  children.push(detailItemsNode(session, current, deps));
  return ui.col({ key: 'detail', gap: 8, minW: 0 }, children);
}

/**
 * @param {any | undefined} session
 * @param {string} current
 * @param {boolean} narrow
 * @param {string | null} selectedWorkspace
 * @param {any} ctx
 */
/**
 * @param {any | undefined} session
 * @param {string} current
 * @param {boolean} narrow
 * @param {string | null} selectedWorkspace
 * @param {any} ctx
 * @param {string} [slotVersion]
 * @param {any[]} [childTargets]
 */
function detailVersion(session, current, narrow, selectedWorkspace, ctx, slotVersion, childTargets) {
  /** @type {string | undefined} */
  const slot = slotVersion;
  const locale = localeKey(ctx);
  const childSids = Array.isArray(childTargets)
    ? childTargets.map(child => String(child && child.sid ? child.sid : child)).filter(Boolean)
    : [];
  if (!session) {
    return fmt.versionOf(['detail-pick', narrow, selectedWorkspace, locale, slot ?? '']);
  }
  return fmt.versionOf([
    'detail',
    session.sid,
    session.title,
    session.agent,
    Boolean(session.busy),
    Boolean(session.archived),
    Boolean(session.protected),
    Boolean(session.protectedDirect),
    session.frozen
      ? [session.frozen.scope, session.frozen.until, session.frozen.reason]
      : null,
    Boolean(session.urgent),
    session.contract || null,
    session.locks || [],
    session.handoffs || [],
    session.spawned || [],
    session.queue || [],
    current,
    narrow,
    locale,
    slot ?? '',
    childSids
  ]);
}

/* -------------------------------------------------------------- decisions */

/** @param {any} row */
function isClickableDecision(row) {
  return /^ses_/.test(String(row.owner ?? '').trim());
}

/**
 * @param {any} row
 * @param {any} deps
 */
function decisionRowNode(row, deps) {
  const { t, ctx, store } = deps;
  const text = core.decisionRowText(row);
  const conflict = row.origin === 'conflict';
  if (!isClickableDecision(row)) {
    return ui.box(
      { key: `decision-row:${row.key}:${row.id}`, minW: 0, help: t('decision.noSession') },
      [
        ui.text(text, {
          key: `decision-text:${row.key}:${row.id}`,
          size: 11,
          color: conflict ? 'status-warning' : 'text-weaker',
          noWrap: true,
          truncate: true
        })
      ]
    );
  }
  return ui.box(
    {
      key: `decision-row:${row.key}:${row.id}`,
      role: 'button',
      cursor: 'pointer',
      radius: 4,
      px: 2,
      hover: 'surface-hover',
      minW: 0,
      help: `${row.owner} · ${t('decision.jumpHint')}`,
      onPress: () => interact.jumpToSession(ctx, store, t, row.owner, 'decision.jumpFailed')
    },
    [
      ui.text(text, {
        key: `decision-text:${row.key}:${row.id}`,
        size: 11,
        color: conflict ? 'status-warning' : 'text-base',
        noWrap: true,
        truncate: true
      })
    ]
  );
}

/**
 * @param {any} decisions
 * @param {any} state
 * @param {any} deps
 */
function decisionInboxNode(decisions, state, deps) {
  const { t, ctx } = deps;
  const open = state.decisionOpen;
  const locale = localeKey(ctx);
  const scanned = decisions.truncated
    ? t('decision.scanned', {
        scanned: String(decisions.scannedKeys ?? 0),
        keys: String(decisions.keys ?? 0)
      })
    : '';
  const conflicts = decisions.conflicts > 0 ? t('decision.conflict', { count: decisions.conflicts }) : '';
  const head = `${t('decision.head', { count: decisions.total, conflicts })}${scanned}`;
  const headNode = ui.box(
    {
      key: 'decisions-head',
      role: 'button',
      cursor: 'pointer',
      radius: 4,
      px: 2,
      hover: 'surface-hover',
      help: t('decision.title'),
      onPress: () => state.toggleDecisions()
    },
    [
      ui.text(`${open ? '▾' : '▸'} ${head}`, {
        key: 'decisions-head-text',
        size: 11,
        weight: 'semibold',
        noWrap: true,
        truncate: true
      })
    ]
  );
  if (!open) return ui.col({ key: 'decisions', gap: 2, minW: 0 }, [headNode]);
  const items = decisions.items || [];
  const rows = ui.each(
    items,
    row => `decision:${row.key}:${row.id}`,
    row =>
      fmt.versionOf([
        'decision',
        row.key,
        row.id,
        row.question,
        row.owner,
        row.ageMs,
        row.origin,
        row.ttlLeftMs ?? null,
        Boolean(row.unknownAt),
        isClickableDecision(row),
        locale
      ]),
    row => decisionRowNode(row, deps)
  );
  return ui.col({ key: 'decisions', gap: 2, minW: 0 }, [
    headNode,
    ui.col({ key: 'decisions-list', gap: 1, minW: 0, pl: 12 }, [
      ...rows,
      ui.text(t('decision.readonly'), {
        key: 'decisions-foot',
        size: 10,
        color: 'text-weaker',
        help: t('decision.readonly'),
        noWrap: true,
        truncate: true
      })
    ])
  ]);
}

/* ------------------------------------------------------------ status lines */

/**
 * @param {any} store
 * @returns {string}
 */
function sourceLabel(store) {
  const server = store && store.state && store.state.source ? store.state.source.server : undefined;
  if (!server || server === 'local') return '';
  return `@${server}`;
}

/**
 * @param {string} error
 * @param {any} t
 */
function errorBanner(error, t) {
  return ui.col(
    {
      key: 'error-banner',
      gap: 2,
      pad: 6,
      radius: 6,
      fill: 'status-danger-bg',
      border: 'status-danger',
      borderWidth: 1
    },
    [
      ui.text(t('panel.unreachable'), { key: 'error-title', weight: 'semibold', color: 'status-danger' }),
      ui.text(String(error), { key: 'error-text', mono: true, size: 11, color: 'status-danger' })
    ]
  );
}

/**
 * @param {any} index
 * @param {any} t
 */
function indexUnavailable(index, t) {
  const reason = index && index.reason ? String(index.reason) : '';
  const text = `${t('panel.indexUnavailable')} ${reason}`.trim();
  return ui.text(text, {
    key: 'index-unavailable',
    mono: true,
    size: 11,
    color: 'text-weaker',
    help: reason || undefined,
    noWrap: true,
    truncate: true
  });
}

/* -------------------------------------------------------------- panel root */

/**
 * @param {any} view
 * @param {any} props PanelProps (`sessionId`, `placement`, `width`, ...)
 * @param {{ ctx: any, store: any, state: any, t: (key: string, args?: Record<string, any>) => string, slots?: any }} deps
 * @returns {any}
 */
function renderPanel(view, props, deps) {
  const { ctx, store, state, t } = deps;
  const current = props && props.sessionId ? String(props.sessionId) : routedId(ctx);
  const narrow = isNarrow(props);
  const snapshot = store.state;
  const data = snapshot ? snapshot.data : undefined;
  const error = snapshot ? snapshot.error : undefined;
  const loading = snapshot ? snapshot.loading !== false : true;

  const children = [];
  const source = sourceLabel(store);
  if (source) {
    children.push(
      ui.text(source, {
        key: 'source',
        mono: true,
        size: 11,
        color: 'text-weaker',
        help: t('panel.source'),
        noWrap: true,
        truncate: true
      })
    );
  }
  if (error) children.push(errorBanner(String(error), t));
  if (data && data.index && data.index.available === false) {
    children.push(indexUnavailable(data.index, t));
  }

  if (!data) {
    if (!error) {
      children.push(
        ui.text(loading ? t('panel.loading') : t('panel.empty'), {
          key: 'loading-empty',
          color: 'text-weak'
        })
      );
    }
  } else {
    if (data.decisions && data.decisions.total > 0) {
      children.push(decisionInboxNode(data.decisions, state, deps));
    }
    const board = core.buildBoard(data, [], Date.now(), current);
    if (typeof state.syncTreeReveal === 'function') state.syncTreeReveal(board, current);
    const visibleGroups = board.filter(
      group => group.sessions.length > 0 || group.archived.length > 0
    );
    const orphans = core.boardOrphans(data, board);
    const hasOrphans =
      orphans.locks.length > 0 || orphans.handoffs.length > 0 || orphans.queue.length > 0;
    if (board.length > 0 || hasOrphans) {
      const selectedSession = findSession(board, state.selected);
      const showSidebar = !narrow || (state.selected === null && state.selectedWorkspace === null);
      const showDetail = !narrow || state.selected !== null || state.selectedWorkspace !== null;
      const splitChildren = [];
      if (showSidebar) {
        splitChildren.push(
          sidebarNode(view, deps, {
            board,
            visibleGroups,
            orphans,
            current,
            narrow,
            actionsFlag: data.actions !== false
          })
        );
      }
      if (showDetail) {
        const childTargets = selectedSession
          ? descendantFinishedChildSessions(board, current, selectedSession.sid, state.selected)
          : [];
        const slotVersion =
          deps.slots && typeof deps.slots.version === 'function'
            ? String(deps.slots.version(selectedSession, props, childTargets))
            : undefined;
        const version = detailVersion(
          selectedSession,
          current,
          narrow,
          state.selectedWorkspace,
          ctx,
          slotVersion,
          childTargets
        );
        const detail = view.Memo('detail', version, () =>
          detailNode(view, props, deps, selectedSession, current, narrow, childTargets)
        );
        splitChildren.push(
          ui.col(
            { key: 'detail-pane', gap: 8, minW: 0, minH: 0, grow: 1, shrink: true, h: 'full', scrollY: true },
            kids(detail)
          )
        );
      }
      children.push(
        ui.row(
          { key: 'split', gap: 12, align: 'stretch', minH: 0, grow: 1, shrink: true },
          splitChildren
        )
      );
    } else {
      children.push(ui.text(t('panel.empty'), { key: 'empty', color: 'text-weak' }));
    }
    children.push(
      ui.text(`${t('panel.updated', { time: fmt.fmtClock(snapshot ? snapshot.at : 0) })} · ${t('panel.readonly')}`, {
        key: 'footer',
        size: 11,
        color: 'text-weaker',
        noWrap: true,
        truncate: true
      })
    );
  }

  return ui.col({ key: 'panel', pad: 10, gap: 10, grow: 1, h: 'full' }, children);
}

module.exports = {
  CONTRACT_LABEL_KEYS,
  NARROW_MAX_WIDTH,
  TREE_INDENT,
  allFinishedChildSessions,
  buildSessionTree,
  createPanelState,
  descendantFinishedChildSessions,
  isClickableDecision,
  isFinishedChildCandidate,
  isNarrow,
  localeKey,
  renderPanel,
  workspaceFinishedChildSessions
};
