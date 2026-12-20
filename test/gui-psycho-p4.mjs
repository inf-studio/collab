/**
 * P4 tests for the Psychoscript GUI: the `ui.canvas` relation graph
 * (`gui/lib/graph.js`) and the confirmed write-action row (`gui/lib/actions.js`),
 * plus their wiring into the detail pane (`init.js` slots) and the stable-row /
 * memo semantics across polls.
 *
 * No real host, no DOM: `test/gui-psycho-harness.mjs` supplies the vm loader,
 * fake `@opencode/ui` constructors, keyed memo view and service doubles.
 */
import {
  ROOT,
  createFakeCtx,
  createFakeI18n,
  createFakeSignal,
  createFakeStore,
  createFakeUi,
  createFakeView,
  createLoader,
  deferred,
  emptySnapshot,
  fakeSession,
  flush,
  okResponse
} from './gui-psycho-harness.mjs';
import { resolve } from 'node:path';

const checks = [];
const expect = (title, ok, detail = '') => {
  checks.push({ title, ok: Boolean(ok) });
  console.log(`  ${ok ? '✓' : '✗'} ${title}${detail ? ` — ${detail}` : ''}`);
};
const json = value => JSON.stringify(value);
const clone = value => JSON.parse(JSON.stringify(value));
const NOW = 1_760_000_000_000;
const approx = (a, b, epsilon = 0.2) => Math.abs(Number(a) - Number(b)) <= epsilon;

/* ----------------------------------------------------------------- fixtures */

function graphSnapshot() {
  return {
    at: NOW,
    reachable: true,
    actions: true,
    index: { available: true },
    sessions: [
      { sid: 'ses_alpha', title: 'Alpha 主线', agent: 'build', busy: true, workspace: '/data/project/alpha' },
      { sid: 'ses_beta', title: 'Beta 协作', agent: 'build', busy: false, workspace: '/data/project/alpha' },
      { sid: 'ses_child', title: '子会话', agent: 'explore', busy: false, workspace: '/data/project/alpha', parent: 'ses_alpha' },
      { sid: 'ses_gamma', title: 'Gamma', agent: 'build', busy: false, workspace: '/data/project/beta' }
    ],
    locks: [],
    queue: [],
    handoffs: [
      { bid: 'b_1', state: 'open', ageMs: 1000, from: 'ses_alpha', claimBy: 'ses_beta', workspace: '/data/project/alpha', title: '交接一' },
      { bid: 'b_spawn', state: 'claimed', ageMs: 2000, from: 'ses_alpha', claimBy: 'ses_child', workspace: '/data/project/alpha', kind: 'spawn', spawned: 'ses_child' },
      { bid: 'b_cross', state: 'open', ageMs: 3000, from: 'ses_alpha', claimBy: 'ses_gamma', workspace: '/data/project/beta' },
      { bid: 'b_extra', state: 'open', ageMs: 4000, from: 'ses_beta', claimBy: 'ses_gamma', workspace: '/data/project/beta' }
    ]
  };
}

function truncatedSnapshot() {
  const snap = graphSnapshot();
  snap.sessions = [{ sid: 'ses_alpha', title: 'Alpha', agent: 'build', busy: false, workspace: '/data/project/alpha' }];
  snap.handoffs = [];
  for (let index = 1; index <= 10; index += 1) {
    const sid = `ses_n${String(index).padStart(2, '0')}`;
    snap.sessions.push({ sid, title: `N${index}`, agent: 'build', busy: false, workspace: '/data/project/alpha' });
    snap.handoffs.push({ bid: `b_n${index}`, state: 'open', ageMs: 1000, from: 'ses_alpha', claimBy: sid, workspace: '/data/project/alpha' });
  }
  return snap;
}

/* --------------------------------------------------------------- tree utils */

function walk(node, visit) {
  if (!node || typeof node !== 'object') return;
  visit(node);
  if (Array.isArray(node.children)) for (const child of node.children) walk(child, visit);
}
function findNode(root, predicate) {
  let hit;
  walk(root, node => {
    if (!hit && predicate(node)) hit = node;
  });
  return hit;
}
function findByKey(root, key) {
  return findNode(root, node => node && node.props && node.props.key === key);
}
function collectText(root) {
  const parts = [];
  walk(root, node => {
    if (node.type === 'text') parts.push(String(node.content ?? ''));
    else if (
      (node.type === 'badge' || node.type === 'button' || node.type === 'pill') &&
      typeof node.props?.text === 'string'
    ) {
      parts.push(node.props.text);
    }
  });
  return parts.join('\n');
}
function press(node) {
  if (!node) throw new Error('press: node not found');
  const handler = node.props?.onPress;
  if (typeof handler !== 'function') throw new Error(`press: node ${node.props?.key ?? node.type} has no onPress`);
  return handler({ kind: 'press', key: node.props?.key });
}
function round2(value) {
  return Math.round(value * 100) / 100;
}

/* ============================================================ 1. GRAPH ==== */

