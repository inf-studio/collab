/**
 * Build-time entry for the Psychoscript GUI's pure-logic bundle (`gui/lib/core.js`).
 *
 * `src/core/**` stays the single source of truth for board derivation, contract
 * badges, decision rows, graph derivation/layout and counts (shared with the
 * server, TUI and the legacy GUI). The Psychoscript sandbox cannot `require`
 * the package's TypeScript/ESM modules, so `scripts/build-gui-core.mjs` bundles
 * these pure modules into one CommonJS file with no runtime or `node:*` imports.
 *
 * Keep this list aligned with what `gui/**` consumes; the bundle is checked by
 * `test/gui-psycho.mjs` (export presence + parity against `src/core`).
 */
export { buildBoard, boardOrphans } from '../src/core/board.ts';
export {
  contractBadge,
  contractBadgeText,
  contractRows,
  contractSummary
} from '../src/core/contract-view.ts';
export {
  decisionAgeText,
  decisionHeadline,
  decisionOwnerLabel,
  decisionRowText,
  decisionSummaryLine
} from '../src/core/decision-view.ts';
export { buildGraph, GRAPH_NODE_LIMIT } from '../src/core/graph.ts';
export {
  GRAPH_BADGE_W,
  GRAPH_BOX_H,
  GRAPH_BOX_MAX_W,
  GRAPH_BOX_MIN_W,
  GRAPH_GAP,
  GRAPH_INNER_RING,
  GRAPH_LABEL_MAX,
  GRAPH_PAN_MARGIN,
  GRAPH_VIEW,
  GRAPH_ZOOM_MAX,
  GRAPH_ZOOM_MIN,
  boxWidth,
  clampPan,
  clampZoom,
  labelWidth,
  layoutGraph,
  truncateLabel,
  viewBoxAttr,
  viewBoxOf,
  zoomBy
} from '../src/core/graph-layout.ts';
export { countsOf, pendingCountOf } from '../src/core/counts.ts';
