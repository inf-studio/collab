// Relation graph for the Psychoscript GUI (OpenCode >= 2.6.x), rendered on
// `ui.canvas` (contract 1.22: declarative shapes + pointer/scroll events).
//
// The derivation is `gui/lib/core.js` (`buildGraph` → `buildGraph` from
// `src/core/graph.ts`) and the geometry/view transform is the same core bundle
// (`layoutGraph`, `zoomBy`, `clampPan`, `viewBoxOf`) — this file never
// re-implements layout or zoom math. It owns **window-local** state only,
// exactly like the legacy 0.8.x `GraphSlot`:
//
//   - `collapsed` — a set of node ids whose one-hop neighbours are folded away
//     (a 2 s poll that replaces `data` must not unfold them);
//   - `hovered` — the node under the pointer, used to brighten its edges;
//   - `zoom` / `pan` — the view (0.6×–2.5×, pan clamped to the same margins).
//
// Level follows the selection the panel owns: no selection = `global`
// (workspaces), a workspace = `workspace` (its sessions + ghost workspace
// nodes), a session = `session` (that session ±1 hop, ≤ `GRAPH_NODE_LIMIT`).
// Clicking a session node selects that session, a workspace node selects that
// workspace; the ▸/▾ badge folds one hop; hovering highlights the adjacent
// edges. The canvas has no DOM: pointer coordinates arrive as normalised
// `nx`/`ny` (and logical points in `x`/`y`), scroll as `dx`/`dy`.
//
// The canvas size follows the panel width (`canvasSizeOf(props)`): a narrow
// panel uses the full content width, a wide one subtracts the 320 px sidebar
// and the 12 px split gap; the width is clamped to 180–560 points at 16:9
// (same ratio as GRAPH_VIEW 640×360). Node labels are overlay children pinned
// in canvas points and scale with the canvas (font ≈ 9 × min(scaleX, scaleY)).
// Geometry (edges, node boxes, fold badges) is drawn as `CanvasOp`s.
'use strict';

const ui = require('@opencode/ui');
const core = require('./core.js');
const fmt = require('./format.js');

/** Default panel width when PanelProps carries no usable `width`. */
const DEFAULT_PANEL_WIDTH = 720;
/** Root horizontal padding (pad 10 left + right). */
const PANEL_PAD_X = 20;
/** Wide-layout sidebar width + split gap (`w: 320` in panel.js, `gap: 12`). */
const SIDEBAR_W = 320;
const SPLIT_GAP = 12;
/** Narrow breakpoint matching panel.js (`max-width: 640px`). */
const NARROW_MAX_WIDTH = 640;
const MIN_CANVAS_W = 180;
const MAX_CANVAS_W = 560;
/** Normalised pointer travel (in canvas shares) that turns a press into a drag. */
const DRAG_THRESHOLD = 0.02;
/** Double-click on blank canvas (two presses inside this window + radius). */
const DOUBLE_CLICK_MS = 400;
const DOUBLE_CLICK_DIST = 0.06;