console.log('\n1. graph derivation + ui.canvas rendering');
{
  const fakeUi = createFakeUi();
  const loader = createLoader({
    modules: {
      '@opencode/plugin': { defineWindow: setup => ({ setup }) },
      '@opencode/ui': fakeUi.ui
    }
  });
  const core = loader.fromRoot('gui/lib/core.js');
  const graphModule = loader.fromRoot('gui/lib/graph.js');
  const panelModule = loader.fromRoot('gui/lib/panel.js');
  const i18n = createFakeI18n('en');

  function makeGraphEnv(options = {}) {
    const snapshot = options.snapshot === undefined ? graphSnapshot() : options.snapshot;
    const store = createFakeStore({
      loading: false,
      data: snapshot,
      at: NOW,
      sourceKey: 'srv\nses_alpha',
      source: { server: 'srv', session: 'ses_alpha' }
    });
    const session = fakeSession('ses_alpha', { serverId: 'srv', directory: '/data/project/alpha' });
    const ctxWrap = createFakeCtx({
      session,
      list: [session],
      services: { I18n: i18n.service },
      rpc: async () => okResponse(snapshot)
    });
    const state = panelModule.createPanelState(ctxWrap.ctx, store, { t: i18n.t });
    const graph = graphModule.createGraphState(ctxWrap.ctx, { store, state, t: i18n.t });
    return { store, state, graph, ctx: ctxWrap.ctx };
  }

  function renderGraph(env, session, view = createFakeView(), propsOverride = {}) {
    return env.graph.render({
      view,
      props: {
        sessionId: 'ses_alpha',
        placement: 'side',
        width: 900,
        height: 720,
        ...propsOverride
      },
      session,
      deps: { ctx: env.ctx, store: env.store, state: env.state, t: i18n.t }
    });
  }
  function canvasOf(node) {
    return findByKey(node, 'graph-canvas');
  }
  function boxOf(env) {
    return core.viewBoxOf(env.graph.zoom, env.graph.pan);
  }
  function eventAt(env, gx, gy, extra = {}) {
    const box = boxOf(env);
    return {
      kind: 'pointer',
      nx: (gx - box.x) / box.width,
      ny: (gy - box.y) / box.height,
      ...extra
    };
  }
  function clickGraphPoint(env, session, gx, gy) {
    const node = renderGraph(env, session);
    const canvas = canvasOf(node);
    const event = eventAt(env, gx, gy, { button: 'left' });
    canvas.props.onPointerDown({ ...event, kind: 'pointer-down' });
    canvas.props.onPointerUp({ ...event, kind: 'pointer-up' });
  }
  function layoutFor(env, session) {
    const snapshot = env.store.state.data;
    const sel = session
      ? { level: 'session', workspace: session.workspace, sid: session.sid }
      : env.state.selectedWorkspace !== null
        ? { level: 'workspace', workspace: env.state.selectedWorkspace }
        : { level: 'global' };
    const graph = core.buildGraph(snapshot, [], {
      level: sel.level,
      workspace: sel.workspace,
      session: sel.level === 'session' ? sel.sid : undefined
    });
    const layout = core.layoutGraph(graph.nodes, {
      center: sel.level === 'session' ? sel.sid : undefined,
      label: node => (node.kind === 'workspace' ? node.label || i18n.t('panel.global') : node.label)
    });
    return { graph, layout, sel };
  }

  // --- L0 global: workspaces as nodes, merged cross-workspace edge.
  {
    const env = makeGraphEnv();
    const node = renderGraph(env, undefined);
    const canvas = canvasOf(node);
    const { graph, layout } = layoutFor(env, undefined);
    expect(
      'L0 global: canvas has a 2-tuple [640,360] viewBox at 1× zoom, responsive 548×308 size at panel width 900, declared props only',
      Boolean(canvas) &&
        Array.isArray(canvas.props.viewBox) &&
        canvas.props.viewBox.length === 2 &&
        json(canvas.props.viewBox) === json([640, 360]) &&
        canvas.props.w === 548 &&
        canvas.props.h === 308 &&
        typeof canvas.props.onScroll === 'function' &&
        typeof canvas.props.onPointerDown === 'function' &&
        typeof canvas.props.onPointerMove === 'function' &&
        typeof canvas.props.onPointerUp === 'function' &&
        canvas.props.label === 'Relations',
      json({ viewBox: canvas?.props?.viewBox, w: canvas?.props?.w, h: canvas?.props?.h })
    );
    const wrap = findByKey(node, 'graph-canvas-wrap');
    expect(
      'canvas is wrapped in a centered flex row so host box-alignment semantics cannot break centering',
      wrap &&
        wrap.type === 'row' &&
        wrap.props.w === 'full' &&
        wrap.props.justify === 'center' &&
        wrap.props.align === 'center' &&
        wrap.children[0] === canvas,
      json(wrap?.props)
    );
    expect(
      'L0 global graph derives 2 workspace nodes and the merged alpha→beta handoff edge (count 2)',
      graph.nodes.length === 2 &&
        graph.nodes.every(item => item.kind === 'workspace') &&
        graph.edges.length === 1 &&
        graph.edges[0].from === '/data/project/alpha' &&
        graph.edges[0].to === '/data/project/beta' &&
        graph.edges[0].count === 2,
      json(graph)
    );
    const edgeOps = canvas.props.shapes.filter(op => op.kind === 'line');
    const rectOps = canvas.props.shapes.filter(op => op.kind === 'rect' && op.rect[3] === core.GRAPH_BOX_H);
    expect(
      'L0 canvas shapes: one line per edge + one node rect per node, coordinates from core.layoutGraph',
      edgeOps.length === 1 &&
        rectOps.length === 2 &&
        graph.nodes.every(workspaceNode => {
          const point = layout.points.get(workspaceNode.id);
          const width = layout.widths.get(workspaceNode.id);
          return rectOps.some(
            op =>
              approx(op.rect[0], round2(point.x - width / 2)) &&
              approx(op.rect[1], round2(point.y - core.GRAPH_BOX_H / 2)) &&
              approx(op.rect[2], round2(width))
          );
        }),
      `${edgeOps.length} edges / ${rectOps.length} nodes`
    );
    expect(
      'L0 canvas: workspace labels are overlay children with pin coordinates and truncated text',
      (() => {
        const labels = canvas.children.filter(child => String(child.props?.key ?? '').startsWith('graph-label:'));
        const alpha = labels.find(child => child.props.key === 'graph-label:/data/project/alpha');
        const text = alpha && findNode(alpha, item => item.type === 'text');
        return (
          labels.length === 2 &&
          alpha &&
          typeof alpha.props.pin?.left === 'number' &&
          typeof alpha.props.pin?.top === 'number' &&
          text &&
          String(text.content).length <= core.GRAPH_LABEL_MAX
        );
      })(),
      json(canvas.children.map(child => child.props?.key))
    );
    const legend = findByKey(node, 'graph-legend');
    expect(
      'L0 legend names the global level, the node cap and the hint; empty/truncated markers absent',
      findByKey(node, 'slot-graph') &&
        legend &&
        String(legend.content).includes('global') &&
        String(legend.content).includes('at most 8 nodes') &&
        String(legend.content).includes('double-click resets') &&
        !findByKey(node, 'graph-more') &&
        !findByKey(node, 'graph-empty'),
      String(legend?.content)
    );
  }

  // --- responsive canvas size + scaled overlay labels (0.11.0-rc.2).
  {
    const size = graphModule.canvasSizeOf;
    expect(
      'canvasSizeOf: 900→548×308, 720→368×207, 1280→560×315, mobile 400→380×214, missing width→720 default',
      json(size({ width: 900, placement: 'side' })) === json({ w: 548, h: 308 }) &&
        json(size({ width: 720, placement: 'side' })) === json({ w: 368, h: 207 }) &&
        json(size({ width: 1280, placement: 'side' })) === json({ w: 560, h: 315 }) &&
        json(size({ width: 400, placement: 'mobile' })) === json({ w: 380, h: 214 }) &&
        json(size(undefined)) === json({ w: 368, h: 207 }) &&
        json(size({ width: 100, placement: 'side' })) === json({ w: 180, h: 101 }),
      json({
        w900: size({ width: 900, placement: 'side' }),
        w720: size({ width: 720, placement: 'side' }),
        w1280: size({ width: 1280, placement: 'side' }),
        mobile: size({ width: 400, placement: 'mobile' })
      })
    );

    const env = makeGraphEnv();
    const wideNew = renderGraph(env, undefined, createFakeView(), { width: 1280 });
    const wideCanvas = canvasOf(wideNew);
    expect(
      'panel width 1280 clamps the canvas at 560×315 and keeps the 16:9 2-tuple viewBox',
      wideCanvas.props.w === 560 &&
        wideCanvas.props.h === 315 &&
        json(wideCanvas.props.viewBox) === json([640, 360]),
      json({ w: wideCanvas.props.w, h: wideCanvas.props.h })
    );
    const mobileNew = renderGraph(env, undefined, createFakeView(), {
      placement: 'mobile',
      width: 400
    });
    const mobileCanvas = canvasOf(mobileNew);
    expect(
      'mobile panel width 400 uses the full content width (380×214)',
      mobileCanvas.props.w === 380 && mobileCanvas.props.h === 214,
      json({ w: mobileCanvas.props.w, h: mobileCanvas.props.h })
    );

    // Scaled overlay labels at 548×308: font ≈ 9 × min(scaleX, scaleY), box
    // height follows font size, label width/center match the node in canvas
    // points (never the old fixed 10px / 14px geometry).
    const scaleX = 548 / 640;
    const scaleY = 308 / 360;
    const expectedFont = Math.max(4, round2(9 * Math.min(scaleX, scaleY)));
    const expectedLabelH = Math.max(9, Math.ceil(expectedFont + 4));
    const { layout } = layoutFor(env, undefined);
    const alphaPoint = layout.points.get('/data/project/alpha');
    const alphaWidth = layout.widths.get('/data/project/alpha');
    const expectedLabelW = Math.max(8, (alphaWidth - core.GRAPH_BADGE_W - 4) * scaleX);
    const expectedCenter = (alphaPoint.x - core.GRAPH_BADGE_W / 2) * scaleX;
    const expectedLeft = expectedCenter - expectedLabelW / 2;
    const expectedTop = alphaPoint.y * scaleY - expectedLabelH / 2;
    const labels = wideCanvas.children.filter(child =>
      String(child.props?.key ?? '').startsWith('graph-label:')
    );
    // reuse env at width 900 by re-rendering with fresh view
    const baseNew = renderGraph(env, undefined, createFakeView(), { width: 900 });
    const baseCanvas = canvasOf(baseNew);
    const alphaLabel = baseCanvas.children.find(
      child => child.props?.key === 'graph-label:/data/project/alpha'
    );
    const alphaText = alphaLabel && findNode(alphaLabel, item => item.type === 'text');
    expect(
      'overlay label scales font and pin box to canvas points (width 900 → font 7.7, h 12, width/center match)',
      alphaLabel &&
        alphaText &&
        approx(alphaText.props.size, expectedFont, 0.01) &&
        approx(alphaText.props.size, 7.7, 0.05) &&
        alphaLabel.props.h === expectedLabelH &&
        alphaLabel.props.h === 12 &&
        approx(alphaLabel.props.w, round2(expectedLabelW), 0.01) &&
        approx(alphaLabel.props.pin.left, round2(expectedLeft), 0.01) &&
        approx(alphaLabel.props.pin.top, round2(expectedTop), 0.01),
      json({
        fontSize: alphaText?.props?.size,
        expectedFont,
        labelH: alphaLabel?.props?.h,
        expectedLabelH,
        w: alphaLabel?.props?.w,
        expectedLabelW,
        pin: alphaLabel?.props?.pin,
        expectedLeft,
        expectedTop
      })
    );
    expect(
      'labels fit their node box at 560 width (full truncated label text, scaled font 7.88, box wider than 2 chars)',
      (() => {
        const wideAlpha = wideCanvas.children.find(
          child => child.props?.key === 'graph-label:/data/project/alpha'
        );
        const wideText = wideAlpha && findNode(wideAlpha, item => item.type === 'text');
        const fullLabel = layout.labels.get('/data/project/alpha');
        const scaleWideX = 560 / 640;
        const scaleWideY = 315 / 360;
        const expectedWideFont = Math.max(4, round2(9 * Math.min(scaleWideX, scaleWideY)));
        const expectedWideW = Math.max(8, (alphaWidth - core.GRAPH_BADGE_W - 4) * scaleWideX);
        return (
          wideAlpha &&
          wideText &&
          approx(wideText.props.size, expectedWideFont, 0.01) &&
          [...String(wideText.content)].length === [...String(fullLabel)].length &&
          [...String(wideText.content)].length > 2 &&
          approx(wideAlpha.props.w, round2(expectedWideW), 0.01) &&
          wideAlpha.props.w >= wideText.props.size * 2
        );
      })(),
      json({
        labels: labels.map(child => child.props?.key),
        wideProps: wideCanvas.children.find(
          child => child.props?.key === 'graph-label:/data/project/alpha'
        )?.props
      })
    );

    // Changing props.width changes the graph version and rebuilds the memo
    // with the new canvas dimensions.
    const view = createFakeView();
    const version900 = env.graph.version(undefined, { width: 900, placement: 'side' });
    const version1280 = env.graph.version(undefined, { width: 1280, placement: 'side' });
    const first900 = renderGraph(env, undefined, view, { width: 900 });
    const then1280 = renderGraph(env, undefined, view, { width: 1280 });
    const graphMemoResize = view.memoCalls.filter(memo => memo.key === 'graph').at(-1);
    expect(
      'props.width change alters the graph memo version, misses the memo and updates canvas w/h',
      version900 !== version1280 &&
        graphMemoResize &&
        graphMemoResize.hit === false &&
        canvasOf(first900).props.w === 548 &&
        canvasOf(then1280).props.w === 560 &&
        canvasOf(then1280).props.h === 315 &&
        canvasOf(first900) !== canvasOf(then1280),
      json({
        changed: version900 !== version1280,
        hit: graphMemoResize?.hit,
        w: canvasOf(then1280)?.props?.w
      })
    );
  }

  // --- L1 workspace: sessions + ghost workspace node, cross edge dashed.
  {
    const env = makeGraphEnv();
    env.state.selectWorkspace('/data/project/alpha');
    const node = renderGraph(env, undefined);
    const canvas = canvasOf(node);
    const { graph, layout } = layoutFor(env, undefined);
    const rectOps = canvas.props.shapes.filter(op => op.kind === 'rect' && op.rect[3] === core.GRAPH_BOX_H);
    expect(
      'L1 workspace: nodes are alpha sessions + the beta workspace ghost; cross edge lands on the ghost',
      env.graph.levelOf(undefined) === 'workspace' &&
        graph.nodes.some(item => item.id === 'ses_alpha') &&
        graph.nodes.some(item => item.id === 'ses_child') &&
        graph.nodes.some(item => item.id === '/data/project/beta' && item.kind === 'workspace') &&
        !graph.nodes.some(item => item.id === 'ses_gamma') &&
        graph.edges.some(edge => edge.from === 'ses_alpha' && edge.to === '/data/project/beta'),
      json(graph.nodes.map(item => item.id))
    );
    const lineFor = (from, to) =>
      canvas.props.shapes.find(
        op =>
          op.kind === 'line' &&
          approx(op.from[0], layout.points.get(from).x) &&
          approx(op.to[0], layout.points.get(to).x) &&
          approx(op.from[1], layout.points.get(from).y) &&
          approx(op.to[1], layout.points.get(to).y)
      );
    expect(
      'L1 line styles: cross-boundary edge dashed [4,3] (kind-independent), spawn dotted [1,3], handoff solid',
      json(lineFor('ses_alpha', '/data/project/beta')?.dash) === json([4, 3]) &&
        json(lineFor('ses_alpha', 'ses_child')?.dash) === json([1, 3]) &&
        lineFor('ses_alpha', 'ses_beta')?.dash === undefined,
      json({
        cross: lineFor('ses_alpha', '/data/project/beta')?.dash,
        spawn: lineFor('ses_alpha', 'ses_child')?.dash,
        handoff: lineFor('ses_alpha', 'ses_beta')?.dash
      })
    );
    expect(
      'L1 legend reads workspace',
      String(findByKey(node, 'graph-legend')?.content).includes('workspace')
    );
    // workspace node rects count == visible graph nodes
    expect(
      'L1 node rect count matches layout nodes',
      rectOps.length === graph.nodes.length && graph.nodes.every(item => layout.points.has(item.id)),
      `${rectOps.length}/${graph.nodes.length}`
    );
  }

  // --- L2 session: selected session centred, neighbours ±1 hop, subagent edge.
  {
    const env = makeGraphEnv();
    env.state.pickSession('ses_alpha');
    const session = { sid: 'ses_alpha', workspace: '/data/project/alpha' };
    const node = renderGraph(env, session);
    const canvas = canvasOf(node);
    const { graph, layout } = layoutFor(env, session);
    expect(
      'L2 session: selected session is the centre at (320,180); neighbours include parent/subagent edges',
      env.graph.levelOf(session) === 'session' &&
        layout.points.get('ses_alpha').x === 320 &&
        layout.points.get('ses_alpha').y === 180 &&
        graph.nodes.length === 4 &&
        graph.edges.some(edge => edge.from === 'ses_alpha' && edge.to === 'ses_child' && edge.kind === 'subagent') &&
        graph.edges.some(edge => edge.from === 'ses_beta' && edge.to === 'ses_gamma'),
      json(graph.nodes.map(item => item.id))
    );
    const rectOps = canvas.props.shapes.filter(op => op.kind === 'rect' && op.rect[3] === core.GRAPH_BOX_H);
    expect(
      'L2 selected node rect uses selected fill/accent stroke; non-selected uses surface-2/border-base',
      rectOps.some(
        op =>
          op.fill === 'surface-selected' &&
          op.stroke === 'accent' &&
          op.strokeWidth === 2 &&
          approx(op.rect[0], round2(320 - layout.widths.get('ses_alpha') / 2))
      ) &&
        rectOps.some(op => op.fill === 'surface-2' && op.stroke === 'border-base' && op.strokeWidth === 1),
      json(rectOps.map(op => ({ fill: op.fill, stroke: op.stroke })))
    );
    expect(
      'L2 legend reads session and labels are truncated to GRAPH_LABEL_MAX code points',
      String(findByKey(node, 'graph-legend')?.content).includes('session') &&
        [...layout.labels.values()].every(label => Array.from(label).length <= core.GRAPH_LABEL_MAX)
    );
  }

  // --- rc.3: canvas clipping, reset button, full-title tooltips.
  {
    const l0Env = makeGraphEnv();
    const l0Node = renderGraph(l0Env, undefined);
    const l0Canvas = canvasOf(l0Node);
    expect(
      'canvas props include a corner-radius clip matching radius (clip: 6 === radius: 6)',
      l0Canvas.props.clip === 6 && l0Canvas.props.radius === 6,
      json({ clip: l0Canvas.props.clip, radius: l0Canvas.props.radius })
    );
    const wsLabel = l0Canvas.children.find(
      child => child.props?.key === 'graph-label:/data/project/alpha'
    );
    expect(
      'workspace label tooltip shows the readable label, not the path id',
      wsLabel && wsLabel.props.help === 'alpha',
      json(wsLabel?.props?.help)
    );

    const env = makeGraphEnv();
    env.state.pickSession('ses_alpha');
    const session = { sid: 'ses_alpha', workspace: '/data/project/alpha' };
    const homeNode = renderGraph(env, session);
    const homeCanvas = canvasOf(homeNode);
    const homeLabel = homeCanvas.children.find(
      child => child.props?.key === 'graph-label:ses_alpha'
    );
    expect(
      'session label tooltip shows the full title, not the session id',
      homeLabel && homeLabel.props.help === 'Alpha 主线',
      json(homeLabel?.props?.help)
    );
    expect(
      'reset button is absent at the home view (1×, pan 0,0)',
      !findByKey(homeNode, 'graph-reset')
    );

    // wheel zoom → reset button appears → press → home view restored.
    homeCanvas.props.onScroll({ kind: 'scroll', dy: -200, nx: 0.5, ny: 0.5 });
    const zoomedNode = renderGraph(env, session);
    const resetBtn = findByKey(zoomedNode, 'graph-reset');
    expect(
      'wheel zoom reveals a clickable graph-reset button with the localized label',
      resetBtn &&
        resetBtn.type === 'button' &&
        resetBtn.props.text === 'Reset view' &&
        typeof resetBtn.props.onPress === 'function',
      json(resetBtn?.props)
    );
    press(resetBtn);
    const resetNode = renderGraph(env, session);
    const resetCanvas = canvasOf(resetNode);
    const resetLabel = resetCanvas.children.find(
      child => child.props?.key === 'graph-label:ses_alpha'
    );
    expect(
      'pressing graph-reset returns to 1×/pan 0, viewBox [640,360], hides the button and re-centers shapes/labels',
      env.graph.zoom === 1 &&
        env.graph.pan.x === 0 &&
        env.graph.pan.y === 0 &&
        json(resetCanvas.props.viewBox) === json([640, 360]) &&
        !findByKey(resetNode, 'graph-reset') &&
        json(resetCanvas.props.shapes) === json(homeCanvas.props.shapes) &&
        resetLabel &&
        json(resetLabel.props.pin) === json(homeLabel.props.pin),
      json({
        zoom: env.graph.zoom,
        pan: env.graph.pan,
        viewBox: resetCanvas.props.viewBox,
        resetButton: Boolean(findByKey(resetNode, 'graph-reset'))
      })
    );

    // drag pan → reset button appears → press → home view restored.
    resetCanvas.props.onPointerDown({ kind: 'pointer-down', button: 'left', nx: 0.02, ny: 0.98 });
    resetCanvas.props.onPointerMove({ kind: 'pointer-move', nx: 0.4, ny: 0.98, buttons: 1 });
    resetCanvas.props.onPointerUp({ kind: 'pointer-up', nx: 0.4, ny: 0.98 });
    const pannedNode = renderGraph(env, session);
    const panResetBtn = findByKey(pannedNode, 'graph-reset');
    expect(
      'dragging the canvas also reveals the reset button',
      Boolean(panResetBtn) && env.graph.pan.x !== 0,
      json({ pan: env.graph.pan })
    );
    press(panResetBtn);
    const pannedResetNode = renderGraph(env, session);
    expect(
      'the reset button after a drag restores pan {0,0} and 1× and disappears again',
      env.graph.zoom === 1 &&
        env.graph.pan.x === 0 &&
        env.graph.pan.y === 0 &&
        json(canvasOf(pannedResetNode).props.viewBox) === json([640, 360]) &&
        !findByKey(pannedResetNode, 'graph-reset'),
      json({ pan: env.graph.pan })
    );
  }

  // --- click selection (session + workspace), zoomed hit test.
  {
    const env = makeGraphEnv();
    env.state.selectWorkspace('/data/project/alpha');
    const { layout } = layoutFor(env, undefined);
    const betaPoint = layout.points.get('ses_beta');
    clickGraphPoint(env, undefined, betaPoint.x, betaPoint.y);
    expect(
      'clicking a session node at L1 picks that session (absolute selection), clearing the workspace',
      env.state.selected === 'ses_beta' && env.state.selectedWorkspace === null,
      json({ selected: env.state.selected, workspace: env.state.selectedWorkspace })
    );
    const betaSession = { sid: 'ses_beta', workspace: '/data/project/alpha' };
    const { layout: betaLayout } = layoutFor(env, betaSession);
    const gammaPoint = betaLayout.points.get('ses_gamma');
    clickGraphPoint(env, betaSession, gammaPoint.x, gammaPoint.y);
    expect(
      'clicking another session node inside L2 switches the selection',
      env.state.selected === 'ses_gamma',
      env.state.selected
    );
    // workspace node click at global level
    const globalEnv = makeGraphEnv();
    const globalCanvas = canvasOf(renderGraph(globalEnv, undefined));
    const globalLayout = layoutFor(globalEnv, undefined).layout;
    const alphaPoint = globalLayout.points.get('/data/project/alpha');
    const workspaceEvent = eventAt(globalEnv, alphaPoint.x, alphaPoint.y, { button: 'left' });
    globalCanvas.props.onPointerDown({ ...workspaceEvent, kind: 'pointer-down' });
    globalCanvas.props.onPointerUp({ ...workspaceEvent, kind: 'pointer-up' });
    expect(
      'clicking a workspace node at L0 selects that workspace',
      globalEnv.state.selectedWorkspace === '/data/project/alpha' && globalEnv.state.selected === null,
      json({ ws: globalEnv.state.selectedWorkspace, sid: globalEnv.state.selected })
    );
    // blank click selects nothing
    const beforeSel = { selected: globalEnv.state.selected, ws: globalEnv.state.selectedWorkspace };
    const blank = { kind: 'pointer', button: 'left', nx: 0.02, ny: 0.98 };
    globalCanvas.props.onPointerDown({ ...blank, kind: 'pointer-down' });
    globalCanvas.props.onPointerUp({ ...blank, kind: 'pointer-up' });
    expect(
      'clicking blank canvas does not change the selection',
      globalEnv.state.selected === beforeSel.selected &&
        globalEnv.state.selectedWorkspace === beforeSel.ws
    );
  }

  // --- zoom (pointer-anchored, clamped), pan (clamped), hit test after zoom.
  {
    const env = makeGraphEnv();
    const session = { sid: 'ses_alpha', workspace: '/data/project/alpha' };
    env.state.pickSession('ses_alpha');
    let node = renderGraph(env, session);
    let canvas = canvasOf(node);
    canvas.props.onScroll({ kind: 'scroll', dy: -200, nx: 0.75, ny: 0.25 });
    node = renderGraph(env, session);
    canvas = canvasOf(node);
    const zoomed = canvas.props.viewBox;
    const zoomBox = boxOf(env);
    const anchorX = zoomBox.x + 0.75 * zoomBox.width;
    const anchorY = zoomBox.y + 0.25 * zoomBox.height;
    expect(
      'wheel up zooms in around the pointer (2-tuple viewBox shrinks, anchor graph point fixed)',
      env.graph.zoom > 1 &&
        zoomed.length === 2 &&
        zoomed[0] < 640 &&
        zoomed[1] < 360 &&
        approx(zoomed[0], round2(zoomBox.width)) &&
        approx(zoomed[1], round2(zoomBox.height)) &&
        approx(anchorX, 480, 1) &&
        approx(anchorY, 90, 1),
      json({ zoom: env.graph.zoom, viewBox: zoomed, anchorX, anchorY })
    );
    const { layout } = layoutFor(env, session);
    const alphaWorld = layout.points.get('ses_alpha');
    const alphaWidth = layout.widths.get('ses_alpha');
    const expectedAlphaRect = [
      round2(alphaWorld.x - alphaWidth / 2 - zoomBox.x),
      round2(alphaWorld.y - core.GRAPH_BOX_H / 2 - zoomBox.y),
      round2(alphaWidth),
      core.GRAPH_BOX_H
    ];
    const worldAlphaRect = [
      round2(alphaWorld.x - alphaWidth / 2),
      round2(alphaWorld.y - core.GRAPH_BOX_H / 2),
      round2(alphaWidth),
      core.GRAPH_BOX_H
    ];
    const rectOpsZoomed = canvas.props.shapes.filter(
      op => op.kind === 'rect' && op.rect[3] === core.GRAPH_BOX_H
    );
    const translatedRect = rectOpsZoomed.find(
      op =>
        approx(op.rect[0], expectedAlphaRect[0], 0.01) &&
        approx(op.rect[1], expectedAlphaRect[1], 0.01) &&
        approx(op.rect[2], expectedAlphaRect[2], 0.01)
    );
    const worldStillThere = rectOpsZoomed.some(
      op =>
        approx(op.rect[0], worldAlphaRect[0], 0.01) &&
        approx(op.rect[1], worldAlphaRect[1], 0.01) &&
        approx(op.rect[2], worldAlphaRect[2], 0.01)
    );
    const badgeViewX = alphaWorld.x + alphaWidth / 2 - core.GRAPH_BADGE_W - 2 - zoomBox.x;
    const badgeViewY = alphaWorld.y - 5 - zoomBox.y;
    const badgeRect = canvas.props.shapes.find(
      op =>
        op.kind === 'rect' &&
        op.rect[2] === 10 &&
        approx(op.rect[0], round2(badgeViewX), 0.01) &&
        approx(op.rect[1], round2(badgeViewY), 0.01)
    );
    const alphaEdge = canvas.props.shapes.find(
      op =>
        op.kind === 'line' &&
        approx(op.from[0], round2(alphaWorld.x - zoomBox.x), 0.01) &&
        approx(op.from[1], round2(alphaWorld.y - zoomBox.y), 0.01)
    );
    expect(
      'shapes are translated into view space (world − box.x/box.y): node rect, badge rect and edge all shift',
      Boolean(translatedRect) &&
        !worldStillThere &&
        Boolean(badgeRect) &&
        Boolean(alphaEdge) &&
        zoomBox.x !== 0,
      json({ expectedAlphaRect, zoomBox })
    );
    // zoom clamps at 2.5 and 0.6
    for (let index = 0; index < 40; index += 1) {
      canvas.props.onScroll({ kind: 'scroll', dy: -100, nx: 0.5, ny: 0.5 });
    }
    const topCanvas = canvasOf(renderGraph(env, session));
    const top = { zoom: env.graph.zoom, box: boxOf(env), viewBox: topCanvas.props.viewBox };
    for (let index = 0; index < 80; index += 1) {
      canvas.props.onScroll({ kind: 'scroll', dy: 100, nx: 0.5, ny: 0.5 });
    }
    const bottomCanvas = canvasOf(renderGraph(env, session));
    const bottom = { zoom: env.graph.zoom, box: boxOf(env), viewBox: bottomCanvas.props.viewBox };
    expect(
      'zoom range clamps at 2.5× (256×144) and 0.6× (1066.67×600, x −213.33) with a 2-tuple viewBox',
      top.zoom === 2.5 &&
        approx(top.box.width, 256) &&
        approx(top.box.height, 144) &&
        json(top.viewBox) === json([256, 144]) &&
        bottom.zoom === 0.6 &&
        approx(bottom.box.width, 1066.67) &&
        approx(bottom.box.height, 600) &&
        approx(bottom.box.x, -213.33) &&
        json(bottom.viewBox) === json([1066.67, 600]),
      json({ top, bottom })
    );

    // reset via double-click on blank canvas, then drag pan.
    const resetEnv = makeGraphEnv();
    resetEnv.state.pickSession('ses_alpha');
    let resetCanvas = canvasOf(renderGraph(resetEnv, session));
    resetCanvas.props.onScroll({ kind: 'scroll', dy: -200, nx: 0.5, ny: 0.5 });
    resetCanvas = canvasOf(renderGraph(resetEnv, session));
    const blankDown = { kind: 'pointer', button: 'left', nx: 0.02, ny: 0.98 };
    resetCanvas.props.onPointerDown({ ...blankDown, kind: 'pointer-down' });
    resetCanvas.props.onPointerUp({ ...blankDown, kind: 'pointer-up' });
    resetCanvas.props.onPointerDown({ ...blankDown, kind: 'pointer-down' });
    resetCanvas.props.onPointerUp({ ...blankDown, kind: 'pointer-up' });
    const resetCanvasAfter = canvasOf(renderGraph(resetEnv, session));
    const afterReset = resetCanvasAfter.props.viewBox;
    expect(
      'double-clicking blank canvas resets to 1× and pan 0 (viewBox [640,360], box origin 0,0)',
      resetEnv.graph.zoom === 1 &&
        resetEnv.graph.pan.x === 0 &&
        resetEnv.graph.pan.y === 0 &&
        json(afterReset) === json([640, 360]) &&
        resetEnv.graph.pan.x === 0 &&
        boxOf(resetEnv).x === 0 &&
        boxOf(resetEnv).y === 0,
      json({ zoom: resetEnv.graph.zoom, viewBox: afterReset, box: boxOf(resetEnv) })
    );

    // drag blank canvas: drag right pans view left; clamped to −64.
    resetCanvas.props.onPointerDown({ kind: 'pointer-down', button: 'left', nx: 0.02, ny: 0.98 });
    resetCanvas.props.onPointerMove({ kind: 'pointer-move', nx: 0.95, ny: 0.98, buttons: 1 });
    resetCanvas.props.onPointerUp({ kind: 'pointer-up', nx: 0.95, ny: 0.98 });
    const pannedCanvas = canvasOf(renderGraph(resetEnv, session));
    const panned = pannedCanvas.props.viewBox;
    const panBox = boxOf(resetEnv);
    const panLayout = layoutFor(resetEnv, session).layout;
    const panAlpha = panLayout.points.get('ses_alpha');
    const panAlphaW = panLayout.widths.get('ses_alpha');
    const pannedAlphaRect = pannedCanvas.props.shapes.find(
      op =>
        op.kind === 'rect' &&
        op.rect[3] === core.GRAPH_BOX_H &&
        approx(op.rect[0], round2(panAlpha.x - panAlphaW / 2 - panBox.x), 0.01) &&
        approx(op.rect[1], round2(panAlpha.y - core.GRAPH_BOX_H / 2 - panBox.y), 0.01)
    );
    const worldAlphaInPan = pannedCanvas.props.shapes.some(
      op =>
        op.kind === 'rect' &&
        op.rect[3] === core.GRAPH_BOX_H &&
        approx(op.rect[0], round2(panAlpha.x - panAlphaW / 2), 0.01)
    );
    expect(
      'dragging the blank canvas pans (over-drag clamped at −64, 10% margin) and shapes shift with box.x (viewBox unchanged)',
      panBox.x === -64 &&
        approx(resetEnv.graph.pan.x, -64) &&
        json(panned) === json([640, 360]) &&
        Boolean(pannedAlphaRect) &&
        !worldAlphaInPan,
      json({ viewBox: panned, box: panBox, pan: resetEnv.graph.pan })
    );
    const reversedCanvas = canvasOf(renderGraph(resetEnv, session));
    reversedCanvas.props.onPointerDown({ kind: 'pointer-down', button: 'left', nx: 0.98, ny: 0.98 });
    reversedCanvas.props.onPointerMove({ kind: 'pointer-move', nx: 0.4, ny: 0.98, buttons: 1 });
    reversedCanvas.props.onPointerUp({ kind: 'pointer-up', nx: 0.4, ny: 0.98 });
    const pannedBack = boxOf(resetEnv);
    expect(
      'dragging the other way is clamped at +64 (the view never leaves the canvas)',
      approx(pannedBack.x, 64) && approx(resetEnv.graph.pan.x, 64),
      json({ box: pannedBack, pan: resetEnv.graph.pan })
    );

    // pointerdown on a node is a click, never a pan.
    const nodeEnv = makeGraphEnv();
    nodeEnv.state.pickSession('ses_alpha');
    const nodeCanvas = canvasOf(renderGraph(nodeEnv, session));
    const beforePan = { ...nodeEnv.graph.pan };
    const alphaPoint = layoutFor(nodeEnv, session).layout.points.get('ses_alpha');
    const onNode = eventAt(nodeEnv, alphaPoint.x, alphaPoint.y, { button: 'left' });
    nodeCanvas.props.onPointerDown({ ...onNode, kind: 'pointer-down' });
    nodeCanvas.props.onPointerMove({ ...onNode, kind: 'pointer-move', nx: 0.95, ny: 0.1, buttons: 1 });
    nodeCanvas.props.onPointerUp({ ...onNode, kind: 'pointer-up', nx: 0.95, ny: 0.1 });
    expect(
      'pointerdown on a node is a click, not a pan (view stays put)',
      nodeEnv.graph.pan.x === beforePan.x && nodeEnv.graph.pan.y === beforePan.y,
      json(nodeEnv.graph.pan)
    );

    // after zooming, clicking a node still selects it (viewBox-mapped hit test).
    const hitEnv = makeGraphEnv();
    hitEnv.state.pickSession('ses_alpha');
    let hitCanvas = canvasOf(renderGraph(hitEnv, session));
    hitCanvas.props.onScroll({ kind: 'scroll', dy: -200, nx: 0.5, ny: 0.5 });
    hitCanvas = canvasOf(renderGraph(hitEnv, session));
    const child = layoutFor(hitEnv, session).layout.points.get('ses_child');
    const childEvent = eventAt(hitEnv, child.x, child.y, { button: 'left' });
    hitCanvas.props.onPointerDown({ ...childEvent, kind: 'pointer-down' });
    hitCanvas.props.onPointerUp({ ...childEvent, kind: 'pointer-up' });
    expect(
      'after zooming, the normalised pointer hit test still selects the right node',
      hitEnv.graph.zoom > 1 && hitEnv.state.selected === 'ses_child',
      json({ zoom: hitEnv.graph.zoom, selected: hitEnv.state.selected })
    );
  }

  // --- collapse badge: one-hop fold, +N, state survives a poll.
  {
    const env = makeGraphEnv();
    const session = { sid: 'ses_alpha', workspace: '/data/project/alpha' };
    env.state.pickSession('ses_alpha');
    const { layout } = layoutFor(env, session);
    const alphaPoint = layout.points.get('ses_alpha');
    const alphaWidth = layout.widths.get('ses_alpha');
    const badgeX = alphaPoint.x + alphaWidth / 2 - core.GRAPH_BADGE_W - 2 + 5;
    const badgeY = alphaPoint.y;
    clickGraphPoint(env, session, badgeX, badgeY);
    const collapsedNode = renderGraph(env, session);
    const collapsedCanvas = canvasOf(collapsedNode);
    const collapsedLabels = collapsedCanvas.children
      .filter(child => String(child.props?.key ?? '').startsWith('graph-label:'))
      .map(child => child.props.key);
    expect(
      'clicking the ▸/▾ badge folds one hop (only-reachable neighbours vanish; nodes kept by an expanded neighbour stay)',
      env.graph.collapsed.has('ses_alpha') &&
        collapsedLabels.includes('graph-label:ses_alpha') &&
        !collapsedLabels.includes('graph-label:ses_child') &&
        collapsedLabels.includes('graph-label:ses_beta') &&
        collapsedLabels.includes('graph-label:ses_gamma') &&
        collapsedCanvas.props.shapes.some(
          op => op.kind === 'polyline' && op.points.length === 3
        ),
      json(collapsedLabels)
    );
    // badge renders a chevron polyline; the folded one points right.
    const chevron = collapsedCanvas.props.shapes.find(op => op.kind === 'polyline');
    expect(
      'collapsed chevron is the right-pointing triangle polyline',
      chevron && chevron.points.length === 3 && chevron.points[1][0] > chevron.points[0][0],
      json(chevron?.points)
    );
    // poll replaces the snapshot: collapse survives; second badge click restores.
    env.store.set({ data: clone(graphSnapshot()), at: NOW + 2000 });
    const afterPoll = canvasOf(renderGraph(env, session));
    const afterPollLabels = afterPoll.children
      .filter(child => String(child.props?.key ?? '').startsWith('graph-label:'))
      .map(child => child.props.key);
    expect(
      'a 2 s poll does not unfold the collapsed node',
      env.graph.collapsed.has('ses_alpha') &&
        afterPollLabels.includes('graph-label:ses_alpha') &&
        !afterPollLabels.includes('graph-label:ses_child'),
      json(afterPollLabels)
    );
    clickGraphPoint(env, session, badgeX, badgeY);
    const restored = canvasOf(renderGraph(env, session));
    const restoredLabels = restored.children
      .filter(child => String(child.props?.key ?? '').startsWith('graph-label:'))
      .map(child => child.props.key);
    expect(
      'clicking the badge again restores the folded neighbours',
      !env.graph.collapsed.has('ses_alpha') &&
        restoredLabels.includes('graph-label:ses_child') &&
        restoredLabels.includes('graph-label:ses_beta') &&
        restoredLabels.includes('graph-label:ses_gamma'),
      json(restoredLabels)
    );
  }

  // --- hover highlights node + adjacent edges.
  {
    const env = makeGraphEnv();
    const session = { sid: 'ses_alpha', workspace: '/data/project/alpha' };
    env.state.pickSession('ses_alpha');
    let canvas = canvasOf(renderGraph(env, session));
    const { layout } = layoutFor(env, session);
    const alphaPoint = layout.points.get('ses_alpha');
    canvas.props.onPointerMove({
      ...eventAt(env, alphaPoint.x, alphaPoint.y),
      kind: 'pointer-move'
    });
    canvas = canvasOf(renderGraph(env, session));
    const activeEdge = op => op.kind === 'line' && op.width === 2 && op.color === 'accent';
    const activeCount = canvas.props.shapes.filter(activeEdge).length;
    const betaGamma = canvas.props.shapes.find(
      op =>
        op.kind === 'line' &&
        approx(op.from[0], layout.points.get('ses_beta').x) &&
        approx(op.from[1], layout.points.get('ses_beta').y) &&
        approx(op.to[0], layout.points.get('ses_gamma').x) &&
        approx(op.to[1], layout.points.get('ses_gamma').y)
    );
    expect(
      'hovering a node highlights its adjacent edges (accent + width 2), not unrelated edges',
      env.graph.hovered === 'ses_alpha' &&
        activeCount === 4 &&
        betaGamma &&
        betaGamma.width === 1.2,
      json({ hovered: env.graph.hovered, activeCount })
    );
    // hover state survives a poll (local memory)
    env.store.set({ data: clone(graphSnapshot()), at: NOW + 2000 });
    expect(
      'hover state is window-local and survives a snapshot poll',
      env.graph.hovered === 'ses_alpha'
    );
    // pointer outside clears hover via canvas onHover(false)
    canvas.props.onHover({ kind: 'hover', entered: false });
    expect('canvas onHover(entered:false) clears the hover highlight', env.graph.hovered === null);
    // label hover highlights too
    const label = canvas.children.find(child => child.props?.key === 'graph-label:ses_child');
    label.props.onHover({ kind: 'hover', entered: true });
    expect('hovering a label overlay highlights its node', env.graph.hovered === 'ses_child');
    label.props.onHover({ kind: 'hover', entered: false });
    expect('leaving the label clears the hover highlight', env.graph.hovered === null);
  }

  // --- zoom/pan survive a poll.
  {
    const env = makeGraphEnv();
    const session = { sid: 'ses_alpha', workspace: '/data/project/alpha' };
    env.state.pickSession('ses_alpha');
    const canvas = canvasOf(renderGraph(env, session));
    canvas.props.onScroll({ kind: 'scroll', dy: -200, nx: 0.5, ny: 0.5 });
    const zoomedBox = canvasOf(renderGraph(env, session)).props.viewBox;
    env.store.set({ data: clone(graphSnapshot()), at: NOW + 2000 });
    const afterPoll = canvasOf(renderGraph(env, session)).props.viewBox;
    expect(
      'a 2 s poll keeps the zoom/pan (view state never becomes snapshot data)',
      env.graph.zoom > 1 && json(afterPoll) === json(zoomedBox),
      json({ zoomedBox, afterPoll })
    );
  }

  // --- empty graph + truncated +N.
  {
    const emptyEnv = makeGraphEnv({
      snapshot: { ...emptySnapshot({ at: NOW }), actions: true }
    });
    const emptyNode = renderGraph(emptyEnv, undefined);
    expect(
      'empty graph shows `graph.empty` and no canvas',
      findByKey(emptyNode, 'graph-empty') &&
        String(findByKey(emptyNode, 'graph-empty').content) === 'No relations to draw.' &&
        !canvasOf(emptyNode)
    );

    const truncEnv = makeGraphEnv({ snapshot: truncatedSnapshot() });
    const truncSession = { sid: 'ses_alpha', workspace: '/data/project/alpha' };
    truncEnv.state.pickSession('ses_alpha');
    const truncNode = renderGraph(truncEnv, truncSession);
    const { graph, layout } = layoutFor(truncEnv, truncSession);
    const more = findByKey(truncNode, 'graph-more');
    expect(
      'session graph caps at GRAPH_NODE_LIMIT=8 and prints +N for the dropped nodes',
      graph.nodes.length === 8 &&
        graph.truncated === 3 &&
        more &&
        more.props.text === '+3' &&
        String(more.props.help).includes('3 more node(s) not shown') &&
        layout.points.size === 8,
      json({ nodes: graph.nodes.length, truncated: graph.truncated, more: more?.props })
    );
  }

  // --- locale switch changes graph version/memo and zh copy.
  {
    const env = makeGraphEnv();
    const session = { sid: 'ses_alpha', workspace: '/data/project/alpha' };
    env.state.pickSession('ses_alpha');
    const view = createFakeView();
    const first = renderGraph(env, session, view);
    const versionEn = env.graph.version(session);
    const legendEn = String(findByKey(first, 'graph-legend')?.content);
    const labelEn = canvasOf(first).props.label;
    i18n.setLocale('zh');
    const versionZh = env.graph.version(session);
    const second = renderGraph(env, session, view);
    const graphMemoZh = view.memoCalls.filter(memo => memo.key === 'graph').at(-1);
    const legendZh = String(findByKey(second, 'graph-legend')?.content);
    const labelZh = canvasOf(second).props.label;
    expect(
      'locale switch changes graph version, rebuilds the graph memo and renders zh legend/title',
      versionEn !== versionZh &&
        graphMemoZh.hit === false &&
        legendEn.includes('session') &&
        legendZh.includes('会话') &&
        legendZh.includes('滚轮缩放') &&
        labelEn === 'Relations' &&
        labelZh === '关系图',
      json({ changed: versionEn !== versionZh, hit: graphMemoZh?.hit, legendZh, labelZh })
    );
    i18n.setLocale('en');
  }

  // --- graph memo stability + version changes.
  {
    const env = makeGraphEnv();
    const session = { sid: 'ses_alpha', workspace: '/data/project/alpha' };
    env.state.pickSession('ses_alpha');
    const view = createFakeView();
    const first = renderGraph(env, session, view);
    const graphMemo1 = view.memoCalls.find(memo => memo.key === 'graph');
    const second = renderGraph(env, session, view);
    const graphMemo2 = view.memoCalls.filter(memo => memo.key === 'graph').at(-1);
    expect(
      'identical snapshot + view state hits the graph memo (same node identity, not rebuilt)',
      graphMemo1 && graphMemo1.hit === false && graphMemo2.hit === true && first === second,
      json({ first: graphMemo1?.hit, second: graphMemo2?.hit })
    );
    const versionBefore = env.graph.version(session);
    const canvas = canvasOf(first);
    canvas.props.onScroll({ kind: 'scroll', dy: -120, nx: 0.5, ny: 0.5 });
    const versionZoomed = env.graph.version(session);
    const third = renderGraph(env, session, view);
    const graphMemo3 = view.memoCalls.filter(memo => memo.key === 'graph').at(-1);
    expect(
      'zoom changes the graph version and rebuilds the memo',
      versionBefore !== versionZoomed && graphMemo3.hit === false && third !== first,
      json({ changed: versionBefore !== versionZoomed, hit: graphMemo3.hit })
    );
  }
}

