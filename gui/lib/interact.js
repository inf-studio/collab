// Service-facing actions of the Psychoscript GUI: opening the panel, the probe
// toast, jumping to a session and copying a sid. Shared by the panel rows and
// the entry points (`entries.js`, `init.js`) so the two can never drift apart.
//
// No `ui` import here: these are plain synchronous service calls. A missing
// service degrades to a toast (never an exception out of a press handler).
'use strict';

const LOCAL_SERVER = 'this computer';

/**
 * The translator bound to the host's I18n service. The service is looked up per
 * call so a locale switch is reflected on the next render; a host without I18n
 * (a test double) falls back to the key itself.
 * @param {any} ctx
 * @returns {(key: string, args?: Record<string, any>) => string}
 */
function createT(ctx) {
  return (key, args) => {
    try {
      const i18n = ctx.GetService('I18n');
      if (i18n && typeof i18n.T === 'function') return i18n.T(key, args);
    } catch {
      /* fall through to the key */
    }
    return key;
  };
}

/**
 * @param {any} ctx
 * @param {string} name
 * @returns {any}
 */
function getService(ctx, name) {
  try {
    return ctx.GetService(name);
  } catch {
    return undefined;
  }
}

/**
 * Shows a toast on whichever Toast API the host provides: the 2.6.4 `Show(spec)`
 * first, then the legacy helpers for a host that only exposes those.
 * @param {any} ctx
 * @param {{ title: string, description?: string, variant?: string }} spec
 */
function toastShow(ctx, spec) {
  const toast = getService(ctx, 'Toast');
  if (!toast) return;
  try {
    if (typeof toast.Show === 'function') {
      toast.Show(spec);
      return;
    }
    if (spec.variant === 'error' && typeof toast.Error === 'function') {
      toast.Error(spec.title, spec.description);
      return;
    }
    if (spec.variant === 'success' && typeof toast.Success === 'function') {
      toast.Success(spec.title, spec.description);
      return;
    }
    if (typeof toast.Info === 'function') toast.Info(spec.title, spec.description);
  } catch {
    /* a toast must never break a press handler */
  }
}

/**
 * The read-only probe toast: proves the GUI loaded and names the contract,
 * plugin, panel key, app version/platform and source server. Every field is
 * read defensively so a host missing one still shows a useful toast.
 * @param {any} ctx
 * @param {{ t: (key: string, args?: Record<string, any>) => string, version: string, panelId: string }} deps
 */
function probeToast(ctx, deps) {
  const { t, version, panelId } = deps;
  const app = getService(ctx, 'App');
  const sessions = getService(ctx, 'Sessions');
  let routed;
  try {
    routed = sessions && typeof sessions.Routed === 'function' ? sessions.Routed() : undefined;
  } catch {
    routed = undefined;
  }
  const serverId = routed && routed.serverId ? String(routed.serverId) : '';
  const server = !serverId || serverId === 'local' ? LOCAL_SERVER : serverId;
  const appVersion = app && app.Version ? String(app.Version) : 'unknown';
  const platform = app && app.Platform ? String(app.Platform) : 'unknown';
  toastShow(ctx, {
    title: t('probe.title'),
    description: t('probe.description', {
      version,
      id: ctx && ctx.id ? ctx.id : 'collab',
      panel: `${ctx && ctx.id ? ctx.id : 'collab'}:${panelId}`,
      app: appVersion,
      platform,
      server
    }),
    variant: 'success'
  });
}

/**
 * Opens the panel for `sessionId`, or the routed session, or shows the probe
 * toast when there is no session to open it on.
 * @param {any} ctx
 * @param {{ t: any, version: string, panelId: string }} deps
 * @param {string} [sessionId]
 */
function openPanelOrProbe(ctx, deps, sessionId) {
  const { t, version, panelId } = deps;
  if (!sessionId) {
    const sessions = getService(ctx, 'Sessions');
    let routed;
    try {
      routed = sessions && typeof sessions.Routed === 'function' ? sessions.Routed() : undefined;
    } catch {
      routed = undefined;
    }
    if (!routed || !routed.id) {
      probeToast(ctx, deps);
      return;
    }
    const layout = ctx.GetService('Layout');
    layout.OpenPanel(panelId, { instance: panelId });
    return;
  }
  const layout = ctx.GetService('Layout');
  layout.OpenPanel(panelId, { sessionId: String(sessionId), instance: panelId });
}

/**
 * Opens a session's tab (`Tabs.Open`). The server comes from the snapshot's
 * source, else the routed session's `serverId`; none at all is a failure toast
 * (a row from nowhere cannot be opened). `Tabs.Open` returning `null` is the
 * documented "could not open" answer and is treated the same as a throw.
 * @param {any} ctx
 * @param {any} store
 * @param {(key: string, args?: Record<string, any>) => string} t
 * @param {string} sid
 * @param {string} [failKey]
 */
function jumpToSession(ctx, store, t, sid, failKey) {
  const key = failKey || 'row.jumpFailed';
  const sessions = getService(ctx, 'Sessions');
  const sourceServer =
    store && store.state && store.state.source && store.state.source.server
      ? String(store.state.source.server)
      : '';
  let routedServer = '';
  try {
    const routed = sessions && typeof sessions.Routed === 'function' ? sessions.Routed() : undefined;
    routedServer = routed && routed.serverId ? String(routed.serverId) : '';
  } catch {
    routedServer = '';
  }
  const server = sourceServer || routedServer;
  try {
    if (!server) throw new Error('no server');
    const tabs = ctx.GetService('Tabs');
    const result = tabs.Open({ server, sessionId: String(sid ?? ''), focus: true });
    if (result === null || result === undefined) throw new Error('no tab');
  } catch {
    toastShow(ctx, {
      title: t(key),
      description: String(sid ?? ''),
      variant: 'error'
    });
  }
}

/**
 * Copies `value` (`System.CopyText` is synchronous in 2.6.x — `void`) and
 * toasts the outcome with the given catalog keys. A throw from the host
 * service becomes the failure toast.
 * @param {any} ctx
 * @param {(key: string, args?: Record<string, any>) => string} t
 * @param {string} value
 * @param {{ copiedKey: string, failedKey: string }} keys
 */
function copyValue(ctx, t, value, keys) {
  const text = String(value ?? '');
  try {
    const system = ctx.GetService('System');
    system.CopyText(text);
    toastShow(ctx, { title: t(keys.copiedKey), description: text, variant: 'success' });
  } catch {
    toastShow(ctx, { title: t(keys.failedKey), variant: 'error' });
  }
}

/**
 * Copies a sid and toasts the outcome (legacy `row.copied` wording).
 * @param {any} ctx
 * @param {(key: string, args?: Record<string, any>) => string} t
 * @param {string} sid
 */
function copySid(ctx, t, sid) {
  copyValue(ctx, t, sid, { copiedKey: 'row.copied', failedKey: 'row.copyFailed' });
}

/**
 * Copies a hand-off `bid` and toasts the outcome (`row.copiedBid`).
 * @param {any} ctx
 * @param {(key: string, args?: Record<string, any>) => string} t
 * @param {string} bid
 */
function copyBid(ctx, t, bid) {
  copyValue(ctx, t, bid, { copiedKey: 'row.copiedBid', failedKey: 'row.copyBidFailed' });
}

module.exports = {
  LOCAL_SERVER,
  copyBid,
  copySid,
  copyValue,
  createT,
  getService,
  jumpToSession,
  openPanelOrProbe,
  probeToast,
  toastShow
};