/** @param {number} value @param {number} min @param {number} max */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/** @param {number} value */
function round2(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Canvas size in logical points derived from PanelProps. Wide layouts subtract
 * the sidebar and split gap; narrow/mobile layouts use the full content width.
 * @param {any} props
 * @returns {{ w: number, h: number }}
 */
function canvasSizeOf(props) {
  const raw = props && typeof props === 'object' ? Number(props.width) : NaN;
  const panelWidth = Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_PANEL_WIDTH;
  const narrow =
    Boolean(props && props.placement === 'mobile') || panelWidth <= NARROW_MAX_WIDTH;
  const contentWidth = Math.max(0, panelWidth - PANEL_PAD_X);
  const detailWidth = narrow ? contentWidth : contentWidth - SIDEBAR_W - SPLIT_GAP;
  const w = Math.round(clamp(detailWidth, MIN_CANVAS_W, MAX_CANVAS_W));
  return { w, h: Math.round((w * 9) / 16) };
}

/** @param {unknown} event @param {number} width @param {number} height @returns {{ nx: number, ny: number }} */
function normalized(event, width, height) {
  const e = event && typeof event === 'object' ? /** @type {any} */ (event) : {};
  if (
    typeof e.nx === 'number' &&
    Number.isFinite(e.nx) &&
    typeof e.ny === 'number' &&
    Number.isFinite(e.ny)
  ) {
    return { nx: clamp(e.nx, 0, 1), ny: clamp(e.ny, 0, 1) };
  }
  const fallbackW = Number(width) > 0 ? Number(width) : 1;
  const fallbackH = Number(height) > 0 ? Number(height) : 1;
  const eventWidth = Number(e.width) > 0 ? Number(e.width) : fallbackW;
  const eventHeight = Number(e.height) > 0 ? Number(e.height) : fallbackH;
  return {
    nx: clamp((Number(e.x) || 0) / eventWidth, 0, 1),
    ny: clamp((Number(e.y) || 0) / eventHeight, 0, 1)
  };
}

/**
 * Window-local graph state + renderer.
 *
 * @param {any} ctx
 * @param {{ store: any, state: any, t: (key: string, args?: Record<string, any>) => string }} deps
 */
function createGraphState(ctx, deps) {
  const { store, state, t } = deps;
  const local = ctx.CreateSignal();
  let disposed = false;

  /**
   * @typedef {object} GraphLocal
   * @property {Set<string>} collapsed
   * @property {string | null} hovered
   * @property {number} zoom
   * @property {{ x: number, y: number }} pan
   * @property {boolean} dragging
   * @property {{ nx: number, ny: number, pan: { x: number, y: number }, zoom: number, moved: boolean } | null} drag
   * @property {{ id: string, badge: boolean, nx: number, ny: number } | null} press
   * @property {{ at: number, nx: number, ny: number } | null} lastBlankClick
   */
  /** @type {GraphLocal} */
  const localState = {
    collapsed: new Set(),
    hovered: null,
    zoom: 1,
    pan: { x: 0, y: 0 },
    dragging: false,
    drag: null,
    press: null,
    lastBlankClick: null
  };

  const emit = () => {
    if (!disposed) local.Fire();
  };

  /** @param {any} session */
  function selectionOf(session) {
    if (session && session.sid) {
      return {
        level: 'session',
        workspace: String(session.workspace ?? ''),
        sid: String(session.sid)
      };
    }
    const selectedWorkspace =
      state && state.selectedWorkspace !== null && state.selectedWorkspace !== undefined
        ? String(state.selectedWorkspace)
        : null;
    const selectedSid =
      state && state.selected !== null && state.selected !== undefined ? String(state.selected) : '';
    if (selectedWorkspace !== null) {
      return { level: 'workspace', workspace: selectedWorkspace, sid: selectedSid };
    }
    if (selectedSid) return { level: 'session', workspace: '', sid: selectedSid };
    return { level: 'global', workspace: '', sid: '' };
  }

  /** One-hop fold: a node only reachable through a collapsed node disappears. */
  /** @param {{ nodes: any[], edges: any[], truncated: number }} graph @param {string} centerSid */
  function hiddenIds(graph, centerSid) {
    const folded = localState.collapsed;
    /** @type {Set<string>} */
    const gone = new Set();
    if (!folded.size) return gone;
    for (const id of [...folded].sort()) {
      for (const edge of graph.edges) {
        const other = edge.from === id ? edge.to : edge.to === id ? edge.from : undefined;
        if (!other || other === centerSid || gone.has(other)) continue;
        const kept = graph.edges.some(candidate => {
          const pair =
            candidate.from === other
              ? candidate.to
              : candidate.to === other
                ? candidate.from
                : undefined;
          return pair !== undefined && pair !== id && !folded.has(pair);
        });
        if (!kept) gone.add(other);
      }
    }
    return gone;
  }

  /** @param {any} session */
  function derive(session) {
    const data = store && store.state ? store.state.data : undefined;
    const sel = selectionOf(session);
    const graph = core.buildGraph(data, [], {
      level: sel.level,
      workspace: sel.workspace,
      session: sel.level === 'session' ? sel.sid : undefined
    });
    const centerSid = sel.level === 'session' ? sel.sid : '';
    const hidden = hiddenIds(graph, centerSid);
    const nodes = graph.nodes.filter((/** @type {any} */ node) => !hidden.has(node.id));
    const edges = graph.edges.filter((/** @type {any} */ edge) => !hidden.has(edge.from) && !hidden.has(edge.to));
    const layout = core.layoutGraph(nodes, {
      width: core.GRAPH_VIEW.width,
      height: core.GRAPH_VIEW.height,
      center: centerSid || undefined,
      label: (/** @type {any} */ node) => (node.kind === 'workspace' ? node.label || t('panel.global') : node.label)
    });
    return { data, sel, graph, hidden, nodes, edges, layout };
  }

  /** @param {any} session @param {any} [props] */
  function version(session, props) {
    const d = derive(session);
    const size = canvasSizeOf(props);
    return fmt.versionOf([
      'graph',
      d.sel.level,
      d.sel.workspace,
      d.sel.sid,
      d.graph.nodes,
      d.graph.edges,
      d.graph.truncated,
      [...d.hidden].sort(),
      [...localState.collapsed].sort(),
      localState.zoom,
      Math.round(localState.pan.x * 10) / 10,
      Math.round(localState.pan.y * 10) / 10,
      localState.hovered,
      localState.dragging,
      size.w,
      size.h,
      fmt.localeKey(ctx),
      t('panel.global')
    ]);
  }

  /* ------------------------------------------------------------ interactions */

  /** @param {string} id @param {boolean} active */
  function setHovered(id, active) {
    const target = active ? id : localState.hovered === id ? null : localState.hovered;
    if (target === localState.hovered) return;
    localState.hovered = target;
    emit();
  }

  /** Resets zoom/pan (and any in-flight gesture) to the home view. */
  function resetView() {
    localState.zoom = 1;
    localState.pan = { x: 0, y: 0 };
    localState.press = null;
    localState.drag = null;
    localState.dragging = false;
    localState.lastBlankClick = null;
    emit();
  }

  /** @param {string} id */
  function toggleCollapsed(id) {
    if (localState.collapsed.has(id)) localState.collapsed.delete(id);
    else localState.collapsed.add(id);
    emit();
  }

  /** @param {any} node */
  function pickNode(node) {
    if (!node) return;
    if (node.kind === 'workspace') {
      if (typeof state.selectWorkspace === 'function') state.selectWorkspace(node.id);
    } else if (typeof state.pickSession === 'function') {
      state.pickSession(node.id);
    }
  }

  /**
   * Builds one graph render. `view.Memo` keeps the node when neither the graph
   * data nor the local view state changed (stable row semantics).
   * @param {{ view?: any, props?: any, session?: any, deps?: any }} entry
   */
  function render(entry) {
    const v = entry ? entry.view : undefined;
    const props = entry ? entry.props : undefined;
    const session = entry ? entry.session : undefined;
    const fingerprint = version(session, props);
    const build = () => buildNode(session, props);
    return v && typeof v.Memo === 'function' ? v.Memo('graph', fingerprint, build) : build();
  }

  /** @param {any} session @param {any} [props] */
  function buildNode(session, props) {
    const d = derive(session);
    const size = canvasSizeOf(props);
    const canvasW = size.w;
    const canvasH = size.h;
    const box = core.viewBoxOf(localState.zoom, localState.pan);
    const scaleX = canvasW / box.width;
    const scaleY = canvasH / box.height;
    /** @type {Map<string, { x: number, y: number }>} */
    const points = d.layout.points;
    /** @param {string} id */
    const pointOf = id => points.get(id) || { x: core.GRAPH_VIEW.width / 2, y: core.GRAPH_VIEW.height / 2 };
    /** @param {string} id */
    const widthOf = id => d.layout.widths.get(id) ?? core.GRAPH_BOX_MIN_W;
    /** @param {string} id */
    const labelOf = id => d.layout.labels.get(id) ?? '';
    /** @param {string} id */
    const neighbours = id =>
      d.graph.edges.reduce(
        (total, edge) => total + (edge.from === id || edge.to === id ? 1 : 0),
        0
      );

    /** @param {number} nx @param {number} ny @param {{ x: number, y: number, width: number, height: number }} viewBox */
    const toGraph = (nx, ny, viewBox) => ({
      x: viewBox.x + nx * viewBox.width,
      y: viewBox.y + ny * viewBox.height
    });

    /**
     * Hit test in graph coordinates: the fold badge first (it sits inside the
     * node's right edge), then the node box itself.
     * @param {number} gx @param {number} gy
     */
    function hitTest(gx, gy) {
      for (const node of d.nodes) {
        const p = pointOf(node.id);
        const w = widthOf(node.id);
        if (Math.abs(gx - p.x) > w / 2 || Math.abs(gy - p.y) > core.GRAPH_BOX_H / 2) continue;
        if (neighbours(node.id) > 0) {
          const bx = p.x + w / 2 - core.GRAPH_BADGE_W - 2;
          const by = p.y - 5;
          if (gx >= bx && gx <= bx + 10 && gy >= by && gy <= by + 10) {
            return { id: node.id, badge: true };
          }
        }
        return { id: node.id, badge: false };
      }
      return null;
    }

    /** @param {any} event */
    function onScroll(event) {
      const e = event && typeof event === 'object' ? /** @type {any} */ (event) : {};
      let delta = Number(e.dy);
      if (!Number.isFinite(delta)) delta = Number(e.deltaY);
      if (!Number.isFinite(delta)) delta = 0;
      if (delta === 0) delta = Number(e.dx) || 0;
      if (!delta) return;
      const { nx, ny } = normalized(e, canvasW, canvasH);
      // zoomBy expects pointer/rect in the same units; a unit rect maps nx/ny
      // straight to the view fraction (pointer-anchored zoom, clamped).
      const next = core.zoomBy(
        localState.zoom,
        localState.pan,
        delta,
        { x: nx, y: ny },
        { left: 0, top: 0, width: 1, height: 1 }
      );
      if (
        next.zoom === localState.zoom &&
        next.pan.x === localState.pan.x &&
        next.pan.y === localState.pan.y
      ) {
        return;
      }
      localState.zoom = next.zoom;
      localState.pan = next.pan;
      emit();
    }

    /** @param {any} event */
    function onPointerDown(event) {
      const e = event && typeof event === 'object' ? /** @type {any} */ (event) : {};
      if (e.button !== undefined && e.button !== null && e.button !== 'left' && e.button !== 0) {
        return;
      }
      const { nx, ny } = normalized(e, canvasW, canvasH);
      const currentBox = core.viewBoxOf(localState.zoom, localState.pan);
      const g = toGraph(nx, ny, currentBox);
      const hit = hitTest(g.x, g.y);
      if (hit) {
        localState.press = { id: hit.id, badge: hit.badge, nx, ny };
        localState.drag = null;
        return;
      }
      localState.press = null;
      localState.drag = {
        nx,
        ny,
        pan: { x: localState.pan.x, y: localState.pan.y },
        zoom: localState.zoom,
        moved: false
      };
    }

    /** @param {any} event */
    function onPointerMove(event) {
      const e = event && typeof event === 'object' ? /** @type {any} */ (event) : {};
      const { nx, ny } = normalized(e, canvasW, canvasH);
      if (localState.press) {
        const moved =
          Math.abs(nx - localState.press.nx) + Math.abs(ny - localState.press.ny);
        if (moved > DRAG_THRESHOLD) localState.press = null;
        return;
      }
      if (localState.drag) {
        const drag = localState.drag;
        const dxShare = nx - drag.nx;
        const dyShare = ny - drag.ny;
        let started = false;
        if (!drag.moved) {
          if (Math.abs(dxShare) + Math.abs(dyShare) <= DRAG_THRESHOLD) return;
          drag.moved = true;
          localState.dragging = true;
          started = true;
        }
        // Client delta → view units: the graph moves with the pointer at any
        // zoom (one view unit per rendered unit scaled by the viewBox).
        const startBox = core.viewBoxOf(drag.zoom, drag.pan);
        const dxView = dxShare * startBox.width;
        const dyView = dyShare * startBox.height;
        // Dragging right moves the content right, i.e. the view left.
        const nextPan = core.clampPan(
          { x: drag.pan.x - dxView, y: drag.pan.y - dyView },
          drag.zoom
        );
        if (nextPan.x === localState.pan.x && nextPan.y === localState.pan.y) {
          if (started) emit();
          return;
        }
        localState.pan = nextPan;
        emit();
        return;
      }
      const currentBox = core.viewBoxOf(localState.zoom, localState.pan);
      const g = toGraph(nx, ny, currentBox);
      const hit = hitTest(g.x, g.y);
      const nextHover = hit ? hit.id : null;
      if (nextHover !== localState.hovered) {
        localState.hovered = nextHover;
        emit();
      }
    }

    /** @param {any} event */
    function onPointerUp(event) {
      const e = event && typeof event === 'object' ? /** @type {any} */ (event) : {};
      const { nx, ny } = normalized(e, canvasW, canvasH);
      if (localState.press) {
        const press = localState.press;
        localState.press = null;
        const currentBox = core.viewBoxOf(localState.zoom, localState.pan);
        const g = toGraph(nx, ny, currentBox);
        const hit = hitTest(g.x, g.y);
        if (hit && hit.id === press.id && hit.badge === press.badge) {
          const node = d.nodes.find(candidate => candidate.id === hit.id);
          if (!node) return;
          if (hit.badge) toggleCollapsed(node.id);
          else pickNode(node);
        }
        return;
      }
      if (localState.drag) {
        const wasDragging = localState.dragging;
        localState.drag = null;
        localState.dragging = false;
        if (wasDragging) {
          emit();
          return;
        }
        // Blank click (no movement): a second click inside the double-click
        // window resets the view to 1× / centred.
        const now = Date.now();
        const last = localState.lastBlankClick;
        if (
          last &&
          now - last.at <= DOUBLE_CLICK_MS &&
          Math.abs(nx - last.nx) <= DOUBLE_CLICK_DIST &&
          Math.abs(ny - last.ny) <= DOUBLE_CLICK_DIST
        ) {
          resetView();
          return;
        }
        localState.lastBlankClick = { at: now, nx, ny };
      }
    }

    /** @param {any} event */
    function onCanvasHover(event) {
      const e = event && typeof event === 'object' ? /** @type {any} */ (event) : {};
      if (e.entered === false && localState.hovered !== null) {
        localState.hovered = null;
        emit();
      }
    }

    /* --------------------------------------------------------------- shapes */

    /** @type {any[]} */
    const shapes = [];

    /** @param {any} edge */
    function dashOf(edge) {
      const target = d.graph.nodes.find(node => node.id === edge.to);
      if (target && target.kind === 'workspace') return [4, 3];
      if (edge.kind === 'spawn' || edge.kind === 'subagent') return [1, 3];
      if (edge.kind === 'origin') return [4, 3];
      return undefined;
    }

    for (const edge of d.edges) {
      if (!points.has(edge.from) || !points.has(edge.to)) continue;
      const from = pointOf(edge.from);
      const to = pointOf(edge.to);
      const active = localState.hovered === edge.from || localState.hovered === edge.to;
      const dash = dashOf(edge);
      /** @type {any} */
      const op = {
        kind: 'line',
        from: [round2(from.x - box.x), round2(from.y - box.y)],
        to: [round2(to.x - box.x), round2(to.y - box.y)],
        color: active ? 'accent' : 'text-weaker',
        width: active ? 2 : 1.2
      };
      if (dash) op.dash = dash;
      shapes.push(op);
    }

    /** @param {any} node */
    function isSelectedNode(node) {
      if (node.kind === 'session') return d.sel.sid === node.id;
      return d.sel.level === 'workspace' && d.sel.workspace === node.id;
    }

    /** @type {any[]} */
    const labels = [];
    for (const node of d.nodes) {
      const p = pointOf(node.id);
      const w = widthOf(node.id);
      const selected = isSelectedNode(node);
      const hovered = localState.hovered === node.id;
      const fill = selected
        ? 'surface-selected'
        : hovered
          ? 'surface-hover'
          : node.archived
            ? 'bg-weak'
            : 'surface-2';
      const stroke = selected
        ? 'accent'
        : node.frozen
          ? 'status-danger'
          : node.urgent
            ? 'status-warning'
            : 'border-base';
      shapes.push({
        kind: 'rect',
        rect: [
          round2(p.x - w / 2 - box.x),
          round2(p.y - core.GRAPH_BOX_H / 2 - box.y),
          round2(w),
          core.GRAPH_BOX_H
        ],
        radius: 4,
        fill,
        stroke,
        strokeWidth: selected ? 2 : 1
      });
      if (neighbours(node.id) > 0) {
        const bx = p.x + w / 2 - core.GRAPH_BADGE_W - 2 - box.x;
        const by = p.y - 5 - box.y;
        const collapsed = localState.collapsed.has(node.id);
        shapes.push({
          kind: 'rect',
          rect: [round2(bx), round2(by), 10, 10],
          radius: 2,
          fill: collapsed ? 'surface-selected' : 'surface-2',
          stroke: 'border-base',
          strokeWidth: 1
        });
        shapes.push({
          kind: 'polyline',
          points: collapsed
            ? [
                [round2(bx + 3.5), round2(by + 2.5)],
                [round2(bx + 7.5), round2(by + 5)],
                [round2(bx + 3.5), round2(by + 7.5)]
              ]
            : [
                [round2(bx + 2), round2(by + 3.5)],
                [round2(bx + 5), round2(by + 7.5)],
                [round2(bx + 8), round2(by + 3.5)]
              ],
          color: 'text-weak',
          width: 1
        });
      }

      // Overlay label: pinned in canvas points and scaled with the canvas.
      // Shapes and labels both live in view space (world minus box.x/box.y).
      // The old SVG drew 9px text inside the 640×360 user units, so the
      // overlay font scales by the same factor as the canvas.
      const centerPy = (p.y - box.y) * scaleY;
      const labelW = Math.max(8, (w - core.GRAPH_BADGE_W - 4) * scaleX);
      const labelCenterPx = (p.x - core.GRAPH_BADGE_W / 2 - box.x) * scaleX;
      const fontSize = Math.max(4, round2(9 * Math.min(scaleX, scaleY)));
      const labelH = Math.max(9, Math.ceil(fontSize + 4));
      const left = labelCenterPx - labelW / 2;
      const top = centerPy - labelH / 2;
      if (
        left + labelW < -8 ||
        left > canvasW + 8 ||
        top + labelH < -8 ||
        top > canvasH + 8
      ) {
        continue;
      }
      const nodeRef = node;
      labels.push(
        ui.row(
          {
            key: `graph-label:${node.id}`,
            pin: { left: round2(left), top: round2(top) },
            w: round2(labelW),
            h: labelH,
            align: 'center',
            justify: 'center',
            role: 'button',
            cursor: 'pointer',
            help:
              node.kind === 'workspace'
                ? node.label || t('panel.global')
                : node.label || node.id,
            onPress: () => pickNode(nodeRef),
            onHover: event => {
              const entered = !event || event.entered !== false;
              setHovered(nodeRef.id, entered);
            }
          },
          [
            ui.text(labelOf(node.id), {
              key: `graph-label-text:${node.id}`,
              size: fontSize,
              color: selected ? 'text-strong' : node.kind === 'workspace' ? 'text-weak' : 'text-base',
              noWrap: true,
              truncate: true
            })
          ]
        )
      );
    }

    /* ---------------------------------------------------------------- node */

    if (!d.nodes.length) {
      return ui.col({ key: 'slot-graph', gap: 4, minW: 0 }, [
        ui.text(t('graph.empty'), { key: 'graph-empty', color: 'text-weak' })
      ]);
    }

    const canvasNode = ui.canvas(
      {
        key: 'graph-canvas',
        w: canvasW,
        h: canvasH,
        // Contract 1.22: `viewBox` is the logical `[width, height]` scaled to
        // the element bounds; shapes are already translated into view space
        // (world coordinate − box.x/box.y).
        viewBox: [round2(box.width), round2(box.height)],
        shapes,
        fill: 'bg-weak',
        border: 'border-weak',
        borderWidth: 1,
        radius: 6,
        // 2.6.4 `ui.canvas` does not clip `shapes` by default; a corner-radius
        // clip keeps both shapes and overlay children inside the canvas box.
        clip: 6,
        cursor: localState.dragging ? 'grabbing' : 'default',
        label: t('graph.title'),
        onScroll,
        onPointerDown,
        onPointerMove,
        onPointerUp,
        onHover: onCanvasHover
      },
      labels
    );

    const parts = [
      ui.row(
        { key: 'graph-canvas-wrap', w: 'full', justify: 'center', align: 'center' },
        [canvasNode]
      )
    ];
    if (d.graph.truncated > 0) {
      parts.push(
        ui.badge({
          key: 'graph-more',
          text: `+${d.graph.truncated}`,
          variant: 'neutral',
          help: t('graph.truncated', { count: d.graph.truncated })
        })
      );
    }
    const atHome =
      localState.zoom === 1 && localState.pan.x === 0 && localState.pan.y === 0;
    /** @type {any[]} */
    const legendChildren = [
      ui.text(
        `${t('graph.legend', {
          max: core.GRAPH_NODE_LIMIT,
          level: t(`graph.level.${d.sel.level}`)
        })} · ${t('graph.hint')}`,
        {
          key: 'graph-legend',
          size: 11,
          color: 'text-weak',
          noWrap: true,
          truncate: true,
          grow: 1,
          minW: 0,
          help: t('graph.hint')
        }
      )
    ];
    if (!atHome) {
      legendChildren.push(
        ui.button({
          key: 'graph-reset',
          text: t('graph.reset'),
          variant: 'neutral',
          size: 'small',
          onPress: resetView
        })
      );
    }
    parts.push(
      ui.row(
        { key: 'graph-legend-row', w: 'full', gap: 6, align: 'center', minW: 0 },
        legendChildren
      )
    );
    return ui.col({ key: 'slot-graph', gap: 4, minW: 0 }, parts);
  }

  return {
    render,
    version,
    /** @param {any} session */
    levelOf: session => selectionOf(session).level,
    get zoom() {
      return localState.zoom;
    },
    get pan() {
      return { ...localState.pan };
    },
    get hovered() {
      return localState.hovered;
    },
    get collapsed() {
      return new Set(localState.collapsed);
    },
    dispose() {
      disposed = true;
    }
  };
}

module.exports = {
  DOUBLE_CLICK_DIST,
  DOUBLE_CLICK_MS,
  canvasSizeOf,
  createGraphState
};