/* ========================================================== 2. ACTIONS ==== */

console.log('\n2. action row (confirm chain / RPC / toast / refresh / fallback)');

const fakeUiA = createFakeUi();
const loaderA = createLoader({ modules: { '@opencode/ui': fakeUiA.ui } });
const actionsModule = loaderA.fromRoot('gui/lib/actions.js');
const i18nA = createFakeI18n('en');
const actionCore = loaderA.fromRoot('gui/lib/core.js');

function createDialogDouble() {
  const d = {
    calls: [],
    confirm: true,
    reason: '看板理由：先处理这一单',
    promptThrows: false,
    confirmThrows: false
  };
  d.service = {
    PromptAsync: async opts => {
      d.calls.push({ kind: 'prompt', opts });
      if (d.promptThrows) throw new Error('prompt failed');
      return typeof d.reason === 'function' ? d.reason(opts) : d.reason;
    },
    ConfirmAsync: async opts => {
      d.calls.push({ kind: 'confirm', opts });
      if (d.confirmThrows) throw new Error('confirm failed');
      return typeof d.confirm === 'function' ? d.confirm(opts) : d.confirm;
    }
  };
  return d;
}

function actionEnv(options = {}) {
  const snapshot = options.snapshot === undefined ? graphSnapshot() : options.snapshot;
  const toasts = [];
  const rpcCalls = [];
  let loads = 0;
  const routed = options.routed === undefined
    ? fakeSession('ses_alpha', { serverId: 'srv', directory: '/data/project/alpha' })
    : options.routed;
  const rpcImpl = options.rpc || (async (rpcId, method, input) =>
    okResponse({ ok: true, action: method, target: input.target, detail: `${method} ok → ${input.target}` }));
  const services = {
    I18n: i18nA.service,
    Toast: { Show: spec => toasts.push(spec) }
  };
  if (options.dialog === undefined) services.Dialog = createDialogDouble().service;
  else if (options.dialog) services.Dialog = options.dialog.service || options.dialog;
  const session = routed || fakeSession('ses_alpha', { serverId: 'srv', directory: '/data/project/alpha' });
  const ctxWrap = createFakeCtx({
    session: routed,
    list: routed ? [routed] : [],
    services,
    rpc: async (rpcId, method, input) => {
      rpcCalls.push({ rpcId, method, input });
      return await rpcImpl(rpcId, method, input);
    }
  });
  const store = {
    state: {
      at: NOW,
      loading: false,
      data: snapshot,
      error: undefined,
      sourceKey: 'srv\nses_alpha',
      source: { server: 'srv', session: 'ses_alpha' }
    },
    changed: createFakeSignal().signal,
    load: () => {
      loads += 1;
      return Promise.resolve();
    }
  };
  const actions = actionsModule.createActionState(ctxWrap.ctx, { store, t: i18nA.t });
  return {
    ctxWrap,
    store,
    actions,
    toasts,
    rpcCalls,
    loads: () => loads,
    dialog: options.dialog,
    render(session = { sid: 'ses_beta' }, view = createFakeView()) {
      return actions.render({ view, props: {}, session, deps: {} });
    }
  };
}

