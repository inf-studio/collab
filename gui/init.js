// OpenCode Desktop GUI plugin (Psychoscript, contract 1.22).
//
// P1 skeleton: registers the panel plus two extra entry points (command and
// session.panel menu) without touching RPC yet. The data store, board
// derivation, graph and action hooks land in P2-P4; keep the setup small and
// move logic into ./lib/*.js as those phases arrive.
'use strict';

const plugin = require('@opencode/plugin');
const ui = require('@opencode/ui');

const PLUGIN_VERSION = '0.11.0-rc.1';
const PANEL_ID = 'main';

module.exports = plugin.defineWindow((ctx) => {
  const options = ctx.options || {};
  const autoOpen = options.autoOpen !== false;

  const getLayout = () => ctx.GetService('Layout');
  const getSessions = () => ctx.GetService('Sessions');
  const getToast = () => ctx.GetService('Toast');

  const showProbeToast = () => {
    getToast().Info(
      `Collab ${PLUGIN_VERSION}`,
      `contract ${ctx.contract} · panel "${ctx.id}:${PANEL_ID}" · no routed session`
    );
  };

  /** @param {string} [sessionId] */
  const openCollab = (sessionId) => {
    const session = sessionId || getSessions().Routed()?.id;
    if (!session) {
      showProbeToast();
      return;
    }
    getLayout().OpenPanel(PANEL_ID, sessionId ? { sessionId } : undefined);
  };

  ctx.AddPanel({
    id: PANEL_ID,
    title: 'Collab',
    description: 'Cross-session collaboration board',
    icon: 'lock',
    order: 20,
    width: 360,
    fallback: true,
    mobile: { title: 'Collab', order: 20, kind: 'tab', icon: 'lock' },
    list: (_sessionId, open) => {
      if (!autoOpen && !open.includes(PANEL_ID)) return [];
      return [{ instance: PANEL_ID, title: 'Collab', icon: 'lock' }];
    },
    render: (view, props) => {
      const sessionId = props?.sessionId || '';
      return ui.col({ pad: 12, gap: 8, grow: 1 }, [
        ui.text(`Collab ${PLUGIN_VERSION}`, { role: 'heading' }),
        ui.text(`contract ${ctx.contract} · plugin ${ctx.id}`),
        ui.text(sessionId ? `session ${sessionId}` : 'no routed session'),
        ui.text(props?.directory ? `workspace ${props.directory}` : 'no workspace')
      ]);
    }
  });

  ctx.AddCommand({
    id: 'open',
    title: 'Collab: Open panel',
    description: 'Open the Collab sidebar panel',
    keywords: 'collab handoff lock queue sidebar',
    group: 'Collab',
    section: 'navigation',
    bind: 'mod+shift+l',
    slash: { name: 'collab' },
    run: () => openCollab()
  });

  ctx.AddMenuItem({
    menu: 'session.panel',
    id: 'open',
    title: 'Collab',
    icon: 'lock',
    opened: (sessionId) => {
      const state = getLayout().PanelState(PANEL_ID, sessionId);
      return state === 'selected' || state === 'visible';
    },
    run: (sessionId) => openCollab(sessionId)
  });
});
