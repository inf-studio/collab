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
  /** @type {{ id: string, sid: string } | null} */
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

  /**
   * The arm a given rendered session would show. When the snapshot's selection
   * moved on but no render has cleared the stored arm yet, the version still
   * answers the effective (unarmed) view for the new session, so a memo does
   * not record a stale arm.
   * @param {any} session
   */
  function effectiveArmed(session) {
    if (!armed) return null;
    const sid = session && session.sid ? String(session.sid) : '';
    if (sid && armed.sid !== sid) return null;
    return armed;
  }

  /** @param {any} session */
  function version(session) {
    const effective = effectiveArmed(session);
    return fmt.versionOf([
      'actions',
      busy,
      effective ? [effective.id, effective.sid] : null,
      actionsEnabled(),
      fmt.localeKey(ctx)
    ]);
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
        armed = { id, sid };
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
          : 'action.archiveConfirm';
    const note =
      id === 'freeze'
        ? 'action.freezeDesc'
        : id === 'unfreeze'
          ? 'action.unfreezeDesc'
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
   */
  async function run(id, sid) {
    if (busy !== null) return;
    // Captured once, before the confirmation: everything below belongs to the
    // session that was on screen when the click happened.
    const target = sid;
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

  /** @param {any} session @param {string} sid */
  function buildRow(session, sid) {
    /** @type {any[]} */
    const buttons = [];
    for (const id of BOARD_ACTIONS) {
      const isArmed = armedHere(id, sid);
      const text = isArmed ? `${t('action.armed')} ${label(id)}` : label(id);
      buttons.push(
        ui.button({
          key: `action:${id}`,
          text,
          variant: id === 'archive' ? 'danger' : 'neutral',
          size: 'small',
          disabled: busy !== null,
          help: `${label(id)} · ${sid}`,
          onPress: () => {
            void run(id, sid);
          }
        })
      );
    }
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
   * @param {{ view?: any, props?: any, session?: any, deps?: any }} entry
   */
  function render(entry) {
    const v = entry ? entry.view : undefined;
    const session = entry ? entry.session : undefined;
    const sid = session && session.sid ? String(session.sid) : '';
    if (!sid) return null;
    // Switching selection drops the arm (A → B → A must not resurrect it).
    if (sid !== lastSid) {
      lastSid = sid;
      if (armed && armed.sid !== sid) armed = null;
    }
    if (!actionsEnabled()) return null;
    const fingerprint = version(session);
    const build = () => buildRow(session, sid);
    return v && typeof v.Memo === 'function'
      ? v.Memo(`actions:${sid}`, fingerprint, build)
      : build();
  }

  return {
    render,
    version,
    run,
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
  createActionState
};
