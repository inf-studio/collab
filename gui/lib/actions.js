// The detail pane's action row for the Psychoscript GUI (OpenCode >= 2.6.x):
// escalate / freeze / unfreeze / archive — the same four confirmed writes the
// legacy 0.8.0 `ActionRow` issued through `collab.state`.
//
// Each click asks first, then calls the server (`Server.RpcAsync("collab.state",
// method, input)` via `store.performAction`) and shows the server's verdict in a
// toast. The window never decides a gate itself: protected / frozen / read-only
// outcomes arrive as `ActionReceipt { ok, detail }` from the same core functions
// the tools run. A successful write asks the existing snapshot store to refresh
// once (never a new interval); a refused or thrown call only toasts and leaves
// the panel usable.
//
// Confirmation uses the 2.6.x Dialog service (`ConfirmAsync` / `PromptAsync`).
// A window without a usable dialog service falls back to the legacy two-click
// arm (`action.armHint`), keyed by `(action, session)` so switching selection
// can never turn one click into a write on another target. The target session
// is captured before any await.
'use strict';

const ui = require('@opencode/ui');
const storeModule = require('./store.js');
const interact = require('./interact.js');
const fmt = require('./format.js');

/** @type {Array<'escalate' | 'freeze' | 'unfreeze' | 'archive'>} */
const BOARD_ACTIONS = ['escalate', 'freeze', 'unfreeze', 'archive'];

/** Sidebar bulk action id + record-level hand-off archive/restore ids. */
const BULK_ACTION = 'archiveChildren';
const HANDOFF_ARCHIVE_ID = 'archiveHandoff';
const HANDOFF_RESTORE_ID = 'restoreHandoff';
const PROTECT_ID = 'protect';
const UNPROTECT_ID = 'unprotect';

/** @param {any} ctx @returns {string} */
function routedSessionId(ctx) {
  try {
    const sessions = interact.getService(ctx, 'Sessions');
    const routed =
      sessions && typeof sessions.Routed === 'function' ? sessions.Routed() : undefined;
    return routed && routed.id ? String(routed.id) : '';
  } catch {
    return '';
  }
}

/** The 2.6.x Dialog service, or undefined when either prompt helper is missing. */
/** @param {any} ctx */
function dialogOf(ctx) {
  const dialog = interact.getService(ctx, 'Dialog');
  if (!dialog) return undefined;
  if (
    typeof dialog.ConfirmAsync !== 'function' ||
    typeof dialog.PromptAsync !== 'function'
  ) {
    return undefined;
  }
  return dialog;
}

/**
 * Creates the window-local action state + renderer.
 *
 * @param {any} ctx
 * @param {{ store: any, t: (key: string, args?: Record<string, any>) => string }} deps
 */
