// OpenCode Desktop GUI plugin (Psychoscript, contract 1.22).
//
// One window = one snapshot store (one 2 s poll, one RPC per tick) shared by
// every contribution: the side panel, the + menu item, the command, the
// titlebar pill, the session-header counts and the composer pill. Entries only
// open the panel or read the same store; none opens a second stream.
'use strict';

const plugin = require('@opencode/plugin');

const { createSnapshotStore } = require('./lib/store.js');
const { createPanelState, renderPanel } = require('./lib/panel.js');
const { createGraphState } = require('./lib/graph.js');
const { createActionState } = require('./lib/actions.js');
const entries = require('./lib/entries.js');
const interact = require('./lib/interact.js');

const PLUGIN_VERSION = '0.11.2-rc.2';
const PANEL_ID = 'main';

module.exports = plugin.defineWindow((ctx) => {
  const options = ctx.options || {};
  const autoOpen = options.autoOpen !== false;
  const t = interact.createT(ctx);

  // One store per window (and per plugin load): the panel and all entry points
  // read it. `store.start()` loads at once and ticks every 2 s; the store also
  // restarts itself when sessions appear later (`Sessions.Changed`) or the
  // routed session/server switches (`Sessions.RoutedChanged`).
  const store = createSnapshotStore(ctx);
  store.start();

  // Window-local UI state: selected session/workspace, archived folds and the
  // decision inbox fold survive every 2 s snapshot replacement.
  const panelState = createPanelState(ctx, store, { t });
  const openDeps = { t, version: PLUGIN_VERSION, panelId: PANEL_ID };
  /** @param {string} [sessionId] */
  const openOrProbe = sessionId => interact.openPanelOrProbe(ctx, openDeps, sessionId);

  // P4: the relation graph and the action row mount into the detail pane's
  // fixed slots (header → contract → graph → actions → items). Their state is
  // window-local (zoom/pan/fold/hover, busy/armed) and never snapshot data.
  const graphState = createGraphState(ctx, { store, state: panelState, t });
  const actionState = createActionState(ctx, { store, t });
  /** @type {{ ctx: any, store: any, state: any, t: any, slots?: any }} */
  const panelDeps = {
    ctx,
    store,
    state: panelState,
    t,
    slots: {
      graph: (/** @type {any} */ entry) => graphState.render(entry),
      actions: (/** @type {any} */ entry) => actionState.render(entry),
      version: (
        /** @type {any} */ session,
        /** @type {any} */ props,
        /** @type {any[]} */ children
      ) => `${graphState.version(session, props)}|${actionState.version(session, children)}`,
      handoffArchive: (/** @type {string} */ bid, /** @type {boolean} */ restore) => {
        actionState.runHandoffArchive(bid, restore);
      },
      protectSession: (/** @type {string} */ sid, /** @type {boolean} */ enable) => {
        actionState.runSessionProtect(sid, enable);
      },
      archiveChildren: (
        /** @type {any[]} */ targets,
        /** @type {any} */ opts
      ) => {
        actionState.runArchiveChildren(targets, opts);
      },
      actionUi: () => actionState.uiState(),
      sidebarVersion: (/** @type {string} */ scopeKey) => actionState.sidebarVersion(scopeKey)
    }
  };

  ctx.AddPanel({
    id: PANEL_ID,
    title: t('panel.title'),
    description: t('panel.description'),
    icon: 'lock',
    order: 20,
    width: 720,
    fallback: true,
    mobile: { title: t('panel.title'), order: 60, kind: 'menu', icon: 'lock' },
    list: (sessionId, open) => {
      const openList = Array.isArray(open) ? open : [];
      if (
        !autoOpen &&
        !openList.includes(PANEL_ID) &&
        !openList.includes(`${ctx.id}:${PANEL_ID}`)
      ) {
        return [];
      }
      return [{ instance: PANEL_ID, title: t('panel.title'), icon: 'lock', fallback: true }];
    },
    render: (view, props) => renderPanel(view, props, panelDeps)
  });

  ctx.AddCommand({
    id: 'open',
    title: t('command.open'),
    description: t('command.description'),
    keywords: 'collab lease lock handoff queue 协作 租约 交接 队列',
    group: t('command.group'),
    section: 'navigation',
    bind: 'mod+shift+l',
    slash: { name: 'collab' },
    enabled: () => {
      try {
        const sessions = ctx.GetService('Sessions');
        const routed = sessions.Routed();
        return Boolean(routed && routed.id);
      } catch {
        return false;
      }
    },
    run: () => {
      openOrProbe();
    }
  });

  // Always offered in the host's + menu, in every PanelState (closed / listed
  // / selected / visible): no `opened` predicate, so the host never hides it.
  // Clicking opens or focuses the existing panel (never toggles/closes it and
  // never adds a second tab).
  ctx.AddMenuItem({
    menu: 'session.panel',
    id: 'open',
    title: t('panel.open'),
    icon: 'lock',
    run: sessionId => openOrProbe(sessionId)
  });

  ctx.AddTitlebarItem({
    id: 'status',
    show: () => entries.titlebarView(store, t),
    run: () => openOrProbe()
  });

  ctx.AddSlot({
    id: 'header',
    at: 'session.header',
    order: 20,
    render: (view, props) =>
      entries.headerCountsNode(view, props, {
        ctx,
        store,
        t,
        version: PLUGIN_VERSION,
        panelId: PANEL_ID
      })
  });

  ctx.AddComposerPill({
    id: 'collab',
    order: 20,
    show: props => {
      const snapshot = store.state.data;
      const sid = props && props.sessionId ? String(props.sessionId) : '';
      return entries.composerPillView(snapshot, sid, t);
    }
  });
});