function actionButton(root, id) {
  return findByKey(root, `action:${id}`);
}
function actionButtons(root) {
  const out = [];
  walk(root, node => {
    if (node.props?.key && String(node.props.key).startsWith('action:') && node.type === 'button') out.push(node.props.key.slice(7));
  });
  return out;
}

// --- four buttons; every click asks first, then runs the RPC.
{
  const dialog = createDialogDouble();
  const env = actionEnv({ dialog });
  const root = env.render();
  expect(
    'renders the four action buttons in fixed order plus the protect button (escalate/freeze/unfreeze/archive/protect) with labels',
    json(actionButtons(root)) === json(['escalate', 'freeze', 'unfreeze', 'archive', 'protect']) &&
      actionButton(root, 'escalate').props.text === 'Escalate' &&
      actionButton(root, 'archive').props.text === 'Archive' &&
      actionButton(root, 'archive').props.variant === 'danger' &&
      actionButton(root, 'escalate').props.variant === 'neutral' &&
      actionButton(root, 'protect').props.text === 'Protect' &&
      actionButton(root, 'protect').props.disabled === false &&
      findByKey(root, 'actions-row')?.props.help === 'Actions (each asks first)',
    json(actionButtons(root))
  );

  // escalate: prompt (reason) → confirm → RPC → toast → refresh.
  press(actionButton(root, 'escalate'));
  await flush();
  expect(
    'escalate asks for the reason (PromptAsync spec fields), then confirms before writing',
    env.dialog.calls.map(call => call.kind).join(',') === 'prompt,confirm' &&
      env.dialog.calls[0].opts.title === 'Why now?' &&
      env.dialog.calls[0].opts.body === 'One line (≤200 chars). Cancel sends nothing.' &&
      env.dialog.calls[0].opts.initial === 'Escalated from the board' &&
      env.dialog.calls[0].opts.placeholder === 'e.g. store.ts is blocked, wait for the schema line' &&
      env.dialog.calls[0].opts.confirmLabel === 'Escalate' &&
      env.dialog.calls[1].opts.title === 'Escalate ses_beta?' &&
      env.dialog.calls[1].opts.body === '看板理由：先处理这一单' &&
      env.dialog.calls[1].opts.confirmLabel === 'Escalate',
    json(env.dialog.calls.map(call => ({ kind: call.kind, title: call.opts.title })))
  );
  expect(
    'escalate calls RpcAsync collab.state.escalate with target/session/reason',
    env.rpcCalls.length === 1 &&
      env.rpcCalls[0].rpcId === 'collab.state' &&
      env.rpcCalls[0].method === 'escalate' &&
      json(env.rpcCalls[0].input) === json({ target: 'ses_beta', session: 'ses_alpha', reason: '看板理由：先处理这一单' }),
    json(env.rpcCalls[0])
  );
  expect(
    'a successful escalate shows a success toast with the server detail and refreshes the store once',
    env.toasts.length === 1 &&
      env.toasts[0].title === 'Escalate done' &&
      env.toasts[0].description === 'escalate ok → ses_beta' &&
      env.toasts[0].variant === 'success' &&
      env.loads() === 1,
    json({ toast: env.toasts[0], loads: env.loads() })
  );

  // freeze: confirm only, default reason, scope session.
  env.dialog.calls.length = 0;
  press(actionButton(env.render(), 'freeze'));
  await flush();
  const lastFreeze = env.rpcCalls.at(-1);
  expect(
    'freeze confirms (no prompt), sets scope=session and the default freeze reason',
    env.dialog.calls.length === 1 &&
      env.dialog.calls[0].kind === 'confirm' &&
      env.dialog.calls[0].opts.title === 'Freeze ses_beta?' &&
      env.dialog.calls[0].opts.body === 'Default 30 minutes; it expires by itself. New hand-offs / escalations are refused until then.' &&
      env.dialog.calls[0].opts.confirmLabel === 'Freeze' &&
      env.dialog.calls[0].opts.destructive === false &&
      lastFreeze.method === 'freeze' &&
      json(lastFreeze.input) ===
        json({
          target: 'ses_beta',
          session: 'ses_alpha',
          scope: 'session',
          reason: 'Frozen from the board (30 min)'
        }),
    json(lastFreeze)
  );

  // unfreeze + archive.
  env.dialog.calls.length = 0;
  press(actionButton(env.render(), 'unfreeze'));
  await flush();
  press(actionButton(env.render(), 'archive'));
  await flush();
  const unfreezeCall = env.rpcCalls.at(-2);
  const archiveCall = env.rpcCalls.at(-1);
  const archiveConfirm = env.dialog.calls.find(call => call.opts.title === 'Archive ses_beta?');
  expect(
    'unfreeze and archive call their RPC methods; archive confirms destructively',
    unfreezeCall.method === 'unfreeze' &&
      json(unfreezeCall.input) === json({ target: 'ses_beta', session: 'ses_alpha', scope: 'session' }) &&
      archiveCall.method === 'archive' &&
      json(archiveCall.input) === json({ target: 'ses_beta', session: 'ses_alpha' }) &&
      archiveConfirm &&
      archiveConfirm.opts.destructive === true &&
      archiveConfirm.opts.confirmLabel === 'Archive' &&
      archiveConfirm.opts.body ===
        'Archive is not delete: the session and its messages stay, and restore brings it back.',
    json({ unfreeze: unfreezeCall, archive: archiveCall, confirm: archiveConfirm?.opts })
  );
  expect(
    'every successful action refreshes the snapshot store (no new timer)',
    env.loads() === 4,
    `${env.loads()} loads`
  );
}

// --- cancelling the dialogs writes nothing.
{
  const dialog = createDialogDouble();
  dialog.confirm = false;
  const env = actionEnv({ dialog });
  press(actionButton(env.render(), 'archive'));
  await flush();
  expect(
    'cancelling ConfirmAsync writes nothing and does not refresh',
    env.rpcCalls.length === 0 && env.loads() === 0 && env.toasts.length === 0,
    json({ rpc: env.rpcCalls, toasts: env.toasts })
  );
  dialog.calls.length = 0;
  dialog.confirm = true;
  dialog.reason = null;
  press(actionButton(env.render(), 'escalate'));
  await flush();
  expect(
    'cancelling the reason prompt aborts before confirm and writes nothing',
    env.dialog.calls.length === 1 &&
      env.dialog.calls[0].kind === 'prompt' &&
      env.rpcCalls.length === 0 &&
      env.loads() === 0,
    json(env.dialog.calls.map(call => call.kind))
  );
}

// --- refusal / thrown RPC / thrown dialog: toast only, panel stays usable.
{
  const dialog = createDialogDouble();
  const env = actionEnv({
    dialog,
    rpc: async (rpcId, method, input) => {
      if (method === 'escalate') {
        return okResponse({
          ok: false,
          action: 'escalate',
          target: input.target,
          detail: '拒绝加急：目标在 protect 名单内'
        });
      }
      if (method === 'freeze') throw new Error('server unreachable (rpc rejected)');
      return okResponse({ ok: true, action: method, target: input.target, detail: `${method} ok → ${input.target}` });
    }
  });
  press(actionButton(env.render(), 'escalate'));
  await flush();
  expect(
    'an ok:false receipt shows an error toast with the server reason and does NOT refresh',
    env.toasts.at(-1)?.title === 'Escalate failed' &&
      env.toasts.at(-1)?.description === '拒绝加急：目标在 protect 名单内' &&
      env.toasts.at(-1)?.variant === 'error' &&
      env.loads() === 0,
    json(env.toasts.at(-1))
  );
  press(actionButton(env.render(), 'freeze'));
  await flush();
  expect(
    'a thrown RPC shows an error toast with the message and does not refresh',
    env.toasts.at(-1)?.title === 'Freeze failed' &&
      /server unreachable/.test(String(env.toasts.at(-1)?.description ?? '')) &&
      env.toasts.at(-1)?.variant === 'error' &&
      env.loads() === 0,
    json(env.toasts.at(-1))
  );
  press(actionButton(env.render(), 'archive'));
  await flush();
  expect(
    'the panel stays usable after failures (next action succeeds)',
    env.toasts.at(-1)?.variant === 'success' && env.loads() === 1,
    json(env.toasts.at(-1))
  );
  dialog.promptThrows = true;
  env.toasts.length = 0;
  press(actionButton(env.render(), 'escalate'));
  await flush();
  expect(
    'a thrown dialog prompt shows an error toast and clears the arm',
    env.toasts.length === 1 &&
      env.toasts[0].title === 'Escalate' &&
      env.toasts[0].description === 'prompt failed' &&
      env.toasts[0].variant === 'error' &&
      env.actions.armed === null,
    json(env.toasts[0])
  );
  dialog.promptThrows = false;
  dialog.confirmThrows = true;
  env.toasts.length = 0;
  press(actionButton(env.render(), 'freeze'));
  await flush();
  expect(
    'a thrown dialog confirm shows an error toast with the label as title',
    env.toasts.length === 1 &&
      env.toasts[0].title === 'Freeze' &&
      env.toasts[0].description === 'confirm failed' &&
      env.toasts[0].variant === 'error',
    json(env.toasts[0])
  );
}

// --- busy guard: single flight, buttons disabled + working text.
{
  const dialog = createDialogDouble();
  const gate = deferred();
  const env = actionEnv({
    dialog,
    rpc: async (rpcId, method, input) => {
      await gate.promise;
      return okResponse({ ok: true, action: method, target: input.target, detail: 'done' });
    }
  });
  press(actionButton(env.render(), 'archive'));
  await flush();
  expect(
    'while the write is in flight: busy set, buttons disabled, `working…` shown',
    env.actions.busy === 'archive' &&
      (() => {
        const root = env.render();
        return (
          actionButton(root, 'archive').props.disabled === true &&
          actionButton(root, 'escalate').props.disabled === true &&
          findByKey(root, 'action-running')?.content === 'working…'
        );
      })(),
    json({ busy: env.actions.busy })
  );
  // a second press while busy does nothing (even a different action)
  press(actionButton(env.render(), 'freeze'));
  await flush();
  expect('a click while busy sends no second RPC (single flight)', env.rpcCalls.length === 1, `${env.rpcCalls.length} calls`);
  gate.resolve();
  await flush();
  expect(
    'when the write finishes the row clears busy and re-enables its buttons',
    env.actions.busy === null &&
      (() => {
        const root = env.render();
        return actionButton(root, 'archive').props.disabled === false && !findByKey(root, 'action-running');
      })(),
    json({ busy: env.actions.busy })
  );
}

// --- actions:false hides the row; no RPC is attempted.
{
  const snapshot = graphSnapshot();
  snapshot.actions = false;
  const env = actionEnv({ snapshot });
  const root = env.render();
  expect(
    'snapshot actions:false renders no action row (and sends no RPC)',
    root === null && env.rpcCalls.length === 0,
    json(root)
  );
}

// --- no dialog service → two-click arm fallback (per action+session).
{
  const env = actionEnv({ dialog: null });
  const firstPress = actionButton(env.render({ sid: 'ses_beta' }), 'escalate');
  press(firstPress);
  await flush();
  expect(
    'without a dialog service the first click only arms (0 writes) and shows the arm hint toast',
    env.rpcCalls.length === 0 &&
      env.actions.armed &&
      env.actions.armed.id === 'escalate' &&
      env.actions.armed.sid === 'ses_beta' &&
      env.toasts.length === 1 &&
      env.toasts[0].title === 'Escalate' &&
      env.toasts[0].variant === 'default' &&
      /click the same button again/.test(env.toasts[0].description),
    json({ armed: env.actions.armed, toast: env.toasts[0] })
  );
  const armedRoot = env.render({ sid: 'ses_beta' });
  expect(
    'the armed button label reads `Click again: Escalate`',
    actionButton(armedRoot, 'escalate').props.text === 'Click again: Escalate' &&
      actionButton(armedRoot, 'freeze').props.text === 'Freeze',
    actionButton(armedRoot, 'escalate').props.text
  );
  press(actionButton(armedRoot, 'escalate'));
  await flush();
  expect(
    'the second click runs escalate with the default one-line reason and clears the arm',
    env.rpcCalls.length === 1 &&
      env.rpcCalls[0].method === 'escalate' &&
      json(env.rpcCalls[0].input) ===
        json({ target: 'ses_beta', session: 'ses_alpha', reason: 'Escalated from the board' }) &&
      env.actions.armed === null,
    json(env.rpcCalls[0])
  );

  // switching selection clears the arm; switching back must not resurrect it.
  env.rpcCalls.length = 0;
  press(actionButton(env.render({ sid: 'ses_beta' }), 'freeze'));
  await flush();
  const armedOnBeta = env.actions.armed && env.actions.armed.id === 'freeze' && env.actions.armed.sid === 'ses_beta';
  env.render({ sid: 'ses_alpha' });
  const cleared = env.actions.armed === null;
  const backRoot = env.render({ sid: 'ses_beta' });
  expect(
    'switching selection clears the arm and returning does not resurrect it',
    armedOnBeta &&
      cleared &&
      actionButton(backRoot, 'freeze').props.text === 'Freeze' &&
      env.rpcCalls.length === 0,
    json({ armedOnBeta, cleared, label: actionButton(backRoot, 'freeze').props.text })
  );
  press(actionButton(backRoot, 'freeze'));
  await flush();
  expect(
    'after the selection round-trip one click only re-arms on the new session',
    env.rpcCalls.length === 0 && env.actions.armed && env.actions.armed.sid === 'ses_beta'
  );
  press(actionButton(env.render({ sid: 'ses_beta' }), 'freeze'));
  await flush();
  expect(
    'the second click executes freeze against the captured session',
    env.rpcCalls.length === 1 &&
      env.rpcCalls[0].method === 'freeze' &&
      json(env.rpcCalls[0].input) ===
        json({
          target: 'ses_beta',
          session: 'ses_alpha',
          scope: 'session',
          reason: 'Frozen from the board (30 min)'
        }),
    json(env.rpcCalls[0])
  );
}