function createActionState(ctx, deps) {
  const { store, t } = deps;
  const local = ctx.CreateSignal();
  let disposed = false;
  /** @type {string | null} */
  let busy = null;
  /** @type {{ id: string, sid: string, kind: 'session' | 'handoff' | 'bulk' } | null} */
  let armed = null;
  /** The last session the row rendered for (clears an arm when it changes). */
  /** @type {string | null} */
  let lastSid = null;

  const emit = () => {
    if (!disposed) local.Fire();
  };
  /** @param {string} id */
  const label = id => t(`action.${id}`);
  const defaultFreezeReason = () => t('action.freezeDefaultReason');
  const actionsEnabled = () => {
    const data = store && store.state ? store.state.data : undefined;
    return !(data && data.actions === false);
  };
  /** @param {string} id @param {string} sid */
  const armedHere = (id, sid) =>
    Boolean(armed && armed.id === id && armed.sid === sid);
  /** Snapshot row for one sid (used for defensive guards). */
  /** @param {string} sid */
  const sessionInSnapshot = sid => {
    const data = store && store.state ? store.state.data : undefined;
    /** @type {any[]} */
    const list = data && Array.isArray(data.sessions) ? data.sessions : [];
    return list.find(
      /** @param {any} session */
      session => session && String(session.sid) === String(sid)
    );
  };
  /** Snapshot says this target is on the protected line (or inherits it). */
  /** @param {string} sid */
  const protectedInSnapshot = sid => {
    const session = sessionInSnapshot(sid);
    return Boolean(session && session.protected === true);
  };
  /** Snapshot says this target is protected only through lineage/options. */
  /** @param {string} sid */
  const inheritedProtectedInSnapshot = sid => {
    const session = sessionInSnapshot(sid);
    return Boolean(
      session && session.protected === true && session.protectedDirect !== true
    );
  };

  /**
   * The arm a session action row should show; hand-off / bulk arms only count
   * for the row whose scope they name.
   * @param {any} session
   */
  function effectiveArmed(session) {
    if (!armed) return null;
    const sid = session && session.sid ? String(session.sid) : '';
    if (armed.kind === 'session') {
      return sid && armed.sid !== sid ? null : armed;
    }
    if (armed.kind === 'bulk' && sid && armed.sid === `session:${sid}`) return armed;
    return null;
  }

  /** @param {any} session @param {any[]} [children] */
  function version(session, children) {
    const effective = effectiveArmed(session);
    const childSids = Array.isArray(children)
      ? children.map(child => String(child && child.sid ? child.sid : child)).filter(Boolean)
      : [];
    return fmt.versionOf([
      'actions',
      busy,
      effective ? [effective.id, effective.sid, effective.kind] : null,
      actionsEnabled(),
      childSids,
      session ? [Boolean(session.protected), Boolean(session.protectedDirect)] : null,
      fmt.localeKey(ctx)
    ]);
  }

  /**
   * Version fingerprint for one sidebar/all-row scope (`workspace:…`, `all`,
   * and the bare hand-off `bid`): only that scope's arm changes it, so an arm
   * in one row never rebuilds unrelated rows.
   * @param {string} [scopeKey]
   */
  function sidebarVersion(scopeKey) {
    const scope = scopeKey === undefined ? null : String(scopeKey);
    const scopeArmed =
      armed && (scope === null || armed.sid === scope)
        ? [armed.id, armed.sid, armed.kind]
        : null;
    return fmt.versionOf([
      'sidebar-actions',
      busy,
      scopeArmed,
      actionsEnabled(),
      fmt.localeKey(ctx)
    ]);
  }

  /** Public snapshot for the panel row renderers (read-only copy). */
  function uiState() {
    return {
      busy,
      armed: armed ? { ...armed } : null,
      enabled: actionsEnabled()
    };
  }

  /**
   * The confirmation a click must pass. `null` = cancelled (0 writes); a string
   * = go (the escalation reason; `''` for the other three).
   * @param {string} id
   * @param {string} sid
   * @returns {Promise<string | null>}
   */
  async function prepare(id, sid) {
    const dialog = dialogOf(ctx);
    if (!dialog) {
      if (!armedHere(id, sid)) {
        armed = { id, sid, kind: 'session' };
        emit();
        interact.toastShow(ctx, {
          title: label(id),
          description: t('action.armHint'),
          variant: 'default'
        });
        return null;
      }
      armed = null;
      emit();
      return id === 'escalate' ? t('action.escalateDefaultReason') : '';
    }
    if (id === 'escalate') {
      const asked = await dialog.PromptAsync({
        title: t('action.escalateReasonTitle'),
        body: t('action.escalateReasonDesc'),
        initial: t('action.escalateDefaultReason'),
        placeholder: t('action.escalatePlaceholder'),
        confirmLabel: label(id)
      });
      if (asked === null || asked === undefined) return null;
      const go = await dialog.ConfirmAsync({
        title: t('action.escalateConfirm', { sid }),
        body: String(asked),
        confirmLabel: label(id)
      });
      return go ? String(asked) : null;
    }
    const question =
      id === 'freeze'
        ? 'action.freezeConfirm'
        : id === 'unfreeze'
          ? 'action.unfreezeConfirm'
          : id === 'protect'
            ? 'action.protectConfirm'
            : id === 'unprotect'
              ? 'action.unprotectConfirm'
              : 'action.archiveConfirm';
    const note =
      id === 'freeze'
        ? 'action.freezeDesc'
        : id === 'unfreeze'
          ? 'action.unfreezeDesc'
          : id === 'protect'
            ? 'action.protectDesc'
            : id === 'unprotect'
              ? 'action.unprotectDesc'
              : 'action.archiveDesc';
    const go = await dialog.ConfirmAsync({
      title: t(question, { sid }),
      body: t(note),
      confirmLabel: label(id),
      destructive: id === 'archive'
    });
    return go ? '' : null;
  }

  /**
   * @param {string} id
   * @param {string} sid
   * @param {{ protected?: boolean, inheritedProtected?: boolean }} [opts]
   */
  async function run(id, sid, opts) {
    if (busy !== null) return;
    // Captured once, before the confirmation: everything below belongs to the
    // session that was on screen when the click happened.
    const target = sid;
    // Defensive guard: a protected session is never archived from the board.
    // The server keeps its own hard refusal; this stops the RPC before a dialog.
    if (id === 'archive' && ((opts && opts.protected === true) || protectedInSnapshot(target))) {
      armed = null;
      emit();
      interact.toastShow(ctx, {
        title: t('action.protected'),
        description: t('action.protectedDesc'),
        variant: 'error'
      });
      return;
    }
    // Defensive guard: unprotect is only editable when the session is listed
    // directly in collab.json's protect (not inherited/options-protected).
    if (
      id === 'unprotect' &&
      ((opts && opts.inheritedProtected === true) || inheritedProtectedInSnapshot(target))
    ) {
      armed = null;
      emit();
      interact.toastShow(ctx, {
        title: label(id),
        description: t('action.protectInherited'),
        variant: 'error'
      });
      return;
    }
    let reason;
    try {
      reason = await prepare(id, target);
    } catch (error) {
      armed = null;
      emit();
      interact.toastShow(ctx, {
        title: label(id),
        description: storeModule.describeError(error),
        variant: 'error'
      });
      return;
    }
    if (reason === null) return; // cancelled: nothing is written
    busy = id;
    armed = null;
    emit();
    try {
      /** @type {Record<string, unknown>} */
      const base = { target };
      const actor = routedSessionId(ctx);
      if (actor) base.session = actor;
      let input;
      if (id === 'escalate') input = { ...base, reason };
      else if (id === 'freeze') {
        input = { ...base, scope: 'session', reason: reason || defaultFreezeReason() };
      } else if (id === 'unfreeze') input = { ...base, scope: 'session' };
      else input = { ...base };
      const receipt = await storeModule.performAction(ctx, id, input);
      const ok = !receipt || receipt.ok !== false;
      interact.toastShow(ctx, {
        title: ok
          ? t('action.done', { action: label(id) })
          : t('action.failed', { action: label(id) }),
        description: receipt && receipt.detail ? String(receipt.detail) : '',
        variant: ok ? 'success' : 'error'
      });
      if (ok && store && typeof store.load === 'function') {
        try {
          Promise.resolve(store.load()).catch(() => {});
        } catch {
          /* a refresh failure never breaks the row */
        }
      }
    } catch (error) {
      interact.toastShow(ctx, {
        title: t('action.failed', { action: label(id) }),
        description: storeModule.describeError(error),
        variant: 'error'
      });
    } finally {
      busy = null;
      armed = null;
      emit();
    }
  }

  /**
   * Sidebar row entry point for protect/unprotect: reuses the same confirm /
   * two-click arm / busy / toast / refresh path as `run` (`enable=true` →
   * `protect`, `enable=false` → `unprotect`).
   * @param {string} sid
   * @param {boolean} enable
   */
  function runSessionProtect(sid, enable) {
    return run(enable ? PROTECT_ID : UNPROTECT_ID, sid);
  }

  /**
   * Confirmation for a record-level hand-off archive/restore. Same dialog /
   * two-click arm policy as the session actions; the arm is keyed by
   * `(action, bid)` so two hand-offs never share a confirmation.
   * @param {string} id
   * @param {string} bid
   * @param {boolean} restore
   * @returns {Promise<boolean | null>} true = go, null = cancelled/armed
   */
  async function prepareHandoff(id, bid, restore) {
    const dialog = dialogOf(ctx);
    if (!dialog) {
      if (!armedHere(id, bid)) {
        armed = { id, sid: bid, kind: 'handoff' };
        emit();
        interact.toastShow(ctx, {
          title: label(id),
          description: t('action.armHint'),
          variant: 'default'
        });
        return null;
      }
      armed = null;
      emit();
      return true;
    }
    const go = await dialog.ConfirmAsync({
      title: t(restore ? 'action.restoreHandoffConfirm' : 'action.archiveHandoffConfirm', { bid }),
      body: t(restore ? 'action.restoreHandoffDesc' : 'action.archiveHandoffDesc'),
      confirmLabel: label(id),
      destructive: !restore
    });
    return go ? true : null;
  }

  /**
   * Record-level archive/restore of one hand-off (`handoff:true` on the
   * existing `collab.state.archive` method): only `archivedAt` changes.
   * @param {string} bid
   * @param {boolean} restore
   */
  async function runHandoffArchive(bid, restore) {
    if (busy !== null) return undefined;
    const target = String(bid ?? '').trim();
    if (!target) return undefined;
    const id = restore ? HANDOFF_RESTORE_ID : HANDOFF_ARCHIVE_ID;
    let ready;
    try {
      ready = await prepareHandoff(id, target, restore === true);
    } catch (error) {
      armed = null;
      emit();
      interact.toastShow(ctx, {
        title: label(id),
        description: storeModule.describeError(error),
        variant: 'error'
      });
      return undefined;
    }
    if (!ready) return undefined;
    busy = id;
    armed = null;
    emit();
    try {
      /** @type {Record<string, unknown>} */
      const base = { target, handoff: true };
      if (restore === true) base.restore = true;
      const actor = routedSessionId(ctx);
      if (actor) base.session = actor;
      const receipt = await storeModule.performAction(ctx, 'archive', base);
      const ok = !receipt || receipt.ok !== false;
      interact.toastShow(ctx, {
        title: ok
          ? t('action.done', { action: label(id) })
          : t('action.failed', { action: label(id) }),
        description: receipt && receipt.detail ? String(receipt.detail) : '',
        variant: ok ? 'success' : 'error'
      });
      if (ok && store && typeof store.load === 'function') {
        try {
          Promise.resolve(store.load()).catch(() => {});
        } catch {
          /* a refresh failure never breaks the row */
        }
      }
      return receipt;
    } catch (error) {
      interact.toastShow(ctx, {
        title: t('action.failed', { action: label(id) }),
        description: storeModule.describeError(error),
        variant: 'error'
      });
      return undefined;
    } finally {
      busy = null;
      armed = null;
      emit();
    }
  }

  /** @param {unknown} targets */
  function normalizeTargets(targets) {
    /** @type {Array<{ sid: string, title: string }>} */
    const list = [];
    /** @type {Set<string>} */
    const seen = new Set();
    for (const item of Array.isArray(targets) ? targets : []) {
      const sid =
        typeof item === 'string'
          ? item.trim()
          : item && typeof item === 'object' && item.sid
            ? String(item.sid).trim()
            : '';
      if (!sid || seen.has(sid)) continue;
      seen.add(sid);
      const title =
        item && typeof item === 'object' && item.title ? String(item.title) : sid;
      list.push({ sid, title });
    }
    return list;
  }

  /** @param {Array<{ sid: string, title: string }>} list */
  function summaryOf(list) {
    const head = list.slice(0, 5).map(item => item.title || item.sid);
    return `${head.join(', ')}${list.length > 5 ? ', …' : ''}`;
  }

  /**
   * Confirmation for a batch archive of finished child sessions: one Dialog
   * confirm listing count + target summary, or the two-click arm fallback keyed
   * by `(action, scopeKey)` when the window has no dialog service.
   * @param {Array<{ sid: string, title: string }>} list
   * @param {{ scopeKey?: string, scopeLabel?: string }} opts
   * @returns {Promise<boolean | null>} true = go, null = cancelled/armed
   */
  async function confirmArchiveChildren(list, opts) {
    const scopeKey = opts && opts.scopeKey ? String(opts.scopeKey) : 'all';
    const dialog = dialogOf(ctx);
    if (!dialog) {
      if (!armedHere(BULK_ACTION, scopeKey)) {
        armed = { id: BULK_ACTION, sid: scopeKey, kind: 'bulk' };
        emit();
        interact.toastShow(ctx, {
          title: label(BULK_ACTION),
          description: t('action.armHint'),
          variant: 'default'
        });
        return null;
      }
      armed = null;
      emit();
      return true;
    }
    const go = await dialog.ConfirmAsync({
      title: t('action.archiveChildrenConfirm', { count: list.length }),
      body: t('action.archiveChildrenDesc', { count: list.length, list: summaryOf(list) }),
      confirmLabel: label(BULK_ACTION),
      destructive: true
    });
    return go ? true : null;
  }

  /**
   * Archives a captured list of finished child sessions sequentially. A single
   * failure never stops the batch: the result toast summarizes ok/failed and
   * keeps the first failure detail; the store refreshes once if any succeeded.
   * @param {Array<string | { sid: string, title?: string }>} targets
   * @param {{ scopeKey?: string, scopeLabel?: string }} [opts]
   */
  async function runArchiveChildren(targets, opts) {
    if (busy !== null) return undefined;
    const list = normalizeTargets(targets);
    if (!list.length) return { ok: 0, failed: 0, total: 0 };
    const options = opts && typeof opts === 'object' ? opts : {};
    let ready;
    try {
      ready = await confirmArchiveChildren(list, options);
    } catch (error) {
      armed = null;
      emit();
      interact.toastShow(ctx, {
        title: label(BULK_ACTION),
        description: storeModule.describeError(error),
        variant: 'error'
      });
      return undefined;
    }
    if (!ready) return undefined;
    busy = 'archive-children';
    armed = null;
    emit();
    let ok = 0;
    let failed = 0;
    let firstFailure = '';
    try {
      const actor = routedSessionId(ctx);
      for (const item of list) {
        try {
          /** @type {Record<string, unknown>} */
          const input = { target: item.sid };
          if (actor) input.session = actor;
          const receipt = await storeModule.performAction(ctx, 'archive', input);
          const success = !receipt || receipt.ok !== false;
          if (success) {
            ok += 1;
          } else {
            failed += 1;
            if (!firstFailure) {
              firstFailure = receipt && receipt.detail
                ? String(receipt.detail)
                : t('action.failed', { action: label(BULK_ACTION) });
            }
          }
        } catch (error) {
          failed += 1;
          if (!firstFailure) firstFailure = storeModule.describeError(error);
        }
      }
      const total = list.length;
      const title =
        failed === 0
          ? t('action.archiveChildrenDone', { count: ok })
          : ok === 0
            ? t('action.archiveChildrenAllFailed', { total })
            : t('action.archiveChildrenPartial', { ok, failed, total });
      interact.toastShow(ctx, {
        title,
        description: failed > 0 ? firstFailure : '',
        variant: failed > 0 ? 'error' : 'success'
      });
      if (ok > 0 && store && typeof store.load === 'function') {
        try {
          Promise.resolve(store.load()).catch(() => {});
        } catch {
          /* a refresh failure never breaks the row */
        }
      }
      return { ok, failed, total };
    } finally {
      busy = null;
      armed = null;
      emit();
    }
  }

  /** @param {any} session @param {string} sid @param {any[]} [children] */
  function buildRow(session, sid, children) {
    /** @type {any[]} */
    const buttons = [];
    for (const id of BOARD_ACTIONS) {
      const isArmed = armedHere(id, sid);
      const text = isArmed ? `${t('action.armed')} ${label(id)}` : label(id);
      const isProtectedArchive = id === 'archive' && Boolean(session && session.protected);
      buttons.push(
        ui.button({
          key: `action:${id}`,
          text,
          variant: id === 'archive' ? 'danger' : 'neutral',
          size: 'small',
          disabled: busy !== null || isProtectedArchive,
          help: isProtectedArchive ? t('action.protected') : `${label(id)} · ${sid}`,
          onPress: () => {
            void run(id, sid, { protected: isProtectedArchive });
          }
        })
      );
    }
    const childTargets = Array.isArray(children) ? children : [];
    if (childTargets.length > 0) {
      const scopeKey = `session:${sid}`;
      const isArmed = armedHere(BULK_ACTION, scopeKey);
      const baseText = t('action.archiveChildrenCount', { count: childTargets.length });
      buttons.push(
        ui.button({
          key: 'action:archive-children',
          text: isArmed ? `${t('action.armed')} ${baseText}` : baseText,
          variant: 'neutral',
          size: 'small',
          disabled: busy !== null,
          help: `${t('action.archiveChildrenHelp')} · ${sid}`,
          onPress: () => {
            void runArchiveChildren(childTargets, {
              scopeKey,
              scopeLabel: session && session.title ? String(session.title) : sid
            });
          }
        })
      );
    }
    const isProtected = Boolean(session && session.protected);
    const isProtectedDirect = Boolean(session && session.protectedDirect);
    const isInheritedProtected = isProtected && !isProtectedDirect;
    const protectId = isProtected ? UNPROTECT_ID : PROTECT_ID;
    const protectLabel = label(protectId);
    const protectArmed = armedHere(protectId, sid);
    buttons.push(
      ui.button({
        key: `action:${protectId}`,
        text: protectArmed ? `${t('action.armed')} ${protectLabel}` : protectLabel,
        variant: 'neutral',
        size: 'small',
        disabled: busy !== null || isInheritedProtected,
        help: isInheritedProtected ? t('action.protectInherited') : `${protectLabel} · ${sid}`,
        onPress: () => {
          void run(protectId, sid, { inheritedProtected: isInheritedProtected });
        }
      })
    );
    const rowChildren = [...buttons];
    if (busy) {
      rowChildren.push(
        ui.text(t('action.running'), {
          key: 'action-running',
          size: 11,
          color: 'text-weak'
        })
      );
    }
    return ui.col({ key: 'slot-actions', gap: 3, minW: 0 }, [
      ui.row(
        {
          key: 'actions-row',
          gap: 6,
          align: 'center',
          wrap: true,
          help: t('action.rowTitle')
        },
        rowChildren
      )
    ]);
  }

  /**
   * @param {{ view?: any, props?: any, session?: any, deps?: any, childTargets?: any[] }} entry
   */
  function render(entry) {
    const v = entry ? entry.view : undefined;
    const session = entry ? entry.session : undefined;
    const sid = session && session.sid ? String(session.sid) : '';
    if (!sid) return null;
    // Switching selection drops a session arm (A → B → A must not resurrect
    // it); hand-off / bulk arms belong to their own scope and stay separate.
    if (sid !== lastSid) {
      lastSid = sid;
      if (armed && armed.kind === 'session' && armed.sid !== sid) armed = null;
    }
    if (!actionsEnabled()) return null;
    const childTargets = entry && Array.isArray(entry.childTargets) ? entry.childTargets : [];
    const fingerprint = version(session, childTargets);
    const build = () => buildRow(session, sid, childTargets);
    return v && typeof v.Memo === 'function'
      ? v.Memo(`actions:${sid}`, fingerprint, build)
      : build();
  }

  return {
    render,
    version,
    sidebarVersion,
    uiState,
    run,
    runSessionProtect,
    runHandoffArchive,
    runArchiveChildren,
    get busy() {
      return busy;
    },
    get armed() {
      return armed ? { ...armed } : null;
    },
    dispose() {
      disposed = true;
    }
  };
}

module.exports = {
  BOARD_ACTIONS,
  BULK_ACTION,
  HANDOFF_ARCHIVE_ID,
  HANDOFF_RESTORE_ID,
  PROTECT_ID,
  UNPROTECT_ID,
  createActionState
};