// --- routed session is optional in the action input base.
{
  const dialog = createDialogDouble();
  const env = actionEnv({ dialog, routed: null });
  press(actionButton(env.render({ sid: 'ses_beta' }), 'archive'));
  await flush();
  expect(
    'with no routed session the input omits `session` (target still captured)',
    env.rpcCalls.length === 1 && json(env.rpcCalls[0].input) === json({ target: 'ses_beta' }),
    json(env.rpcCalls[0])
  );
}

// --- locale switch: actions version changes, memo rebuilds, zh labels.
{
  const env = actionEnv({ dialog: null });
  const view = createFakeView();
  const session = { sid: 'ses_beta' };
  const first = env.render(session, view);
  const versionEn = env.actions.version(session);
  const labelEn = actionButton(first, 'escalate').props.text;
  i18nA.setLocale('zh');
  const versionZh = env.actions.version(session);
  const second = env.render(session, view);
  const memoZh = view.memoCalls.filter(memo => memo.key === 'actions:ses_beta').at(-1);
  expect(
    'locale switch changes actions version, rebuilds the row memo and renders zh button labels',
    versionEn !== versionZh &&
      memoZh.hit === false &&
      labelEn === 'Escalate' &&
      actionButton(second, 'escalate').props.text === '加急' &&
      actionButton(second, 'archive').props.text === '归档',
    json({ changed: versionEn !== versionZh, hit: memoZh?.hit, label: actionButton(second, 'escalate')?.props?.text })
  );
  i18nA.setLocale('en');
}

// --- action memo stability: unchanged state hits, arming/busy rebuild.
{
  const env = actionEnv({ dialog: null });
  const view = createFakeView();
  const session = { sid: 'ses_beta' };
  const first = env.render(session, view);
  const memo1 = view.memoCalls.find(memo => memo.key === 'actions:ses_beta');
  const second = env.render(session, view);
  const memo2 = view.memoCalls.filter(memo => memo.key === 'actions:ses_beta').at(-1);
  press(actionButton(second, 'escalate'));
  await flush();
  const third = env.render(session, view);
  const memo3 = view.memoCalls.filter(memo => memo.key === 'actions:ses_beta').at(-1);
  expect(
    'action row memo hits when unchanged and rebuilds when the arm state changes (label updates)',
    memo1.hit === false &&
      memo2.hit === true &&
      first === second &&
      memo3.hit === false &&
      third !== second &&
      actionButton(third, 'escalate').props.text === 'Click again: Escalate',
    json({ m1: memo1.hit, m2: memo2.hit, m3: memo3.hit, label: actionButton(third, 'escalate')?.props?.text })
  );
}

// --- selection captured before await: selection switch cannot retarget a write.
{
  const dialog = createDialogDouble();
  const gate = deferred();
  dialog.confirm = async () => {
    await gate.promise;
    return true;
  };
  const env = actionEnv({ dialog });
  press(actionButton(env.render({ sid: 'ses_beta' }), 'archive'));
  await flush();
  // dialog is pending; user switches to alpha
  env.render({ sid: 'ses_alpha' });
  gate.resolve();
  await flush();
  expect(
    'a write that was confirmed after switching selection targets the session captured at click time',
    env.rpcCalls.length === 1 && env.rpcCalls[0].input.target === 'ses_beta',
    json(env.rpcCalls[0])
  );
}

/* ------------------------------------------------------- 2a. protected guard */
{
  const dialog = createDialogDouble();
  const env = actionEnv({ dialog });
  const protectedSession = { sid: 'ses_beta', title: 'Protected beta', protected: true };
  const root = env.render(protectedSession);
  const archive = actionButton(root, 'archive');
  expect(
    'protected session: archive button is disabled with action.protected help; other actions stay enabled',
    archive?.props?.disabled === true &&
      archive?.props?.help === 'Protected session cannot be archived' &&
      actionButton(root, 'escalate')?.props?.disabled === false &&
      actionButton(root, 'freeze')?.props?.disabled === false &&
      actionButton(root, 'unfreeze')?.props?.disabled === false,
    json({ archive: archive?.props, escalate: actionButton(root, 'escalate')?.props })
  );
  press(archive);
  await flush();
  expect(
    'pressing a protected archive button sends no dialog/RPC and shows the refusal toast',
    env.rpcCalls.length === 0 &&
      env.dialog.calls.length === 0 &&
      env.loads() === 0 &&
      env.toasts.at(-1)?.title === 'Protected session cannot be archived' &&
      env.toasts.at(-1)?.variant === 'error',
    json({ calls: env.rpcCalls.length, dialogs: env.dialog.calls.length, toast: env.toasts.at(-1) })
  );
  // Direct run('archive', sid) is also refused defensively (snapshot lookup).
  const snap = graphSnapshot();
  snap.sessions.push({ sid: 'ses_prot_snap', title: 'Protected snap', agent: 'build', busy: false, workspace: '/data/project/alpha', protected: true });
  const directEnv = actionEnv({ dialog: createDialogDouble(), snapshot: snap });
  await directEnv.actions.run('archive', 'ses_prot_snap');
  await flush();
  expect(
    'run("archive", sid) defensively refuses a snapshot-protected target without RPC',
    directEnv.rpcCalls.length === 0 && directEnv.loads() === 0 && directEnv.toasts.at(-1)?.variant === 'error',
    json({ rpc: directEnv.rpcCalls, toast: directEnv.toasts.at(-1) })
  );
}

/* --------------------------------------------- 2a2. protect/unprotect row */
{
  const dialog = createDialogDouble();
  const env = actionEnv({ dialog });
  const startCalls = env.rpcCalls.length;
  const startLoads = env.loads();

  // Unprotected → Protect button; confirm → collab.state.protect → toast + refresh.
  const plainRoot = env.render({ sid: 'ses_beta', title: 'Beta' });
  const protectBtn = actionButton(plainRoot, 'protect');
  expect(
    'unprotected session: action row shows an enabled Protect button (key action:protect)',
    protectBtn?.props?.text === 'Protect' &&
      protectBtn?.props?.disabled === false &&
      protectBtn?.props?.key === 'action:protect' &&
      !actionButton(plainRoot, 'unprotect'),
    json(protectBtn?.props)
  );
  press(protectBtn);
  await flush();
  const protectConfirm = env.dialog.calls.at(-1);
  expect(
    'Protect confirms with title/desc/confirmLabel (non-destructive) and calls collab.state.protect',
    protectConfirm?.kind === 'confirm' &&
      protectConfirm.opts.title === 'Protect ses_beta?' &&
      /collab\.json protect/.test(protectConfirm.opts.body) &&
      protectConfirm.opts.confirmLabel === 'Protect' &&
      protectConfirm.opts.destructive === false &&
      env.rpcCalls.length === startCalls + 1 &&
      env.rpcCalls.at(-1).rpcId === 'collab.state' &&
      env.rpcCalls.at(-1).method === 'protect' &&
      json(env.rpcCalls.at(-1).input) === json({ target: 'ses_beta', session: 'ses_alpha' }),
    json({ confirm: protectConfirm?.opts, call: env.rpcCalls.at(-1) })
  );
  expect(
    'Protect success shows a success toast with detail and refreshes once',
    env.toasts.at(-1)?.title === 'Protect done' &&
      env.toasts.at(-1)?.description === 'protect ok → ses_beta' &&
      env.toasts.at(-1)?.variant === 'success' &&
      env.loads() === startLoads + 1,
    json({ toast: env.toasts.at(-1), loads: env.loads() })
  );

  // Protected directly → Unprotect button enabled (archive still disabled).
  const directRoot = env.render({ sid: 'ses_beta', title: 'Beta', protected: true, protectedDirect: true });
  const unprotectBtn = actionButton(directRoot, 'unprotect');
  expect(
    'directly protected session: shows enabled Unprotect + disabled Archive; no Protect button',
    unprotectBtn?.props?.text === 'Unprotect' &&
      unprotectBtn?.props?.disabled === false &&
      actionButton(directRoot, 'archive')?.props?.disabled === true &&
      !actionButton(directRoot, 'protect'),
    json({ unprotect: unprotectBtn?.props, archive: actionButton(directRoot, 'archive')?.props })
  );
  env.dialog.calls.length = 0;
  press(unprotectBtn);
  await flush();
  const unprotectConfirm = env.dialog.calls.at(-1);
  expect(
    'Unprotect confirms non-destructively and calls collab.state.unprotect',
    unprotectConfirm?.opts?.title === 'Unprotect ses_beta?' &&
      unprotectConfirm?.opts?.confirmLabel === 'Unprotect' &&
      unprotectConfirm?.opts?.destructive === false &&
      env.rpcCalls.at(-1).method === 'unprotect' &&
      json(env.rpcCalls.at(-1).input) === json({ target: 'ses_beta', session: 'ses_alpha' }) &&
      env.toasts.at(-1)?.title === 'Unprotect done' &&
      env.loads() === startLoads + 2,
    json({ confirm: unprotectConfirm?.opts, call: env.rpcCalls.at(-1), toast: env.toasts.at(-1) })
  );

  // Inherited / options-protected → Unprotect disabled with help, defensive press refuses.
  const inheritedRoot = env.render({ sid: 'ses_beta', title: 'Beta', protected: true });
  const inheritedBtn = actionButton(inheritedRoot, 'unprotect');
  const callsBefore = env.rpcCalls.length;
  const dialogsBefore = env.dialog.calls.length;
  const loadsBefore = env.loads();
  expect(
    'lineage/options-protected session: Unprotect is disabled with the inherited help',
    inheritedBtn?.props?.disabled === true &&
      inheritedBtn?.props?.help ===
        'Protected through a parent session or options — cannot unprotect from the sidebar',
    json(inheritedBtn?.props)
  );
  press(inheritedBtn);
  await flush();
  expect(
    'pressing disabled inherited Unprotect sends no dialog/RPC/refresh and shows the help as error toast',
    env.rpcCalls.length === callsBefore &&
      env.dialog.calls.length === dialogsBefore &&
      env.loads() === loadsBefore &&
      env.toasts.at(-1)?.title === 'Unprotect' &&
      env.toasts.at(-1)?.description ===
        'Protected through a parent session or options — cannot unprotect from the sidebar' &&
      env.toasts.at(-1)?.variant === 'error',
    json(env.toasts.at(-1))
  );

  // Defensive direct run('unprotect', sid) on a snapshot-inherited session.
  const inheritedSnap = graphSnapshot();
  inheritedSnap.sessions.push({
    sid: 'ses_inherit_snap',
    title: 'Inherited',
    agent: 'build',
    busy: false,
    workspace: '/data/project/alpha',
    protected: true
  });
  const directInheritedEnv = actionEnv({ dialog: createDialogDouble(), snapshot: inheritedSnap });
  await directInheritedEnv.actions.run('unprotect', 'ses_inherit_snap');
  await flush();
  expect(
    'run("unprotect", sid) defensively refuses a snapshot-inherited session without RPC',
    directInheritedEnv.rpcCalls.length === 0 &&
      directInheritedEnv.loads() === 0 &&
      directInheritedEnv.toasts.at(-1)?.variant === 'error',
    json({ rpc: directInheritedEnv.rpcCalls, toast: directInheritedEnv.toasts.at(-1) })
  );
}

// --- protect cancel / failure / no-dialog two-click / busy / actions:false
{
  const dialog = createDialogDouble();
  dialog.confirm = false;
  const env = actionEnv({ dialog });
  press(actionButton(env.render({ sid: 'ses_beta' }), 'protect'));
  await flush();
  expect(
    'cancelling Protect writes nothing, toasts nothing and does not refresh',
    env.rpcCalls.length === 0 && env.toasts.length === 0 && env.loads() === 0,
    json({ rpc: env.rpcCalls, toasts: env.toasts })
  );
}

{
  const dialog = createDialogDouble();
  const env = actionEnv({
    dialog,
    rpc: async (rpcId, method, input) =>
      okResponse({ ok: false, action: method, target: input.target, detail: '配置不可写' })
  });
  press(actionButton(env.render({ sid: 'ses_beta' }), 'protect'));
  await flush();
  expect(
    'a refused Protect shows an error toast with the server detail and does not refresh',
    env.toasts.at(-1)?.title === 'Protect failed' &&
      env.toasts.at(-1)?.description === '配置不可写' &&
      env.toasts.at(-1)?.variant === 'error' &&
      env.loads() === 0,
    json(env.toasts.at(-1))
  );
}

{
  const env = actionEnv({ dialog: null });
  press(actionButton(env.render({ sid: 'ses_beta' }), 'protect'));
  await flush();
  expect(
    'without a dialog the first Protect click only arms (action+sid key, 0 writes)',
    env.rpcCalls.length === 0 &&
      json(env.actions.armed) === json({ id: 'protect', sid: 'ses_beta', kind: 'session' }) &&
      env.toasts.at(-1)?.title === 'Protect' &&
      env.toasts.at(-1)?.variant === 'default',
    json({ armed: env.actions.armed, toast: env.toasts.at(-1) })
  );
  const armedRoot = env.render({ sid: 'ses_beta' });
  expect(
    'the armed Protect button label reads `Click again: Protect`',
    actionButton(armedRoot, 'protect')?.props?.text === 'Click again: Protect',
    actionButton(armedRoot, 'protect')?.props?.text
  );
  press(actionButton(armedRoot, 'protect'));
  await flush();
  expect(
    'the second Protect click executes collab.state.protect for the captured sid',
    env.rpcCalls.length === 1 &&
      env.rpcCalls[0].method === 'protect' &&
      json(env.rpcCalls[0].input) === json({ target: 'ses_beta', session: 'ses_alpha' }) &&
      env.actions.armed === null,
    json(env.rpcCalls[0])
  );
  // Unprotect arm is a separate key (protect arm cannot execute unprotect).
  env.rpcCalls.length = 0;
  const env2 = actionEnv({ dialog: null });
  press(actionButton(env2.render({ sid: 'ses_beta', protected: true, protectedDirect: true }), 'unprotect'));
  await flush();
  expect(
    'without a dialog the first Unprotect click only arms (id=unprotect, 0 writes)',
    env2.rpcCalls.length === 0 &&
      json(env2.actions.armed) === json({ id: 'unprotect', sid: 'ses_beta', kind: 'session' }),
    json(env2.actions.armed)
  );
  press(actionButton(env2.render({ sid: 'ses_beta', protected: true, protectedDirect: true }), 'unprotect'));
  await flush();
  expect(
    'the second Unprotect click executes collab.state.unprotect',
    env2.rpcCalls.length === 1 &&
      env2.rpcCalls[0].method === 'unprotect' &&
      json(env2.rpcCalls[0].input) === json({ target: 'ses_beta', session: 'ses_alpha' }),
    json(env2.rpcCalls[0])
  );
}

{
  const gate = deferred();
  const dialog = createDialogDouble();
  const env = actionEnv({
    dialog,
    rpc: async (rpcId, method, input) => {
      await gate.promise;
      return okResponse({ ok: true, action: method, target: input.target, detail: 'done' });
    }
  });
  press(actionButton(env.render({ sid: 'ses_beta' }), 'protect'));
  await flush();
  expect(
    'while Protect is in flight, busy is set and the buttons are disabled',
    env.actions.busy === 'protect' &&
      actionButton(env.render({ sid: 'ses_beta' }), 'protect')?.props?.disabled === true &&
      actionButton(env.render({ sid: 'ses_beta' }), 'archive')?.props?.disabled === true,
    json({ busy: env.actions.busy })
  );
  press(actionButton(env.render({ sid: 'ses_beta' }), 'protect'));
  await flush();
  expect('a second Protect click while busy sends no RPC', env.rpcCalls.length === 1, `${env.rpcCalls.length}`);
  gate.resolve();
  await flush();
  expect(
    'after Protect finishes busy clears and the button is enabled',
    env.actions.busy === null && actionButton(env.render({ sid: 'ses_beta' }), 'protect')?.props?.disabled === false,
    json({ busy: env.actions.busy })
  );
}

{
  const env = actionEnv({ dialog: createDialogDouble() });
  const vPlain = env.actions.version({ sid: 'ses_beta' });
  const vProtected = env.actions.version({ sid: 'ses_beta', protected: true });
  const vDirect = env.actions.version({ sid: 'ses_beta', protected: true, protectedDirect: true });
  expect(
    'action row version changes when protected/protectedDirect flags change',
    vPlain !== vProtected && vProtected !== vDirect && vPlain !== vDirect,
    json({ vPlain, vProtected, vDirect })
  );
}

/* ==================================== 2b. HANDOFF + BATCH ARCHIVE ACTIONS == */

console.log('\n2b. record-level handoff archive/restore + batch finished-child archive');

{
  const dialog = createDialogDouble();
  const env = actionEnv({ dialog });
  await env.actions.runHandoffArchive('b_open', false);
  await flush();
  const confirm = env.dialog.calls.at(-1);
  expect(
    'handoff archive confirms (destructive) and calls collab.state.archive {target:bid, handoff:true}',
    confirm?.kind === 'confirm' &&
      confirm.opts.title === 'Archive hand-off b_open?' &&
      confirm.opts.body.includes('archivedAt') &&
      confirm.opts.confirmLabel === 'Archive hand-off' &&
      confirm.opts.destructive === true &&
      env.rpcCalls.length === 1 &&
      env.rpcCalls[0].rpcId === 'collab.state' &&
      env.rpcCalls[0].method === 'archive' &&
      json(env.rpcCalls[0].input) === json({ target: 'b_open', handoff: true, session: 'ses_alpha' }),
    json({ confirm: confirm?.opts, call: env.rpcCalls[0] })
  );
  expect(
    'handoff archive success shows toast + detail and refreshes the store once',
    env.toasts.at(-1)?.title === 'Archive hand-off done' &&
      env.toasts.at(-1)?.description === 'archive ok → b_open' &&
      env.toasts.at(-1)?.variant === 'success' &&
      env.loads() === 1,
    json(env.toasts.at(-1))
  );

  await env.actions.runHandoffArchive('b_open', true);
  await flush();
  const restoreConfirm = env.dialog.calls.at(-1);
  expect(
    'handoff restore confirms non-destructively and sends restore:true with handoff:true',
    restoreConfirm?.opts?.title === 'Restore hand-off b_open?' &&
      restoreConfirm?.opts?.destructive === false &&
      restoreConfirm?.opts?.confirmLabel === 'Restore hand-off' &&
      json(env.rpcCalls.at(-1).input) ===
        json({ target: 'b_open', handoff: true, restore: true, session: 'ses_alpha' }) &&
      env.toasts.at(-1)?.title === 'Restore hand-off done' &&
      env.loads() === 2,
    json({ confirm: restoreConfirm?.opts, call: env.rpcCalls.at(-1), loads: env.loads() })
  );
}

{
  const dialog = createDialogDouble();
  dialog.confirm = false;
  const env = actionEnv({ dialog });
  await env.actions.runHandoffArchive('b_open', false);
  await flush();
  expect(
    'cancelling handoff archive writes nothing, toasts nothing and does not refresh',
    env.rpcCalls.length === 0 && env.toasts.length === 0 && env.loads() === 0,
    json({ rpc: env.rpcCalls, toasts: env.toasts })
  );
}

{
  const dialog = createDialogDouble();
  const env = actionEnv({
    dialog,
    rpc: async (rpcId, method, input) =>
      okResponse({ ok: false, action: method, target: input.target, detail: '拒绝归档：受保护记录' })
  });
  await env.actions.runHandoffArchive('b_prot', false);
  await flush();
  expect(
    'a refused handoff archive shows an error toast with the server detail and does not refresh',
    env.toasts.at(-1)?.title === 'Archive hand-off failed' &&
      env.toasts.at(-1)?.description === '拒绝归档：受保护记录' &&
      env.toasts.at(-1)?.variant === 'error' &&
      env.loads() === 0,
    json(env.toasts.at(-1))
  );
}

{
  const env = actionEnv({ dialog: null });
  await env.actions.runHandoffArchive('b_a', false);
  await flush();
  expect(
    'without a dialog the first handoff archive click only arms (keyed by bid, 0 writes)',
    env.rpcCalls.length === 0 &&
      json(env.actions.armed) === json({ id: 'archiveHandoff', sid: 'b_a', kind: 'handoff' }) &&
      env.toasts.at(-1)?.title === 'Archive hand-off' &&
      env.toasts.at(-1)?.variant === 'default',
    json({ armed: env.actions.armed, toast: env.toasts.at(-1) })
  );
  await env.actions.runHandoffArchive('b_b', false);
  await flush();
  expect(
    'arming one bid does not execute another bid (target isolation; first click on b only arms b)',
    env.rpcCalls.length === 0 &&
      json(env.actions.armed) === json({ id: 'archiveHandoff', sid: 'b_b', kind: 'handoff' }),
    json({ armed: env.actions.armed, rpc: env.rpcCalls })
  );
  await env.actions.runHandoffArchive('b_b', true);
  await flush();
  expect(
    'archive arm does not count as a restore arm (action id is part of the key)',
    env.rpcCalls.length === 0 &&
      json(env.actions.armed) === json({ id: 'restoreHandoff', sid: 'b_b', kind: 'handoff' }),
    json(env.actions.armed)
  );
  // Re-arm archive and execute b_b on its second click.
  await env.actions.runHandoffArchive('b_b', false);
  await flush();
  await env.actions.runHandoffArchive('b_b', false);
  await flush();
  expect(
    'the second click on the same bid executes the record-level archive with handoff:true',
    env.rpcCalls.length === 1 &&
      env.rpcCalls[0].method === 'archive' &&
      json(env.rpcCalls[0].input) === json({ target: 'b_b', handoff: true, session: 'ses_alpha' }) &&
      env.actions.armed === null,
    json(env.rpcCalls[0])
  );
}

{
  const gate = deferred();
  const dialog = createDialogDouble();
  const env = actionEnv({
    dialog,
    rpc: async (rpcId, method, input) => {
      await gate.promise;
      return okResponse({ ok: true, action: method, target: input.target, detail: 'ok' });
    }
  });
  const pending = env.actions.runHandoffArchive('b_busy', false);
  await flush();
  expect('handoff archive sets busy while in flight', env.actions.busy === 'archiveHandoff');
  const second = env.actions.runHandoffArchive('b_other', false);
  const batch = env.actions.runArchiveChildren(['ses_x'], { scopeKey: 'all' });
  await flush();
  expect(
    'busy blocks re-entry for handoff and batch actions (no second RPC)',
    env.rpcCalls.length === 1 && env.actions.armed === null,
    `${env.rpcCalls.length} call(s)`
  );
  gate.resolve();
  await pending;
  await second;
  await batch;
  await flush();
  expect('handoff busy clears after completion', env.actions.busy === null && env.loads() === 1);
}

{
  const dialog = createDialogDouble();
  const env = actionEnv({ dialog });
  const result = await env.actions.runArchiveChildren(
    [
      { sid: 'ses_c1', title: 'Child one' },
      { sid: 'ses_c2', title: 'Child two' }
    ],
    { scopeKey: 'workspace:/data/project/alpha', scopeLabel: 'alpha' }
  );
  await flush();
  const confirm = env.dialog.calls.at(-1);
  expect(
    'batch archive confirms once with count + target summary (destructive) and archives each captured sid in order',
    confirm?.kind === 'confirm' &&
      confirm.opts.title === 'Archive 2 finished child sessions?' &&
      confirm.opts.body.includes('Child one, Child two') &&
      confirm.opts.confirmLabel === 'Archive finished children' &&
      confirm.opts.destructive === true &&
      env.rpcCalls.length === 2 &&
      json(env.rpcCalls.map(call => call.input)) ===
        json([
          { target: 'ses_c1', session: 'ses_alpha' },
          { target: 'ses_c2', session: 'ses_alpha' }
        ]) &&
      json(result) === json({ ok: 2, failed: 0, total: 2 }),
    json({ confirm: confirm?.opts, calls: env.rpcCalls, result })
  );
  expect(
    'all-success batch shows a summary toast and refreshes the store exactly once',
    env.toasts.at(-1)?.title === 'Archived 2 child sessions' &&
      env.toasts.at(-1)?.variant === 'success' &&
      env.loads() === 1,
    json({ toast: env.toasts.at(-1), loads: env.loads() })
  );
}

{
  const dialog = createDialogDouble();
  const env = actionEnv({
    dialog,
    rpc: async (rpcId, method, input) => {
      if (input.target === 'ses_c2') {
        return okResponse({ ok: false, action: method, target: 'ses_c2', detail: '拒绝归档：受保护会话' });
      }
      return okResponse({ ok: true, action: method, target: input.target, detail: 'ok' });
    }
  });
  const result = await env.actions.runArchiveChildren(['ses_c1', 'ses_c2', 'ses_c3'], {
    scopeKey: 'all',
    scopeLabel: 'Global'
  });
  await flush();
  expect(
    'a refused session in the batch does not interrupt the rest; summary toast counts ok/failed and keeps the detail',
    result.ok === 2 &&
      result.failed === 1 &&
      result.total === 3 &&
      env.rpcCalls.length === 3 &&
      env.toasts.at(-1)?.title === 'Archived 2/3 · 1 failed' &&
      env.toasts.at(-1)?.description === '拒绝归档：受保护会话' &&
      env.toasts.at(-1)?.variant === 'error' &&
      env.loads() === 1,
    json({ result, toast: env.toasts.at(-1), calls: env.rpcCalls.length, loads: env.loads() })
  );
}

{
  const dialog = createDialogDouble();
  const env = actionEnv({
    dialog,
    rpc: async (rpcId, method, input) => {
      if (input.target === 'ses_throw') throw new Error('server unreachable');
      return okResponse({ ok: true, action: method, target: input.target, detail: 'ok' });
    }
  });
  const result = await env.actions.runArchiveChildren(['ses_throw', 'ses_ok'], { scopeKey: 'all' });
  await flush();
  expect(
    'a thrown RPC is counted as a failure and the next target still runs',
    result.ok === 1 &&
      result.failed === 1 &&
      env.rpcCalls.length === 2 &&
      env.toasts.at(-1)?.description?.includes('server unreachable') &&
      env.toasts.at(-1)?.variant === 'error' &&
      env.loads() === 1,
    json({ result, toast: env.toasts.at(-1) })
  );
}

{
  const dialog = createDialogDouble();
  const env = actionEnv({
    dialog,
    rpc: async (rpcId, method, input) =>
      okResponse({ ok: false, action: method, target: input.target, detail: '全部受保护' })
  });
  const result = await env.actions.runArchiveChildren(['ses_a', 'ses_b'], { scopeKey: 'all' });
  await flush();
  expect(
    'all-failed batch reports 0/2 · all failed, keeps the first detail and does not refresh',
    result.ok === 0 &&
      result.failed === 2 &&
      env.toasts.at(-1)?.title === 'Archived 0/2 · all failed' &&
      env.toasts.at(-1)?.description === '全部受保护' &&
      env.toasts.at(-1)?.variant === 'error' &&
      env.loads() === 0,
    json({ result, toast: env.toasts.at(-1), loads: env.loads() })
  );
}

{
  const dialog = createDialogDouble();
  dialog.confirm = false;
  const env = actionEnv({ dialog });
  const result = await env.actions.runArchiveChildren(['ses_a'], { scopeKey: 'all' });
  await flush();
  expect(
    'cancelling the batch confirmation writes nothing and does not refresh',
    result === undefined && env.rpcCalls.length === 0 && env.loads() === 0 && env.toasts.length === 0,
    json({ rpc: env.rpcCalls, toasts: env.toasts })
  );
}

{
  const env = actionEnv({ dialog: null });
  await env.actions.runArchiveChildren(['ses_a'], { scopeKey: 'workspace:/a' });
  await flush();
  expect(
    'without a dialog the first batch click only arms (keyed by scopeKey)',
    env.rpcCalls.length === 0 &&
      json(env.actions.armed) === json({ id: 'archiveChildren', sid: 'workspace:/a', kind: 'bulk' }) &&
      env.toasts.at(-1)?.title === 'Archive finished children' &&
      env.toasts.at(-1)?.variant === 'default',
    json({ armed: env.actions.armed, toast: env.toasts.at(-1) })
  );
  await env.actions.runArchiveChildren(['ses_b'], { scopeKey: 'workspace:/b' });
  await flush();
  expect(
    'an arm in one scope does not execute another scope (scope isolation)',
    env.rpcCalls.length === 0 &&
      json(env.actions.armed) === json({ id: 'archiveChildren', sid: 'workspace:/b', kind: 'bulk' }),
    json({ armed: env.actions.armed, rpc: env.rpcCalls })
  );
  await env.actions.runArchiveChildren(['ses_b', 'ses_c'], { scopeKey: 'workspace:/b' });
  await flush();
  expect(
    'the second click in the same scope archives the captured list',
    env.rpcCalls.length === 2 &&
      json(env.rpcCalls.map(call => call.input)) ===
        json([
          { target: 'ses_b', session: 'ses_alpha' },
          { target: 'ses_c', session: 'ses_alpha' }
        ]) &&
      env.loads() === 1,
    json(env.rpcCalls)
  );
}

{
  // Parent-detail action button: appears only with candidate descendants; memo
  // version follows candidate membership; busy disables and blocks re-entry.
  const dialog = createDialogDouble();
  const gate = deferred();
  const env = actionEnv({
    dialog,
    rpc: async (rpcId, method, input) => {
      await gate.promise;
      return okResponse({ ok: true, action: method, target: input.target, detail: 'ok' });
    }
  });
  const view = createFakeView();
  const session = { sid: 'ses_beta', title: 'Beta parent' };
  const children = [
    { sid: 'ses_c1', title: 'Child one' },
    { sid: 'ses_c2', title: 'Child two' }
  ];
  const first = env.actions.render({ view, props: {}, session, deps: {}, childTargets: children });
  expect(
    'parent detail action row appends action:archive-children with count after the four fixed buttons (protect last)',
    json(actionButtons(first)) ===
      json(['escalate', 'freeze', 'unfreeze', 'archive', 'archive-children', 'protect']) &&
      actionButton(first, 'archive-children').props.text === 'Archive finished children (2)' &&
      actionButton(first, 'archive-children').props.disabled === false,
    json(actionButtons(first))
  );
  const noChildren = env.actions.render({ view, props: {}, session, deps: {}, childTargets: [] });
  expect(
    'no candidate descendants renders the four fixed buttons + protect (no archive-children)',
    json(actionButtons(noChildren)) ===
      json(['escalate', 'freeze', 'unfreeze', 'archive', 'protect'])
  );
  const versionSame = env.actions.version(session, children);
  const versionFewer = env.actions.version(session, [children[0]]);
  const view2 = createFakeView();
  env.actions.render({ view: view2, props: {}, session, deps: {}, childTargets: clone(children) });
  env.actions.render({ view: view2, props: {}, session, deps: {}, childTargets: clone(children) });
  const memoHit = view2.memoCalls.at(-1);
  expect(
    'candidate count change changes the action version (rebuild), unchanged candidates hit memo',
    versionSame !== versionFewer && memoHit?.hit === true,
    json({ versionSame, versionFewer, memoHit })
  );

  const pending = env.actions.runArchiveChildren(children, { scopeKey: 'session:ses_beta', scopeLabel: 'Beta parent' });
  await flush();
  const busyRoot = env.actions.render({ view: createFakeView(), props: {}, session, deps: {}, childTargets: children });
  expect(
    'during a batch archive the archive-children button is disabled and busy prevents re-entry',
    env.actions.busy === 'archive-children' &&
      actionButton(busyRoot, 'archive-children').props.disabled === true &&
      actionButton(busyRoot, 'archive').props.disabled === true,
    json({ busy: env.actions.busy, disabled: actionButton(busyRoot, 'archive-children')?.props?.disabled })
  );
  const blocked = env.actions.runArchiveChildren(['ses_other'], { scopeKey: 'all' });
  await flush();
  expect('a second batch call while busy sends nothing', env.rpcCalls.length === 1, `${env.rpcCalls.length} call(s)`);
  gate.resolve();
  await pending;
  await blocked;
  await flush();
  const doneRoot = env.actions.render({ view: createFakeView(), props: {}, session, deps: {}, childTargets: children });
  expect(
    'after the batch completes busy clears and the row re-enables its buttons',
    env.actions.busy === null &&
      actionButton(doneRoot, 'archive-children').props.disabled === false &&
      env.loads() === 1,
    json({ busy: env.actions.busy, loads: env.loads() })
  );
}

{
  const snap = graphSnapshot();
  snap.actions = false;
  const env = actionEnv({ snapshot: snap });
  const view = createFakeView();
  const root = env.actions.render({
    view,
    props: {},
    session: { sid: 'ses_beta', title: 'Beta' },
    deps: {},
    childTargets: [{ sid: 'ses_c1', title: 'Child' }]
  });
  expect(
    'actions:false renders no action row or archive-children button (no RPC)',
    root === null && env.rpcCalls.length === 0
  );
}

/* ============================================== 3. PANEL INTEGRATION ======= */

console.log('\n3. panel integration + stable-row memo across polls');
{
  const fakeUi = createFakeUi();
  const loader = createLoader({
    modules: {
      '@opencode/plugin': { defineWindow: setup => ({ setup }) },
      '@opencode/ui': fakeUi.ui
    }
  });
  const i18n = createFakeI18n('en');
  const toasts = [];
  const services = {
    I18n: i18n.service,
    Layout: { OpenPanel: () => {}, PanelState: () => 'closed' },
    Toast: { Show: spec => toasts.push(spec) },
    Tabs: { Open: () => 'tab_1' },
    System: { CopyText: () => {} },
    App: { Version: '2.6.4', Platform: 'linux' },
    Dialog: {
      ConfirmAsync: async () => true,
      PromptAsync: async () => 'reason'
    }
  };
  const snapshot = graphSnapshot();
  snapshot.sessions[0].contract = {
    mission: { oneLine: '排钟 B4 接线', state: 'active', confirmed: true },
    todos: { open: 1, blocked: 0, suspended: 0, drifted: 0 }
  };
  const routed = fakeSession('ses_alpha', { serverId: 'srv', directory: '/data/project/alpha' });
  const ctxWrap = createFakeCtx({
    session: routed,
    list: [routed],
    services,
    rpc: async () => okResponse(snapshot)
  });
  loader.fromRoot('gui/init.js').setup(ctxWrap.ctx);
  await flush();
  const panelSpec = ctxWrap.registrations.find(item => item.kind === 'panel').spec;
  const props = { sessionId: 'ses_alpha', placement: 'side', width: 900, height: 720 };
  const view = createFakeView();
  const first = panelSpec.render(view, props);
  expect(
    'with no selection the detail pane renders the global graph level',
    findByKey(first, 'graph-canvas') &&
      String(findByKey(first, 'graph-legend')?.content).includes('global')
  );

  // select alpha via panel state: click the session row
  const row = findByKey(first, 'session-row:ses_alpha');
  press(row);
  const second = panelSpec.render(view, props);
  const detail2 = findByKey(second, 'detail');
  const childKeys2 = (detail2?.children ?? []).map(child => child?.props?.key).filter(Boolean);
  expect(
    'selecting a session switches the detail to header → contract → graph → actions → items',
    json(childKeys2) === json(['detail-header', 'slot-contract', 'slot-graph', 'slot-actions', 'detail-items']),
    json(childKeys2)
  );
  expect(
    'panel renders the graph canvas and the action buttons (four actions + protect) from the shared store',
    findByKey(second, 'graph-canvas') &&
      actionButtons(second).length === 5 &&
      actionButtons(second).includes('protect') &&
      String(findByKey(second, 'graph-legend')?.content).includes('session'),
    json(actionButtons(second))
  );
  const canvasNode = findByKey(second, 'graph-canvas');
  const detailMemoFirst = view.memoCalls.filter(memo => memo.key === 'detail').at(-1);
  // identical snapshot poll: detail memo hits, canvas node identity is reused.
  ctxWrap.serverService.calls.length; // touch
  // Re-fetch the store through a fresh render after replacing store data is not
  // directly available; instead render the same view/props again with unchanged data.
  const third = panelSpec.render(view, props);
  const detailMemoSecond = view.memoCalls.filter(memo => memo.key === 'detail').at(-1);
  expect(
    're-rendering with unchanged data hits the detail memo and keeps the canvas node identity (no row rebuild)',
    detailMemoSecond &&
      detailMemoSecond.hit === true &&
      findByKey(third, 'graph-canvas') === canvasNode,
    json({ firstHit: detailMemoFirst?.hit, secondHit: detailMemoSecond?.hit })
  );

  // Resizing the panel changes props.width → graph/detail version changes and
  // the canvas adopts the new responsive size.
  const resized = panelSpec.render(view, { ...props, width: 1280 });
  const detailMemoResize = view.memoCalls.filter(memo => memo.key === 'detail').at(-1);
  const resizedCanvas = findByKey(resized, 'graph-canvas');
  expect(
    'changing PanelProps.width misses the detail memo and resizes the canvas (560×315)',
    detailMemoResize &&
      detailMemoResize.hit === false &&
      resizedCanvas &&
      resizedCanvas !== canvasNode &&
      resizedCanvas.props.w === 560 &&
      resizedCanvas.props.h === 315 &&
      json(resizedCanvas.props.viewBox) === json([640, 360]),
    json({ hit: detailMemoResize?.hit, w: resizedCanvas?.props?.w, h: resizedCanvas?.props?.h })
  );

  // zoom the canvas via the rendered handler: the graph slot version changes →
  // the detail memo misses and the canvas viewBox updates.
  canvasNode.props.onScroll({ kind: 'scroll', dy: -200, nx: 0.5, ny: 0.5 });
  const fourth = panelSpec.render(view, props);
  const detailMemoZoom = view.memoCalls.filter(memo => memo.key === 'detail').at(-1);
  const zoomedCanvas = findByKey(fourth, 'graph-canvas');
  expect(
    'a graph interaction (zoom) changes the slot version so the detail memo rebuilds with the new viewBox',
    detailMemoZoom.hit === false &&
      zoomedCanvas !== canvasNode &&
      zoomedCanvas.props.viewBox.length === 2 &&
      zoomedCanvas.props.viewBox[0] < 640 &&
      zoomedCanvas.props.viewBox[1] < 360,
    json({ hit: detailMemoZoom.hit, viewBox: zoomedCanvas?.props?.viewBox })
  );

  // action press through the panel: confirm → RPC → toast → refresh (store load)
  const actionButtonNode = actionButton(fourth, 'archive');
  press(actionButtonNode);
  await flush();
  expect(
    'pressing an action button from the panel issues collab.state.archive for the selected session',
    ctxWrap.serverService.calls.some(
      call => call.rpcId === 'collab.state' && call.method === 'archive' && call.input.target === 'ses_alpha'
    ) && toasts.some(toast => toast.title === 'Archive done' && toast.variant === 'success'),
    json({
      calls: ctxWrap.serverService.calls.map(call => call.method),
      toast: toasts.at(-1)
    })
  );
  ctxWrap.dispose();
}

/* ------------------------------- 3b. sidebar handoff archive via init.js ---- */
{
  const fakeUi2 = createFakeUi();
  const loader2 = createLoader({
    modules: {
      '@opencode/plugin': { defineWindow: setup => ({ setup }) },
      '@opencode/ui': fakeUi2.ui
    }
  });
  const i18n2 = createFakeI18n('en');
  const toasts2 = [];
  const services2 = {
    I18n: i18n2.service,
    Layout: { OpenPanel: () => {}, PanelState: () => 'closed' },
    Toast: { Show: spec => toasts2.push(spec) },
    Tabs: { Open: () => 'tab_1' },
    System: { CopyText: () => {} },
    App: { Version: '2.6.4', Platform: 'linux' },
    Dialog: { ConfirmAsync: async () => true, PromptAsync: async () => 'reason' }
  };
  const snapshot2 = {
    at: NOW,
    reachable: true,
    actions: true,
    index: { available: true },
    sessions: [
      { sid: 'ses_root', title: 'Root', agent: 'build', busy: false, workspace: '/data/project/alpha' }
    ],
    locks: [],
    queue: [],
    handoffs: [
      {
        bid: 'b_orphan',
        state: 'acked',
        ageMs: 5000,
        from: 'ses_x',
        claimBy: 'ses_y',
        workspace: '/data/project/alpha',
        title: '孤儿交接'
      }
    ]
  };
  const routed2 = fakeSession('ses_root', { serverId: 'srv', directory: '/data/project/alpha' });
  const ctxWrap2 = createFakeCtx({
    session: routed2,
    list: [routed2],
    services: services2,
    rpc: async (rpcId, method, input) => {
      if (method === 'snapshot') return okResponse(snapshot2);
      return okResponse({ ok: true, action: method, target: input.target, detail: '仅归档交接记录' });
    }
  });
  loader2.fromRoot('gui/init.js').setup(ctxWrap2.ctx);
  await flush();
  const panelSpec2 = ctxWrap2.registrations.find(item => item.kind === 'panel').spec;
  const props2 = { sessionId: 'ses_root', placement: 'side', width: 900, height: 720 };
  const view2 = createFakeView();
  const first2 = panelSpec2.render(view2, props2);
  const row2 = findByKey(first2, 'orphan-handoff-row:b_orphan');
  press(row2);
  const expanded2 = panelSpec2.render(view2, props2);
  const archiveBtn2 = findByKey(expanded2, 'orphan-handoff-archive:b_orphan');
  press(archiveBtn2);
  await flush();
  expect(
    'init.js wires the sidebar orphan archive button through collab.state.archive {target:bid, handoff:true}',
    ctxWrap2.serverService.calls.some(
      call =>
        call.rpcId === 'collab.state' &&
        call.method === 'archive' &&
        json(call.input) === json({ target: 'b_orphan', handoff: true, session: 'ses_root' })
    ) &&
      toasts2.some(
        toast =>
          toast.title === 'Archive hand-off done' &&
          toast.description === '仅归档交接记录' &&
          toast.variant === 'success'
      ) &&
      ctxWrap2.serverService.calls.filter(call => call.method === 'snapshot').length >= 2,
    json({ calls: ctxWrap2.serverService.calls.map(call => [call.method, call.input]), toasts: toasts2 })
  );
  ctxWrap2.dispose();
}

/* ---------------------- 3c. no-dialog handoff arm via real init.js ------ */
{
  const fakeUi3 = createFakeUi();
  const loader3 = createLoader({
    modules: {
      '@opencode/plugin': { defineWindow: setup => ({ setup }) },
      '@opencode/ui': fakeUi3.ui
    }
  });
  const i18n3 = createFakeI18n('en');
  const toasts3 = [];
  const services3 = {
    I18n: i18n3.service,
    Layout: { OpenPanel: () => {}, PanelState: () => 'closed' },
    Toast: { Show: spec => toasts3.push(spec) },
    Tabs: { Open: () => 'tab_1' },
    System: { CopyText: () => {} },
    App: { Version: '2.6.4', Platform: 'linux' }
    // no Dialog: the two-click arm fallback is the real path under test
  };
  const snapshot3 = {
    at: NOW,
    reachable: true,
    actions: true,
    index: { available: true },
    sessions: [
      { sid: 'ses_root', title: 'Root', agent: 'build', busy: false, workspace: '/data/project/alpha' },
      { sid: 'ses_other', title: 'Other workspace', agent: 'build', busy: false, workspace: '/data/project/beta' }
    ],
    locks: [],
    queue: [],
    handoffs: [
      {
        bid: 'b_orphan',
        state: 'acked',
        ageMs: 5000,
        from: 'ses_x',
        claimBy: 'ses_y',
        workspace: '/data/project/alpha',
        title: '孤儿交接'
      },
      {
        bid: 'b_arch',
        state: 'acked',
        ageMs: 6000,
        from: 'ses_z',
        claimBy: '',
        workspace: '/data/project/alpha',
        title: '已归档交接',
        archived: true
      }
    ]
  };
  const routed3 = fakeSession('ses_root', { serverId: 'srv', directory: '/data/project/alpha' });
  const ctxWrap3 = createFakeCtx({
    session: routed3,
    list: [routed3],
    services: services3,
    rpc: async (rpcId, method, input) => {
      if (method === 'snapshot') return okResponse(snapshot3);
      return okResponse({ ok: true, action: method, target: input.target, detail: '仅归档交接记录' });
    }
  });
  loader3.fromRoot('gui/init.js').setup(ctxWrap3.ctx);
  await flush();
  const panelSpec3 = ctxWrap3.registrations.find(item => item.kind === 'panel').spec;
  const props3 = { sessionId: 'ses_root', placement: 'side', width: 900, height: 720 };
  const view3 = createFakeView();
  const sidebar3Of = calls =>
    calls.find(call => call.keys.some(key => String(key).startsWith('workspace:')));
  const render3 = () => {
    fakeUi3.eachCalls.length = 0;
    const root = panelSpec3.render(view3, props3);
    return { root, sidebar: sidebar3Of(fakeUi3.eachCalls) };
  };
  const archiveCalls3 = () =>
    ctxWrap3.serverService.calls.filter(call => call.method === 'archive');
  const changedRows3 = (before, after) =>
    before.keys.filter((key, index) => {
      const at = after.keys.indexOf(key);
      return at >= 0 && after.versions[at] !== before.versions[index];
    });

  const initial3 = render3();
  press(findByKey(initial3.root, 'orphan-handoff-row:b_orphan'));
  const expanded3 = render3();
  press(findByKey(expanded3.root, 'orphan:archived-handoffs-toggle'));
  const folded3 = render3();
  press(findByKey(folded3.root, 'orphan-archived-handoff-row:b_arch'));
  const baseline3 = render3();

  press(findByKey(baseline3.root, 'orphan-handoff-archive:b_orphan'));
  await flush();
  const armed3 = render3();
  expect(
    'no-dialog first handoff archive click updates only that row version and shows the real armed label (0 RPC)',
    json(changedRows3(baseline3.sidebar, armed3.sidebar)) === json(['orphan-handoff:b_orphan']) &&
      findByKey(armed3.root, 'orphan-handoff-archive:b_orphan')?.props.text ===
        'Click again: Archive hand-off' &&
      archiveCalls3().length === 0,
    json({
      changed: changedRows3(baseline3.sidebar, armed3.sidebar),
      label: findByKey(armed3.root, 'orphan-handoff-archive:b_orphan')?.props.text,
      calls: archiveCalls3().map(call => call.input)
    })
  );
  press(findByKey(armed3.root, 'orphan-handoff-archive:b_orphan'));
  await flush();
  expect(
    'second handoff archive click sends collab.state.archive {target:bid, handoff:true}',
    json(archiveCalls3().map(call => call.input)) ===
      json([{ target: 'b_orphan', handoff: true, session: 'ses_root' }]),
    json(archiveCalls3().map(call => call.input))
  );

  const beforeRestore3 = render3();
  press(findByKey(beforeRestore3.root, 'orphan-handoff-restore:b_arch'));
  await flush();
  const armedRestore3 = render3();
  expect(
    'no-dialog first handoff restore click updates only that archived row version and shows the armed label (0 new RPC)',
    json(changedRows3(beforeRestore3.sidebar, armedRestore3.sidebar)) ===
      json(['orphan-archived-handoff:b_arch']) &&
      findByKey(armedRestore3.root, 'orphan-handoff-restore:b_arch')?.props.text ===
        'Click again: Restore hand-off' &&
      archiveCalls3().length === 1,
    json({
      changed: changedRows3(beforeRestore3.sidebar, armedRestore3.sidebar),
      label: findByKey(armedRestore3.root, 'orphan-handoff-restore:b_arch')?.props.text,
      calls: archiveCalls3().map(call => call.input)
    })
  );
  press(findByKey(armedRestore3.root, 'orphan-handoff-restore:b_arch'));
  await flush();
  expect(
    'second handoff restore click sends collab.state.archive {target:bid, handoff:true, restore:true}',
    json(archiveCalls3().map(call => call.input).at(-1)) ===
      json({ target: 'b_arch', handoff: true, restore: true, session: 'ses_root' }) &&
      archiveCalls3().length === 2,
    json(archiveCalls3().map(call => call.input))
  );
  ctxWrap3.dispose();
}

/* ---------------------- 3d. selected child excluded from batch RPC via init.js */
{
  const fakeUi4 = createFakeUi();
  const loader4 = createLoader({
    modules: {
      '@opencode/plugin': { defineWindow: setup => ({ setup }) },
      '@opencode/ui': fakeUi4.ui
    }
  });
  const i18n4 = createFakeI18n('en');
  const services4 = {
    I18n: i18n4.service,
    Layout: { OpenPanel: () => {}, PanelState: () => 'closed' },
    Toast: { Show: () => {} },
    Tabs: { Open: () => 'tab_1' },
    System: { CopyText: () => {} },
    App: { Version: '2.6.4', Platform: 'linux' },
    Dialog: { ConfirmAsync: async () => true, PromptAsync: async () => 'reason' }
  };
  const snapshot4 = {
    at: NOW,
    reachable: true,
    actions: true,
    index: { available: true },
    sessions: [
      { sid: 'ses_root', title: 'Root', agent: 'build', busy: false, workspace: '/data/project/alpha' },
      { sid: 'ses_child_idle', title: 'Idle child', agent: 'explore', busy: false, workspace: '/data/project/alpha', parent: 'ses_root' },
      { sid: 'ses_child_grand', title: 'Grandchild', agent: 'explore', busy: false, workspace: '/data/project/alpha', parent: 'ses_child_idle' }
    ],
    locks: [],
    queue: [],
    handoffs: []
  };
  const routed4 = fakeSession('ses_root', { serverId: 'srv', directory: '/data/project/alpha' });
  const ctxWrap4 = createFakeCtx({
    session: routed4,
    list: [routed4],
    services: services4,
    rpc: async (rpcId, method, input) => {
      if (method === 'snapshot') return okResponse(snapshot4);
      return okResponse({ ok: true, action: method, target: input.target, detail: 'archive ok' });
    }
  });
  loader4.fromRoot('gui/init.js').setup(ctxWrap4.ctx);
  await flush();
  const panelSpec4 = ctxWrap4.registrations.find(item => item.kind === 'panel').spec;
  const props4 = { sessionId: 'ses_root', placement: 'side', width: 900, height: 720 };
  const view4 = createFakeView();
  const render4 = () => panelSpec4.render(view4, props4);
  const initial4 = render4();
  press(findByKey(initial4, 'session-tree-toggle'));
  const treeOpen4 = render4();
  press(findByKey(treeOpen4, 'session-row:ses_child_idle'));
  const selected4 = render4();
  const global4 = findByKey(selected4, 'archive-all-children');
  const alpha4 = findByKey(selected4, 'workspace-archive-children:/data/project/alpha');
  expect(
    'selected child is excluded from workspace/global batch counts in the real init panel',
    alpha4?.props.text === 'Archive finished children (1)' &&
      global4?.props.text === 'Archive all finished children (1)',
    json({ alpha: alpha4?.props?.text, global: global4?.props?.text })
  );
  press(global4);
  await flush();
  const archiveCalls4 = ctxWrap4.serverService.calls.filter(call => call.method === 'archive');
  expect(
    'confirming the batch never sends RPC for the selected child (only remaining candidates)',
    json(archiveCalls4.map(call => call.input)) ===
      json([{ target: 'ses_child_grand', session: 'ses_root' }]),
    json(archiveCalls4.map(call => call.input))
  );
  ctxWrap4.dispose();
}

/* ---------------------- 3e. protect/unprotect button via real init.js ---- */
{
  const fakeUi5 = createFakeUi();
  const loader5 = createLoader({
    modules: {
      '@opencode/plugin': { defineWindow: setup => ({ setup }) },
      '@opencode/ui': fakeUi5.ui
    }
  });
  const i18n5 = createFakeI18n('en');
  const toasts5 = [];
  const dialogCalls5 = [];
  const services5 = {
    I18n: i18n5.service,
    Layout: { OpenPanel: () => {}, PanelState: () => 'closed' },
    Toast: { Show: spec => toasts5.push(spec) },
    Tabs: { Open: () => 'tab_1' },
    System: { CopyText: () => {} },
    App: { Version: '2.6.4', Platform: 'linux' },
    Dialog: {
      ConfirmAsync: async opts => {
        dialogCalls5.push({ kind: 'confirm', opts });
        return true;
      },
      PromptAsync: async () => 'reason'
    }
  };
  const snapshot5 = {
    at: NOW,
    reachable: true,
    actions: true,
    index: { available: true },
    sessions: [
      { sid: 'ses_root', title: 'Root', agent: 'build', busy: false, workspace: '/data/project/alpha' },
      { sid: 'ses_root_child', title: 'Root child', agent: 'explore', busy: false, workspace: '/data/project/alpha', parent: 'ses_root' },
      { sid: 'ses_prot', title: 'Direct protected', agent: 'build', busy: false, workspace: '/data/project/alpha', protected: true, protectedDirect: true },
      { sid: 'ses_inh', title: 'Inherited protected', agent: 'explore', busy: false, workspace: '/data/project/alpha', protected: true }
    ],
    locks: [],
    queue: [],
    handoffs: []
  };
  const routed5 = fakeSession('ses_root', { serverId: 'srv', directory: '/data/project/alpha' });
  const ctxWrap5 = createFakeCtx({
    session: routed5,
    list: [routed5],
    services: services5,
    rpc: async (rpcId, method, input) => {
      if (method === 'snapshot') return okResponse(snapshot5);
      return okResponse({ ok: true, action: method, target: input.target, detail: `${method} ok` });
    }
  });
  loader5.fromRoot('gui/init.js').setup(ctxWrap5.ctx);
  await flush();
  const panelSpec5 = ctxWrap5.registrations.find(item => item.kind === 'panel').spec;
  const props5 = { sessionId: 'ses_root', placement: 'side', width: 900, height: 720 };
  const view5 = createFakeView();
  const render5 = () => {
    fakeUi5.eachCalls.length = 0;
    return panelSpec5.render(view5, props5);
  };
  const initial5 = render5();
  press(findByKey(findByKey(initial5, 'session-row:ses_root'), 'session-tree-toggle'));
  const expanded5 = render5();
  const rootProtectBtn = findByKey(expanded5, 'session-protect:ses_root');
  const directProtectBtn = findByKey(expanded5, 'session-protect:ses_prot');
  const inheritedProtectBtn = findByKey(expanded5, 'session-protect:ses_inh');
  expect(
    'init panel session rows show Protect / Unprotect / disabled inherited-Unprotect small buttons',
    rootProtectBtn?.props?.text === 'Protect' &&
      rootProtectBtn?.props?.disabled === false &&
      directProtectBtn?.props?.text === 'Unprotect' &&
      directProtectBtn?.props?.disabled === false &&
      inheritedProtectBtn?.props?.text === 'Unprotect' &&
      inheritedProtectBtn?.props?.disabled === true &&
      inheritedProtectBtn?.props?.help ===
        'Protected through a parent session or options — cannot unprotect from the sidebar',
    json({
      root: rootProtectBtn?.props,
      direct: directProtectBtn?.props,
      inherited: inheritedProtectBtn?.props
    })
  );
  // Clicking the row protect button must not change selection or collapse its
  // expanded tree (real rendered state, not just the button callback).
  press(rootProtectBtn);
  await flush();
  const protectCalls5 = ctxWrap5.serverService.calls.filter(call => call.method === 'protect');
  const afterRowProtect5 = render5();
  expect(
    'real init row Protect press confirms, calls collab.state.protect, toasts, refreshes once, and keeps selection + expanded tree unchanged',
    dialogCalls5.some(call => call.opts?.title === 'Protect ses_root?') &&
      json(protectCalls5.map(call => call.input)) === json([{ target: 'ses_root', session: 'ses_root' }]) &&
      toasts5.some(toast => toast.title === 'Protect done' && toast.variant === 'success') &&
      ctxWrap5.serverService.calls.filter(call => call.method === 'snapshot').length >= 2 &&
      findByKey(afterRowProtect5, 'session-row:ses_root')?.props?.selected === false &&
      findByKey(afterRowProtect5, 'detail-header') === undefined &&
      findByKey(afterRowProtect5, 'session-row:ses_root_child') !== undefined &&
      collectText(findByKey(findByKey(afterRowProtect5, 'session-row:ses_root'), 'session-tree-toggle')).includes('▾'),
    json({
      selected: findByKey(afterRowProtect5, 'session-row:ses_root')?.props?.selected,
      detailHeader: findByKey(afterRowProtect5, 'detail-header') !== undefined,
      childVisible: findByKey(afterRowProtect5, 'session-row:ses_root_child') !== undefined,
      calls: ctxWrap5.serverService.calls.map(call => [call.method, call.input]),
      toasts: toasts5
    })
  );
  // Select root and verify the detail action row has the protect button wired too.
  press(findByKey(render5(), 'session-row:ses_root'));
  const selected5 = render5();
  const detailProtect5 = actionButton(selected5, 'protect');
  expect(
    'selected session detail action row includes action:protect wired through init.js',
    detailProtect5?.props?.text === 'Protect' && detailProtect5?.props?.disabled === false,
    json(detailProtect5?.props)
  );
  press(detailProtect5);
  await flush();
  expect(
    'detail Protect press sends collab.state.protect for the selected session',
    ctxWrap5.serverService.calls.filter(call => call.method === 'protect').length === 2,
    json(ctxWrap5.serverService.calls.filter(call => call.method === 'protect').map(call => call.input))
  );
  ctxWrap5.dispose();
}

/* ---------- 3f. no-dialog protect/unprotect arm + unprotect E2E init ----- */
{
  const fakeUi6 = createFakeUi();
  const loader6 = createLoader({
    modules: {
      '@opencode/plugin': { defineWindow: setup => ({ setup }) },
      '@opencode/ui': fakeUi6.ui
    }
  });
  const i18n6 = createFakeI18n('en');
  const toasts6 = [];
  const services6 = {
    I18n: i18n6.service,
    Layout: { OpenPanel: () => {}, PanelState: () => 'closed' },
    Toast: { Show: spec => toasts6.push(spec) },
    Tabs: { Open: () => 'tab_1' },
    System: { CopyText: () => {} },
    App: { Version: '2.6.4', Platform: 'linux' }
    // no Dialog: the two-click arm fallback is the real path under test
  };
  let snapshot6 = {
    at: NOW,
    reachable: true,
    actions: true,
    index: { available: true },
    sessions: [
      { sid: 'ses_root', title: 'Root', agent: 'build', busy: false, workspace: '/data/project/alpha' },
      { sid: 'ses_parent', title: 'Parent', agent: 'build', busy: false, workspace: '/data/project/alpha' },
      {
        sid: 'ses_kid',
        title: 'Kid',
        agent: 'explore',
        busy: false,
        workspace: '/data/project/alpha',
        parent: 'ses_parent',
        protected: true,
        protectedDirect: true
      },
      { sid: 'ses_plain', title: 'Plain', agent: 'build', busy: false, workspace: '/data/project/alpha' }
    ],
    locks: [],
    queue: [],
    handoffs: []
  };
  const routed6 = fakeSession('ses_root', { serverId: 'srv', directory: '/data/project/alpha' });
  const ctxWrap6 = createFakeCtx({
    session: routed6,
    list: [routed6],
    services: services6,
    rpc: async (rpcId, method, input) => {
      if (method === 'snapshot') return okResponse(snapshot6);
      if (method === 'unprotect' && snapshot6.sessions.some(session => session.sid === input.target)) {
        snapshot6 = {
          ...snapshot6,
          at: snapshot6.at + 1000,
          sessions: snapshot6.sessions.map(session => {
            if (session.sid !== input.target) return session;
            const next = { ...session };
            delete next.protected;
            delete next.protectedDirect;
            return next;
          })
        };
      }
      return okResponse({
        ok: true,
        action: method,
        target: input.target,
        detail: `${method} ok → ${input.target}`
      });
    }
  });
  loader6.fromRoot('gui/init.js').setup(ctxWrap6.ctx);
  await flush();
  const panelSpec6 = ctxWrap6.registrations.find(item => item.kind === 'panel').spec;
  const props6 = { sessionId: 'ses_root', placement: 'side', width: 900, height: 720 };
  const view6 = createFakeView();
  const sidebar6Of = calls =>
    calls.find(call => call.keys.some(key => String(key).startsWith('workspace:')));
  const render6 = () => {
    fakeUi6.eachCalls.length = 0;
    const root = panelSpec6.render(view6, props6);
    return { root, sidebar: sidebar6Of(fakeUi6.eachCalls) };
  };
  const calls6 = method =>
    ctxWrap6.serverService.calls.filter(call => call.rpcId === 'collab.state' && call.method === method);
  const snapshotCalls6 = () => ctxWrap6.serverService.calls.filter(call => call.method === 'snapshot').length;
  const changedRows6 = (before, after) =>
    before.keys.filter((key, index) => {
      const at = after.keys.indexOf(key);
      return at >= 0 && after.versions[at] !== before.versions[index];
    });

  const initial6 = render6();
  press(findByKey(findByKey(initial6.root, 'session-row:ses_parent'), 'session-tree-toggle'));
  const expanded6 = render6();
  expect(
    'init E2E baseline: protected child shows badge/unprotect and is excluded from batch candidates',
    findByKey(expanded6.root, 'badge:protected') !== undefined &&
      findByKey(expanded6.root, 'session-protect:ses_kid')?.props?.text === 'Unprotect' &&
      findByKey(expanded6.root, 'session-protect:ses_kid')?.props?.disabled === false &&
      findByKey(expanded6.root, 'session-row:ses_kid') !== undefined &&
      findByKey(expanded6.root, 'workspace-archive-children:/data/project/alpha') === undefined &&
      findByKey(expanded6.root, 'archive-all-children') === undefined,
    json({
      kid: findByKey(expanded6.root, 'session-protect:ses_kid')?.props,
      workspaceButton: findByKey(expanded6.root, 'workspace-archive-children:/data/project/alpha')?.props
    })
  );

  // --- protect: no-dialog two-click arm; first click touches only that row.
  const baselineProtect6 = render6();
  press(findByKey(baselineProtect6.root, 'session-protect:ses_plain'));
  await flush();
  const armedProtect6 = render6();
  expect(
    'no-dialog first Protect row click changes only that row version, shows `Click again: Protect`, sends 0 RPC and keeps selection/tree',
    json(changedRows6(baselineProtect6.sidebar, armedProtect6.sidebar)) === json(['session:ses_plain']) &&
      findByKey(armedProtect6.root, 'session-protect:ses_plain')?.props?.text === 'Click again: Protect' &&
      findByKey(armedProtect6.root, 'session-protect:ses_kid')?.props?.text === 'Unprotect' &&
      calls6('protect').length === 0 &&
      findByKey(armedProtect6.root, 'session-row:ses_plain')?.props?.selected === false &&
      findByKey(armedProtect6.root, 'detail-header') === undefined &&
      findByKey(armedProtect6.root, 'session-row:ses_kid') !== undefined &&
      collectText(findByKey(findByKey(armedProtect6.root, 'session-row:ses_parent'), 'session-tree-toggle')).includes('▾'),
    json({
      changed: changedRows6(baselineProtect6.sidebar, armedProtect6.sidebar),
      label: findByKey(armedProtect6.root, 'session-protect:ses_plain')?.props?.text,
      protectCalls: calls6('protect').map(call => call.input)
    })
  );
  const snapsBeforeProtectRun6 = snapshotCalls6();
  press(findByKey(armedProtect6.root, 'session-protect:ses_plain'));
  await flush();
  expect(
    'second Protect row click sends collab.state.protect {target, session}, clears the arm and refreshes once',
    json(calls6('protect').map(call => call.input)) ===
      json([{ target: 'ses_plain', session: 'ses_root' }]) &&
      snapshotCalls6() === snapsBeforeProtectRun6 + 1 &&
      findByKey(render6().root, 'session-protect:ses_plain')?.props?.text === 'Protect' &&
      toasts6.some(toast => toast.title === 'Protect done' && toast.variant === 'success'),
    json({
      calls: calls6('protect').map(call => call.input),
      snaps: snapshotCalls6() - snapsBeforeProtectRun6,
      toasts: toasts6
    })
  );

  // --- unprotect: same two-click arm, then E2E snapshot clears protected state.
  const baselineUnprotect6 = render6();
  press(findByKey(baselineUnprotect6.root, 'session-protect:ses_kid'));
  await flush();
  const armedUnprotect6 = render6();
  expect(
    'no-dialog first Unprotect row click changes only that row version, shows `Click again: Unprotect`, sends 0 RPC',
    json(changedRows6(baselineUnprotect6.sidebar, armedUnprotect6.sidebar)) === json(['session:ses_kid']) &&
      findByKey(armedUnprotect6.root, 'session-protect:ses_kid')?.props?.text === 'Click again: Unprotect' &&
      findByKey(armedUnprotect6.root, 'session-protect:ses_plain')?.props?.text === 'Protect' &&
      calls6('unprotect').length === 0 &&
      findByKey(armedUnprotect6.root, 'session-row:ses_kid')?.props?.selected === false &&
      findByKey(armedUnprotect6.root, 'session-row:ses_kid') !== undefined &&
      collectText(findByKey(findByKey(armedUnprotect6.root, 'session-row:ses_parent'), 'session-tree-toggle')).includes('▾'),
    json({
      changed: changedRows6(baselineUnprotect6.sidebar, armedUnprotect6.sidebar),
      label: findByKey(armedUnprotect6.root, 'session-protect:ses_kid')?.props?.text,
      unprotectCalls: calls6('unprotect').map(call => call.input)
    })
  );
  const snapsBeforeUnprotectRun6 = snapshotCalls6();
  press(findByKey(armedUnprotect6.root, 'session-protect:ses_kid'));
  await flush();
  const afterUnprotect6 = render6();
  const workspaceBtnAfter6 = findByKey(afterUnprotect6.root, 'workspace-archive-children:/data/project/alpha');
  const globalBtnAfter6 = findByKey(afterUnprotect6.root, 'archive-all-children');
  expect(
    'unprotect refresh clears protected/protectedDirect -> badge gone, row shows Protect, batch archive candidates restored',
    json(calls6('unprotect').map(call => call.input)) ===
      json([{ target: 'ses_kid', session: 'ses_root' }]) &&
      snapshotCalls6() === snapsBeforeUnprotectRun6 + 1 &&
      findByKey(afterUnprotect6.root, 'badge:protected') === undefined &&
      findByKey(afterUnprotect6.root, 'session-protect:ses_kid')?.props?.text === 'Protect' &&
      findByKey(afterUnprotect6.root, 'session-protect:ses_kid')?.props?.disabled === false &&
      workspaceBtnAfter6?.props?.text === 'Archive finished children (1)' &&
      globalBtnAfter6?.props?.text === 'Archive all finished children (1)' &&
      toasts6.some(toast => toast.title === 'Unprotect done' && toast.variant === 'success'),
    json({
      calls: calls6('unprotect').map(call => call.input),
      snaps: snapshotCalls6() - snapsBeforeUnprotectRun6,
      badgeGone: findByKey(afterUnprotect6.root, 'badge:protected') === undefined,
      kid: findByKey(afterUnprotect6.root, 'session-protect:ses_kid')?.props,
      workspace: workspaceBtnAfter6?.props?.text,
      global: globalBtnAfter6?.props?.text,
      toasts: toasts6
    })
  );
  press(findByKey(afterUnprotect6.root, 'session-row:ses_kid'));
  const selectedKid6 = render6();
  expect(
    'after unprotect the selected session archive button is enabled again (and protect action is available)',
    actionButton(selectedKid6.root, 'archive')?.props?.disabled === false &&
      actionButton(selectedKid6.root, 'protect')?.props?.text === 'Protect' &&
      actionButton(selectedKid6.root, 'protect')?.props?.disabled === false,
    json({
      archive: actionButton(selectedKid6.root, 'archive')?.props,
      protect: actionButton(selectedKid6.root, 'protect')?.props
    })
  );
  ctxWrap6.dispose();
}

/* ------------------------------------------------------------------ summary */

const failed = checks.filter(check => !check.ok);
console.log(`\n=== ${checks.length - failed.length}/${checks.length} checks passed`);
if (failed.length) {
  for (const check of failed) console.log(`FAIL: ${check.title}`);
  process.exit(1);
}
process.exit(0);
