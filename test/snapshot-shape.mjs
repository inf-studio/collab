/**
 * C2 (0.3.0): the sidebar's read-only snapshot.
 *
 *   pnpm --filter=@inf-studio/collab test     # builds dist/ first
 *
 * The sidebar must never disagree with `collab_locks` / `collab_list`, and it
 * must never move the state it displays. Both are checked here against the
 * built `dist/index.js` with **injected** readers (no host, no real
 * `~/.config/opencode/collab-*` directory):
 *
 *   1. the payload is the `collab.state.snapshot` shape (R2/RPC) and says
 *      `reachable: true` when the server answers;
 *   2. a lease renders exactly what `stateOf` renders: holders, mode, remaining
 *      TTL (floored at 0) and the FIFO queue;
 *   3. an **expired** lease reads `free` (reaped in the view, not on disk) and a
 *      free lease nobody waits for is left out — the panel lists activity, not
 *      empty records;
 *   4. a decided hand-off (`done` / `blocked` / `expired`) is not "未闭环";
 *      an open one is, with its age and its claimant;
 *   5. `{ workspace }` narrows sessions and hand-offs;
 *   6. the RPC definition is portable (`id` + one method, no events) and the
 *      0.11.x GUI entry `./gui-experimental` is the Psychoscript manifest
 *      (`gui/plugin.toml`, contract 1.22, zero-build JS bundle) — the old
 *      SolidJS `.cjs` bundle, source, tests and legacy dependency are gone;
 *   7. 0.4.2: `{ session }` adds that session's own owner-queue items (oldest
 *      first, revoked items out, nobody else's in) and names no session → the
 *      block is empty instead of a scan of every target;
 *   8. 0.4.2: the GUI panel is visible on a first visit (`opened` is an explicit
 *      "open", `list` returns the tab unless `autoOpen:false`) — the deadlock
 *      that hid the sidebar (now asserted on the Psychoscript `list` / panel
 *      state contract);
 *   9. 0.4.2: `dist/tui.js` exists, imports only host-provided modules, keeps
 *      the panel/slash names, and the package exports `./tui` with OpenTUI peers.
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

// B1 (0.9.0 review): the built server module computes the global message log /
// projection paths at import time. This suite never opens a host, but it must
// still pin them to a temp path so a future change cannot start writing the
// operator's real ~/.config files during `pnpm test`.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.COLLAB_MESSAGES_FILE = join(tmpdir(), 'collab-test-messages.jsonl');
process.env.COLLAB_DB_FILE = join(tmpdir(), 'collab-test.db');
process.env.COLLAB_CONTRACT_DIR = join(tmpdir(), 'collab-test-contract');
// 0.9.7 (`11-21-collab-decision-inbox`): the snapshot also carries the open
// decision ledger — pin it to a **fresh empty** temp dir, so the golden below
// still proves "nothing open → no key" and the suite never reads the operator's
// real `~/.config/opencode/collab-decisions/`.
process.env.COLLAB_DECISIONS_DIR = mkdtempSync(join(tmpdir(), 'collab-test-decisions-'));
// 0.11.x (Q8): protect/unprotect write `collab.json` (CONFIG_PATH read at import
// time) — pin it to a temp file so this suite never touches ~/.config.
process.env.COLLAB_CONFIG = join(mkdtempSync(join(tmpdir(), 'collab-test-config-')), 'collab.json');
process.env.COLLAB_AUDIT_FILE = join(tmpdir(), 'collab-test-audit.jsonl');

const entry = resolve(import.meta.dirname, '../dist/index.js');
const built = await import(`file://${entry}`);
const { buildSnapshot, CollabState, protectAction, readConfigProtect, setDirectProtect } = built.__internals ?? {};

const checks = [];
const expect = (title, ok, detail = '') => {
  checks.push({ title, ok: Boolean(ok) });
  console.log(`  ${ok ? '✓' : '✗'} ${title}${detail ? ` — ${detail}` : ''}`);
};

const now = 1_800_000_000_000;
const wsA = '/data/project/alpha';
const wsB = '/data/project/beta';

const sessions = [
  { id: 'ses_a1', agent: 'build', title: 'alpha worker', location: { directory: wsA }, time: { busy: 1 } },
  { id: 'ses_a2', agent: 'explore', title: 'alpha reader', location: { directory: wsA } },
  { id: 'ses_b1', agent: 'build', title: 'beta worker', location: { directory: wsB }, time: { busy: 1, idle: 2 } },
  { id: 'ses_gone', agent: 'build', title: 'archived', location: { directory: wsA }, time: { archived: 1 } },
  { id: 'ses_sub', agent: 'build', title: 'sub', parentID: 'ses_a1', location: { directory: wsA } }
];

const lease = (over = {}) => ({
  resource: 'named:test-window',
  kind: 'named',
  mode: 'exclusive',
  holder: 'ses_a1',
  holders: ['ses_a1'],
  acquiredAt: now - 60_000,
  ttlMs: 900_000,
  expiresAt: now + 840_000,
  waiters: [],
  history: [],
  ...over
});

const records = [
  // held by a listed session, with one waiter
  lease({
    waiters: [{ sid: 'ses_a2', at: now - 5_000, mode: 'exclusive' }]
  }),
  // expired 5 minutes ago: the *view* must read free (reaped in memory, never
  // written back), and the queue behind it still shows
  lease({
    resource: 'named:build',
    kind: 'build',
    holder: 'ses_b1',
    holders: ['ses_b1'],
    acquiredAt: now - 3_600_000,
    expiresAt: now - 300_000,
    waiters: [{ sid: 'ses_b1', at: now - 240_000, mode: 'exclusive' }]
  }),
  // free, nobody waiting: not worth a row
  lease({
    resource: 'named:free-noise',
    holders: [],
    holder: undefined,
    acquiredAt: 0,
    ttlMs: 0,
    expiresAt: 0
  }),
  // 0.6.0 (R3): free, one waiter whose heartbeat is 11 minutes old — still
  // listed (a read view never reaps), but flagged so "1 lease" is not read as
  // "1 holder".
  lease({
    resource: 'named:stale-window',
    holders: [],
    holder: undefined,
    acquiredAt: 0,
    ttlMs: 0,
    expiresAt: 0,
    waiters: [{ sid: 'ses_a3', at: now - 11 * 60_000, mode: 'exclusive' }]
  })
];

const broadcasts = [
  {
    bid: 'b_00000000a1',
    state: 'claimed',
    workspace: wsA,
    title: 'alpha proposal',
    from: { sid: 'ses_a2', directory: wsA },
    claim: { by: 'ses_a1', kind: 'local' },
    // 0.8.0 (`board2-graph`): a forwarded record — the chain head is `ses_head`,
    // not the hop that sent it. The snapshot must carry it (the graph's dashed
    // `origin` edge is built from the snapshot, never from the record file).
    origin: { sid: 'ses_head', directory: wsB },
    createdAt: now - 120_000
  },
  {
    bid: 'b_00000000b2',
    state: 'open',
    workspace: wsB,
    title: 'beta proposal',
    from: { sid: 'ses_b1', directory: wsB },
    // A single hop: `origin === from` is not a chain and must not be written.
    origin: { sid: 'ses_b1', directory: wsB },
    createdAt: now - 600_000
  },
  {
    bid: 'b_00000000c3',
    state: 'done',
    workspace: wsA,
    title: 'closed already',
    from: { sid: 'ses_a2', directory: wsA },
    createdAt: now - 900_000
  },
  // 0.5.0: an unresolved hand-off whose spawned session was archived (the
  // manual path can archive while the bid is still `claimed`).
  {
    bid: 'b_00000000d4',
    state: 'claimed',
    workspace: wsA,
    title: 'archived claimant',
    from: { sid: 'ses_a2', directory: wsA },
    claim: { by: 'ses_a1', kind: 'spawn' },
    archivedAt: now - 10_000,
    createdAt: now - 30_000
  }
];

// 0.6.0 (`collab_freeze`): live freezes the panel should mark. The expired one
// must be ignored by the view (an expired freeze simply stops existing).
const freezes = [
  {
    scope: 'session',
    target: 'ses_a1',
    reason: 'alpha worker 冻结：等 schema 线确认',
    by: 'ses_a2',
    at: now - 60_000,
    until: now + 600_000
  },
  {
    scope: 'workspace',
    target: wsB,
    reason: 'beta 仓暂停接管',
    by: 'ses_a1',
    at: now - 30_000,
    until: now + 300_000
  },
  {
    scope: 'bid',
    target: 'b_00000000a1',
    reason: '这一单先别改',
    by: 'ses_a1',
    at: now - 10_000,
    until: now + 120_000
  },
  {
    scope: 'session',
    target: 'ses_a2',
    reason: '已过期的冻结',
    by: 'ses_a1',
    at: now - 120_000,
    until: now - 1
  }
];

const source = {
  sessions: async input =>
    sessions.filter(session => (input?.directory ? session.location.directory === input.directory : true)),
  locks: () => records,
  handoffs: () => broadcasts,
  freezes: () => freezes,
  queue: from =>
    [
      {
        id: 'q_1_aaaa',
        target: 'ses_p1',
        from: 'ses_a1',
        at: now - 30_000,
        summary: '请复核这条提案',
        issuePath: 'docs/issues/bugs-x.md',
        bid: null,
        revokedAt: null,
        seenAt: null
      },
      {
        id: 'q_2_bbbb',
        target: 'ses_p2',
        from: 'ses_a1',
        at: now - 600_000,
        summary: '目标已经读到的那条',
        issuePath: null,
        bid: 'b_00000000a1',
        revokedAt: null,
        seenAt: now - 100_000
      },
      {
        id: 'q_3_cccc',
        target: 'ses_p1',
        from: 'ses_other',
        at: now - 1_000,
        summary: '别人的请求',
        issuePath: null,
        bid: null,
        revokedAt: null,
        seenAt: null
      },
      {
        id: 'q_4_dddd',
        target: 'ses_p1',
        from: 'ses_a1',
        at: now - 5_000,
        summary: '已撤回的那条',
        issuePath: null,
        bid: null,
        revokedAt: now - 4_000,
        seenAt: null
      }
    ].filter(item => item.from === from)
};

/* ---------------------------------------------------------------- 1. payload */

expect('C2 __internals exports buildSnapshot + CollabState', Boolean(buildSnapshot) && Boolean(CollabState));
const snapshot = await buildSnapshot(source, {}, now);
expect('C2 snapshot is reachable and stamped', snapshot.reachable === true && snapshot.at === now);
expect(
  'C2 snapshot has sessions / locks / handoffs arrays',
  Array.isArray(snapshot.sessions) && Array.isArray(snapshot.locks) && Array.isArray(snapshot.handoffs)
);
expect(
  'C2 nothing is listed as "my queue" when the caller names no session',
  Array.isArray(snapshot.queue) && snapshot.queue.length === 0,
  JSON.stringify(snapshot.queue)
);
expect(
  'C2 archived sessions are kept with archived:true (the board files them under 已归档), sub-agents keep their parent',
  snapshot.sessions.some(session => session.sid === 'ses_gone' && session.archived === true && !session.busy) &&
    snapshot.sessions.some(session => session.sid === 'ses_sub' && session.parent === 'ses_a1')
);
expect(
  'C2 busy comes from the host clock (busy > idle)',
  snapshot.sessions.find(s => s.sid === 'ses_a1')?.busy === true &&
    snapshot.sessions.find(s => s.sid === 'ses_b1')?.busy === false &&
    snapshot.sessions.find(s => s.sid === 'ses_a2')?.busy === false
);

/* ------------------------------------------------------------------ 2. leases */

const held = snapshot.locks.find(lock => lock.resource === 'named:test-window');
expect(
  'C2 held lease carries handlers, mode, remaining TTL and the queue',
  held?.holders.join(',') === 'ses_a1' &&
    held?.mode === 'exclusive' &&
    held?.expiresInMs === 840_000 &&
    held?.waiters === 1 &&
    held?.waiting.join(',') === 'ses_a2',
  JSON.stringify(held)
);
const expired = snapshot.locks.find(lock => lock.resource === 'named:build');
expect(
  'C2 an expired lease reads free with no remaining TTL (and keeps its queue)',
  expired && expired.holders.length === 0 && expired.expiresInMs === 0 && expired.waiting.join(',') === 'ses_b1',
  JSON.stringify(expired)
);
expect(
  'C2 a free lease nobody waits for is not listed',
  !snapshot.locks.some(lock => lock.resource === 'named:free-noise')
);
// 0.6.0 (R3): the waiter heartbeat is a read-only derived field — age, and a
// `[stale]` marker once it is older than the waiter TTL. The row stays.
expect(
  'C2 a queued waiter carries its heartbeat age (read-only, never reaped by the view)',
  held?.waiterAgeMs?.length === 1 && held?.waiterAgeMs[0] === 5_000 && held?.stale !== true,
  JSON.stringify({ waiterAgeMs: held?.waiterAgeMs, stale: held?.stale })
);
const staleWindow = snapshot.locks.find(lock => lock.resource === 'named:stale-window');
expect(
  'C2 a heartbeat older than the waiter TTL is flagged stale and still listed (free, 0 holders)',
  staleWindow?.holders.length === 0 &&
    staleWindow?.stale === true &&
    staleWindow?.staleWaiters?.join(',') === 'ses_a3' &&
    staleWindow?.waiterAgeMs?.[0] >= 11 * 60_000,
  JSON.stringify(staleWindow)
);

/* ------------------------------------------------- 2b. the four numbers (R4) */

// 0.6.0: one definition shared by the GUI header, the TUI sidebar and the TUI
// panel. `held` counts *holders*: the expired `named:build` lease and the free
// `named:stale-window` row are listed but hold nothing, so they must not count.
const { countsOf, pendingCountOf } = built.__internals ?? {};
expect('R4 __internals exports countsOf + pendingCountOf', Boolean(countsOf) && Boolean(pendingCountOf));
const counts = countsOf?.(snapshot) ?? {};
const mineCounts = countsOf?.(await buildSnapshot(source, { session: 'ses_a1' }, now)) ?? {};
expect(
  'R4 countsOf: held = holders>0, waiting = sum of queues, protected = owner-queue length',
  counts.held === 1 && counts.waiting === 3 && counts.protected === 0 &&
    mineCounts.held === 1 && mineCounts.waiting === 3 && mineCounts.protected === 2,
  JSON.stringify({ snapshot: counts, mine: mineCounts })
);
expect(
  'R4 countsOf tolerates an empty / absent snapshot (0 · 0 · 0, never a throw)',
  JSON.stringify(countsOf?.(undefined)) === '{"held":0,"waiting":0,"protected":0}' &&
    JSON.stringify(countsOf?.({ locks: [], queue: [] })) === '{"held":0,"waiting":0,"protected":0}',
  JSON.stringify(countsOf?.(undefined))
);
expect(
  'R4 pendingCountOf reads the host prompt queue and never throws (no API / a throwing host → 0)',
  pendingCountOf?.({ list: () => [{}, {}] }, 'ses_a1') === 2 &&
    pendingCountOf?.(undefined, 'ses_a1') === 0 &&
    pendingCountOf?.({ list: () => undefined }, 'ses_a1') === 0 &&
    pendingCountOf?.(
      {
        list: () => {
          throw new Error('host has no pending queue');
        }
      },
      'ses_a1'
    ) === 0 &&
    pendingCountOf?.({ list: () => [{}] }, '') === 0
);

/* ---------------------------------------------------------------- 3. handoffs */
expect(
  'C2 a decided hand-off is not "open"',
  !snapshot.handoffs.some(handoff => handoff.bid === 'b_00000000c3')
);
const claimed = snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000a1');
expect(
  'C2 an open hand-off carries age, requester and claimant',
  claimed?.state === 'claimed' && claimed?.ageMs === 120_000 && claimed?.from === 'ses_a2' && claimed?.claimBy === 'ses_a1',
  JSON.stringify(claimed)
);
expect(
  'C2 hand-offs are oldest first (the one waiting longest leads)',
  snapshot.handoffs[0]?.bid === 'b_00000000b2'
);
// 0.5.0: the archive marker is read-only — the row stays, the flag is added.
expect(
  'C2 an archived hand-off carries archived:true (and the row itself stays)',
  snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000d4')?.archived === true &&
    !snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000b2')?.archived,
  JSON.stringify(snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000d4'))
);
// 0.6.0 (board): the spawn relation is additive — `kind` says this record
// pulled a session in, `spawned` names it. Older records simply omit both.
expect(
  'C2 a spawn hand-off carries kind:"spawn" + spawned:<claim.by> (board ↳ relation)',
  snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000d4')?.kind === 'spawn' &&
    snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000d4')?.spawned === 'ses_a1' &&
    !snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000a1')?.kind,
  JSON.stringify(snapshot.handoffs.map(handoff => [handoff.bid, handoff.kind, handoff.spawned]))
);

// 0.8.0 (`board2-graph`): `origin` is the chain head of a forwarded hand-off.
// It is a **snapshot** field (the graph never reads the broadcast record), so
// the passthrough is asserted here on the built payload.
expect(
  'C2 a forwarded hand-off carries origin:<record.origin.sid> (graph `origin` edge)',
  snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000a1')?.origin === 'ses_head' &&
    !snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000d4')?.origin,
  JSON.stringify(snapshot.handoffs.map(handoff => [handoff.bid, handoff.origin]))
);
expect(
  'C2 an origin equal to `from` is omitted (a single hop is not a chain)',
  !snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000b2')?.origin,
  JSON.stringify(snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000b2'))
);

/* ------------------------------------------------- 4b. freeze markers (0.6.0) */

// `collab_freeze` is display-only in the snapshot: a frozen session / hand-off
// keeps its row and gains an optional marker. The expired entry is ignored, an
// ancestor's freeze reaches the sub-session, and a workspace freeze marks both
// its sessions and its hand-offs.
const frozenA1 = snapshot.sessions.find(session => session.sid === 'ses_a1')?.frozen;
const frozenSub = snapshot.sessions.find(session => session.sid === 'ses_sub')?.frozen;
expect(
  'C2 a frozen session carries frozen{scope,until,reason} and its sub-session inherits it',
  frozenA1?.scope === 'session' &&
    frozenA1?.target === 'ses_a1' &&
    frozenA1?.until === now + 600_000 &&
    frozenA1?.reason.includes('alpha worker') &&
    frozenSub?.scope === 'session' &&
    frozenSub?.target === 'ses_a1',
  JSON.stringify({ frozenA1, frozenSub })
);
expect(
  'C2 an expired freeze is not reported (it simply stops existing)',
  !snapshot.sessions.find(session => session.sid === 'ses_a2')?.frozen,
  JSON.stringify(snapshot.sessions.find(session => session.sid === 'ses_a2'))
);
expect(
  'C2 a frozen workspace marks its sessions and its hand-offs',
  snapshot.sessions.find(session => session.sid === 'ses_b1')?.frozen?.scope === 'workspace' &&
    snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000b2')?.freeze?.scope === 'workspace',
  JSON.stringify({
    session: snapshot.sessions.find(session => session.sid === 'ses_b1')?.frozen,
    handoff: snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000b2')?.freeze
  })
);
expect(
  'C2 a frozen bid marks its hand-off (and only that one)',
  snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000a1')?.freeze?.scope === 'bid' &&
    !snapshot.handoffs.find(handoff => handoff.bid === 'b_00000000d4')?.freeze,
  JSON.stringify(snapshot.handoffs.map(handoff => [handoff.bid, handoff.freeze?.scope]))
);
const noFreezeSource = { sessions: source.sessions, locks: source.locks, handoffs: source.handoffs };
const withoutFreezes = await buildSnapshot(noFreezeSource, {}, now);
expect(
  'C2 a source without a freezes reader answers no markers (older server, no crash)',
  withoutFreezes.sessions.every(session => !session.frozen) &&
    withoutFreezes.handoffs.every(handoff => !handoff.freeze)
);

/* ------------------------------------------------------- 4. workspace filter */

const onlyBeta = await buildSnapshot(source, { workspace: wsB }, now);
expect(
  'C2 { workspace } narrows sessions and hand-offs',
  onlyBeta.sessions.every(session => session.workspace === wsB) &&
    onlyBeta.handoffs.every(handoff => handoff.workspace === wsB) &&
    onlyBeta.handoffs.length === 1,
  `${onlyBeta.sessions.length} sessions / ${onlyBeta.handoffs.length} hand-offs`
);

/* ----------------------------------------------------------------- 5. queue */

const mine = await buildSnapshot(source, { session: 'ses_a1' }, now);
expect(
  'C2 { session } lists only my own owner-queue items (revoked out, oldest first)',
  mine.queue.length === 2 && mine.queue[0].queueId === 'q_2_bbbb' && mine.queue[1].queueId === 'q_1_aaaa',
  JSON.stringify(mine.queue.map(item => item.queueId))
);
expect(
  'C2 a queue row carries queueId / target / age / summary and the seen flag',
  mine.queue[0].target === 'ses_p2' &&
    mine.queue[0].ageMs === 600_000 &&
    mine.queue[0].seen === true &&
    mine.queue[0].bid === 'b_00000000a1' &&
    mine.queue[1].seen === false &&
    mine.queue[1].issuePath === 'docs/issues/bugs-x.md' &&
    mine.queue[1].ageMs === 30_000,
  JSON.stringify(mine.queue)
);
expect(
  'C2 somebody else\'s request never appears in my queue',
  mine.queue.every(item => item.target !== 'ses_p1' || item.queueId !== 'q_3_cccc')
);
const noQueue = { sessions: source.sessions, locks: source.locks, handoffs: source.handoffs };
const withoutQueueSource = await buildSnapshot(noQueue, { session: 'ses_a1' }, now);
expect(
  'C2 a source without a queue reader answers an empty queue (older host, no crash)',
  Array.isArray(withoutQueueSource.queue) && withoutQueueSource.queue.length === 0
);

/* ---------------------------------------------------------------- 6. contract */

expect(
  'C2 the RPC definition is portable: snapshot + the six write actions, no events',
  CollabState?.id === 'collab.state' &&
    Object.keys(CollabState.methods).join(',') ===
      'snapshot,escalate,freeze,unfreeze,archive,protect,unprotect' &&
    Object.keys(CollabState.events).length === 0
);
expect(
  'C2 every board action answers ActionReceipt { ok, action, target, detail }',
  ['escalate', 'freeze', 'unfreeze', 'archive', 'protect', 'unprotect'].every(name => {
    const method = CollabState?.methods?.[name] ?? {};
    return ['ok', 'action', 'target', 'detail'].every(
      key => method.output?.required?.includes(key) && Boolean(method.output?.properties?.[key])
    );
  }),
  Object.keys(CollabState?.methods ?? {}).join(',')
);
expect(
  'C2 the action inputs are whitelisted (no path/command field; `session` is the audit actor)',
  ['escalate', 'freeze', 'unfreeze', 'archive', 'protect', 'unprotect'].every(name => {
    const keys = Object.keys(CollabState?.methods?.[name]?.input?.properties ?? {});
    return keys.includes('target') && keys.includes('session') && !keys.some(key => /path|command|shell/i.test(key));
  })
);
expect(
  'C2 archive declares the optional handoff flag for record-level archive/restore (methods unchanged)',
  Boolean(CollabState?.methods?.archive?.input?.properties?.handoff) &&
    !CollabState?.methods?.archive?.input?.required?.includes('handoff') &&
    Object.keys(CollabState.methods).join(',') ===
      'snapshot,escalate,freeze,unfreeze,archive,protect,unprotect',
  JSON.stringify(CollabState?.methods?.archive?.input)
);
expect(
  'C2 protect/unprotect declare optional target/session inputs and no extra fields',
  ['protect', 'unprotect'].every(name => {
    const input = CollabState?.methods?.[name]?.input ?? {};
    return (
      JSON.stringify(Object.keys(input.properties ?? {}).sort()) ===
        JSON.stringify(['session', 'target']) &&
      !input.required?.includes('target') &&
      !input.required?.includes('session')
    );
  }),
  JSON.stringify({ protect: CollabState?.methods?.protect?.input, unprotect: CollabState?.methods?.unprotect?.input })
);

/* ------------------------------------------------- 7. protected derivation */
{
  const protSessions = [
    ...sessions,
    { id: 'ses_subchild', agent: 'build', title: 'sub child', parentID: 'ses_sub', location: { directory: wsA } },
    { id: 'ses_neighbor', agent: 'build', title: 'neighbor', parentID: 'ses_a1', location: { directory: wsA } },
    { id: 'ses_cyc1', agent: 'build', title: 'cycle 1', parentID: 'ses_cyc2', location: { directory: wsA } },
    { id: 'ses_cyc2', agent: 'build', title: 'cycle 2', parentID: 'ses_cyc1', location: { directory: wsA } }
  ];
  const protSource = {
    ...source,
    sessions: async input =>
      protSessions.filter(session => (input?.directory ? session.location.directory === input.directory : true)),
    protect: () => ['ses_sub', 'ses_cyc1']
  };
  const protSnapshot = await buildSnapshot(protSource, {}, now);
  const bySid = new Map(protSnapshot.sessions.map(session => [session.sid, session]));
  expect(
    'C2 protect list derives optional protected: self + descendant inherit, adjacent/non-protected omit the key',
    bySid.get('ses_sub')?.protected === true &&
      bySid.get('ses_subchild')?.protected === true &&
      Object.prototype.hasOwnProperty.call(bySid.get('ses_subchild'), 'protected') &&
      !('protected' in bySid.get('ses_a1')) &&
      !('protected' in bySid.get('ses_neighbor')),
    JSON.stringify(['ses_sub', 'ses_subchild', 'ses_a1', 'ses_neighbor'].map(sid => [sid, bySid.get(sid)?.protected]))
  );
  expect(
    'C2 protected derivation is cycle-safe (two-node parent cycle terminates with both marked)',
    bySid.get('ses_cyc1')?.protected === true && bySid.get('ses_cyc2')?.protected === true,
    JSON.stringify([bySid.get('ses_cyc1')?.protected, bySid.get('ses_cyc2')?.protected])
  );
  const plain = await buildSnapshot(source, {}, now);
  expect(
    'C2 a source without protect() keeps the exact previous shape (no protected key anywhere)',
    plain.sessions.every(session => !Object.prototype.hasOwnProperty.call(session, 'protected'))
  );
  const emptyProtect = await buildSnapshot({ ...source, protect: () => [] }, {}, now);
  expect(
    'C2 an empty protect list adds no protected key',
    emptyProtect.sessions.every(session => !Object.prototype.hasOwnProperty.call(session, 'protected'))
  );
  const directSource = { ...protSource, protectDirect: () => ['ses_sub'] };
  const directSnapshot = await buildSnapshot(directSource, {}, now);
  const directBySid = new Map(directSnapshot.sessions.map(session => [session.sid, session]));
  expect(
    'C2 protectDirect derives optional protectedDirect:true only for the directly listed session (children omit the key)',
    directBySid.get('ses_sub')?.protectedDirect === true &&
      directBySid.get('ses_sub')?.protected === true &&
      directBySid.get('ses_subchild')?.protectedDirect === undefined &&
      !Object.prototype.hasOwnProperty.call(directBySid.get('ses_subchild'), 'protectedDirect') &&
      directBySid.get('ses_subchild')?.protected === true &&
      !Object.prototype.hasOwnProperty.call(directBySid.get('ses_a1'), 'protectedDirect'),
    JSON.stringify(
      ['ses_sub', 'ses_subchild', 'ses_a1'].map(sid => [
        sid,
        directBySid.get(sid)?.protected,
        directBySid.get(sid)?.protectedDirect
      ])
    )
  );
  const plainDirect = await buildSnapshot(source, {}, now);
  expect(
    'C2 a source without protectDirect() keeps the previous shape (no protectedDirect key)',
    plainDirect.sessions.every(session => !Object.prototype.hasOwnProperty.call(session, 'protectedDirect'))
  );
  const optionsOnly = await buildSnapshot(
    { ...source, protect: () => ['ses_a1'], protectDirect: () => [] },
    {},
    now
  );
  const optionsOnlyA1 = optionsOnly.sessions.find(session => session.sid === 'ses_a1');
  expect(
    'C2 options-only protection marks protected but omits protectedDirect (not directly listed in collab.json)',
    optionsOnlyA1?.protected === true &&
      !Object.prototype.hasOwnProperty.call(optionsOnlyA1, 'protectedDirect'),
    JSON.stringify(optionsOnlyA1)
  );
  const snapSchema = CollabState?.methods?.snapshot?.output?.properties?.sessions?.items ?? {};
  expect(
    'C2 snapshot schema declares optional protected / protectedDirect on sessions (not in required)',
    Boolean(snapSchema.properties?.protected) &&
      !snapSchema.required?.includes('protected') &&
      Boolean(snapSchema.properties?.protectedDirect) &&
      !snapSchema.required?.includes('protectedDirect'),
    JSON.stringify({
      protected: snapSchema.properties?.protected,
      protectedDirect: snapSchema.properties?.protectedDirect,
      required: snapSchema.required
    })
  );
}
const output = CollabState?.methods?.snapshot?.output ?? {};
expect(
  'C2 the output schema declares every field the panel reads',
  ['at', 'reachable', 'sessions', 'locks', 'handoffs', 'queue'].every(
    key => output.required?.includes(key) && Boolean(output.properties?.[key])
  ) && Boolean(output.properties?.locks?.items?.properties?.waiting)
);
expect(
  'C2 the input schema accepts a session to scope the queue block',
  Boolean(CollabState?.methods?.snapshot?.input?.properties?.session) &&
    !CollabState?.methods?.snapshot?.input?.required?.includes('session'),
  JSON.stringify(CollabState?.methods?.snapshot?.input)
);
expect(
  'C2 a queue row declares queueId / target / ageMs / summary / seen',
  ['queueId', 'target', 'ageMs', 'summary', 'seen'].every(key =>
    output.properties?.queue?.items?.required?.includes(key)
  )
);
expect(
  'C2 the hand-off row declares the optional archived marker (0.5.0)',
  Boolean(output.properties?.handoffs?.items?.properties?.archived) &&
    !output.properties?.handoffs?.items?.required?.includes('archived'),
  JSON.stringify(output.properties?.handoffs?.items?.properties)
);
// 0.6.0 (board): all three new fields are optional, so an older server's answer
// stays valid and no consumer may assume they exist.
expect(
  'C2 the session/hand-off rows declare optional archived / kind / spawned (board, 0.6.0)',
  Boolean(output.properties?.sessions?.items?.properties?.archived) &&
    !output.properties?.sessions?.items?.required?.includes('archived') &&
    Boolean(output.properties?.handoffs?.items?.properties?.kind) &&
    Boolean(output.properties?.handoffs?.items?.properties?.spawned) &&
    !output.properties?.handoffs?.items?.required?.includes('kind') &&
    !output.properties?.handoffs?.items?.required?.includes('spawned'),
  JSON.stringify({
    session: output.properties?.sessions?.items?.properties?.archived,
    handoff: [
      output.properties?.handoffs?.items?.properties?.kind,
      output.properties?.handoffs?.items?.properties?.spawned
    ]
  })
);
// 0.9.7 (`11-21-collab-board-contract`): the contract block is **optional** in
// the schema too, and its four faces are optional as well — an older server
// sends none of it, and a session without a contract file has no key at all.
expect(
  'C2 the session row declares the optional 0.9.7 `contract` block and its four optional faces',
  Boolean(output.properties?.sessions?.items?.properties?.contract) &&
    !output.properties?.sessions?.items?.required?.includes('contract') &&
    ['mission', 'progress', 'todos', 'drift'].every(
      key =>
        Boolean(output.properties?.sessions?.items?.properties?.contract?.properties?.[key]) &&
        !output.properties?.sessions?.items?.properties?.contract?.required?.includes(key)
    ),
  JSON.stringify({
    contract: output.properties?.sessions?.items?.properties?.contract,
    required: output.properties?.sessions?.items?.required
  })
);
// 0.6.0 (`collab_freeze`): both markers are optional — an older server's answer
// stays valid, and a consumer must tolerate their absence.
expect(
  'C2 the session row declares optional frozen and the hand-off row optional freeze (0.6.0)',
  Boolean(output.properties?.sessions?.items?.properties?.frozen) &&
    !output.properties?.sessions?.items?.required?.includes('frozen') &&
    Boolean(output.properties?.handoffs?.items?.properties?.freeze) &&
    !output.properties?.handoffs?.items?.required?.includes('freeze'),
  JSON.stringify({
    session: output.properties?.sessions?.items?.properties?.frozen,
    handoff: output.properties?.handoffs?.items?.properties?.freeze
  })
);
expect(
  'C2 the lock row declares optional waiterAgeMs / staleWaiters / stale (0.6.0)',
  Boolean(output.properties?.locks?.items?.properties?.waiterAgeMs) &&
    Boolean(output.properties?.locks?.items?.properties?.staleWaiters) &&
    Boolean(output.properties?.locks?.items?.properties?.stale) &&
    ['waiterAgeMs', 'staleWaiters', 'stale'].every(
      key => !output.properties?.locks?.items?.required?.includes(key)
    ),
  JSON.stringify(output.properties?.locks?.items?.properties)
);

/* ------------------------------- 7b. protect/unprotect config + action ------ */

{
  const configPath = process.env.COLLAB_CONFIG;
  const writeCfg = value =>
    writeFileSync(configPath, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  const readCfg = () => JSON.parse(readFileSync(configPath, 'utf8'));
  const reachCfgProtect = () => readConfigProtect();

  expect(
    'C7 __internals exports protectAction / readConfigProtect / setDirectProtect',
    typeof protectAction === 'function' &&
      typeof readConfigProtect === 'function' &&
      typeof setDirectProtect === 'function'
  );

  rmSync(configPath, { force: true });
  const created = setDirectProtect('ses_fresh', true);
  expect(
    'C7 setDirectProtect creates a missing collab.json with a protect array',
    created.changed === true &&
      JSON.stringify(created.protect) === JSON.stringify(['ses_fresh']) &&
      JSON.stringify(readCfg()) === JSON.stringify({ protect: ['ses_fresh'] }),
    JSON.stringify(readCfg())
  );
  writeCfg('[1, 2, 3]');
  let nonObjectError = '';
  try {
    setDirectProtect('ses_a1', true);
  } catch (error) {
    nonObjectError = String(error?.message ?? error);
  }
  expect(
    'C7 a non-object JSON root is refused readably and left untouched',
    /顶层/.test(nonObjectError) && readFileSync(configPath, 'utf8') === '[1, 2, 3]',
    nonObjectError
  );

  writeCfg({ $comment: 'keep-me', aliases: { a: 'ses_a1' }, protect: ['ses_a1'], windowMs: 0 });
  expect(
    'C7 readConfigProtect returns the raw config protect list only',
    JSON.stringify(readConfigProtect()) === JSON.stringify(['ses_a1']),
    JSON.stringify(readConfigProtect())
  );
  const add = setDirectProtect('ses_a2', true);
  const afterAdd = readCfg();
  expect(
    'C7 setDirectProtect adds a sid atomically and preserves every other field',
    add.changed === true &&
      JSON.stringify(add.protect) === JSON.stringify(['ses_a1', 'ses_a2']) &&
      JSON.stringify(afterAdd.protect) === JSON.stringify(['ses_a1', 'ses_a2']) &&
      afterAdd.$comment === 'keep-me' &&
      afterAdd.aliases?.a === 'ses_a1' &&
      afterAdd.windowMs === 0,
    JSON.stringify(afterAdd)
  );
  const addAgain = setDirectProtect('ses_a2', true);
  expect(
    'C7 setDirectProtect is idempotent when the sid is already listed (no rewrite)',
    addAgain.changed === false && JSON.stringify(addAgain.protect) === JSON.stringify(['ses_a1', 'ses_a2']),
    JSON.stringify(addAgain)
  );
  const remove = setDirectProtect('ses_a2', false);
  const afterRemove = readCfg();
  expect(
    'C7 setDirectProtect removes a sid and keeps the other fields',
    remove.changed === true &&
      JSON.stringify(afterRemove.protect) === JSON.stringify(['ses_a1']) &&
      afterRemove.$comment === 'keep-me' &&
      afterRemove.aliases?.a === 'ses_a1',
    JSON.stringify(afterRemove)
  );
  const removeAgain = setDirectProtect('ses_a2', false);
  expect('C7 setDirectProtect removal is idempotent', removeAgain.changed === false, JSON.stringify(removeAgain));

  writeCfg('{ broken json');
  let badJsonError = '';
  try {
    setDirectProtect('ses_a1', true);
  } catch (error) {
    badJsonError = String(error?.message ?? error);
  }
  expect(
    'C7 malformed collab.json is refused readably, left untouched and readConfigProtect returns [] silently',
    /JSON/.test(badJsonError) &&
      readFileSync(configPath, 'utf8') === '{ broken json' &&
      JSON.stringify(readConfigProtect()) === JSON.stringify([]),
    JSON.stringify({ error: badJsonError, read: readConfigProtect() })
  );
  writeCfg({ protect: 'ses_a1' });
  let badShapeError = '';
  try {
    setDirectProtect('ses_a1', true);
  } catch (error) {
    badShapeError = String(error?.message ?? error);
  }
  expect(
    'C7 a non-array protect is refused readably, left untouched and readConfigProtect returns []',
    /不是数组/.test(badShapeError) &&
      readCfg().protect === 'ses_a1' &&
      JSON.stringify(readConfigProtect()) === JSON.stringify([]),
    badShapeError
  );

  // Core protectAction against a fake host/config.
  const protSessions = {
    ses_base: { id: 'ses_base', agent: 'build', title: 'base', location: { directory: wsA } },
    ses_child2: {
      id: 'ses_child2',
      parentID: 'ses_base',
      agent: 'explore',
      title: 'child of base',
      location: { directory: wsA }
    },
    ses_opt: { id: 'ses_opt', agent: 'build', title: 'options protected', location: { directory: wsA } },
    ses_plain: { id: 'ses_plain', agent: 'build', title: 'plain', location: { directory: wsA } }
  };
  const fakeCtx = {
    location: { directory: wsA },
    session: {
      async get({ sessionID }) {
        const info = protSessions[sessionID];
        if (!info) throw new Error(`Session not found: ${sessionID}`);
        return structuredClone(info);
      },
      async list() {
        return { data: structuredClone(Object.values(protSessions)) };
      }
    }
  };
  const fakeActions = {
    ctx: fakeCtx,
    // Simulates the merged runtime list: current file protect + option-only ses_opt.
    readConfig: () => ({ protect: [...new Set([...readConfigProtect(), 'ses_opt'])] }),
    resolveTarget: async raw => ({ sessionID: String(raw), info: protSessions[raw] }),
    resolveMode: () => ({ mode: 'queue', forced: false }),
    senderLabel: () => 'tester',
    listSessions: async () => []
  };
  writeCfg({ protect: ['ses_base'] });
  const preview = await protectAction(fakeActions, {
    target: 'ses_child2',
    enable: true,
    confirm: false
  });
  expect(
    'C7 protectAction confirm:false previews without writing',
    preview.ok === true &&
      preview.preview === true &&
      preview.action === 'protect' &&
      JSON.stringify(readCfg().protect) === JSON.stringify(['ses_base']),
    JSON.stringify(preview)
  );
  const enabled = await protectAction(fakeActions, { target: 'ses_plain', enable: true, confirm: true });
  expect(
    'C7 protectAction enable adds the sid to collab.json protect',
    enabled.ok === true &&
      enabled.action === 'protect' &&
      JSON.stringify(readCfg().protect) === JSON.stringify(['ses_base', 'ses_plain']),
    JSON.stringify({ result: enabled.detail, protect: readCfg().protect })
  );
  const disabled = await protectAction(fakeActions, { target: 'ses_plain', enable: false, confirm: true });
  expect(
    'C7 protectAction disable removes a direct-only sid with no remaining protection',
    disabled.ok === true &&
      disabled.action === 'unprotect' &&
      JSON.stringify(readCfg().protect) === JSON.stringify(['ses_base']),
    JSON.stringify(disabled.detail)
  );
  const inheritedRefusal = await protectAction(fakeActions, {
    target: 'ses_child2',
    enable: false,
    confirm: true
  });
  expect(
    'C7 protectAction refuses unprotect for a lineage-inherited session (no write)',
    inheritedRefusal.ok === false &&
      /继承/.test(inheritedRefusal.detail) &&
      /ses_base/.test(inheritedRefusal.detail) &&
      JSON.stringify(readCfg().protect) === JSON.stringify(['ses_base']),
    JSON.stringify(inheritedRefusal.detail)
  );
  const optionsRefusal = await protectAction(fakeActions, {
    target: 'ses_opt',
    enable: false,
    confirm: true
  });
  expect(
    'C7 protectAction refuses unprotect when protection comes from options.protect (no write)',
    optionsRefusal.ok === false &&
      /options/.test(optionsRefusal.detail) &&
      JSON.stringify(readCfg().protect) === JSON.stringify(['ses_base']),
    JSON.stringify(optionsRefusal.detail)
  );
  // Q8 overlap refusal: removing a direct entry must leave no effective
  // protection behind (options/built-in or an ancestor still protecting it).
  const overlapSessions = {
    ses_ovl_parent: { id: 'ses_ovl_parent', agent: 'build', title: 'overlap parent', location: { directory: wsA } },
    ses_ovl_child: {
      id: 'ses_ovl_child',
      parentID: 'ses_ovl_parent',
      agent: 'build',
      title: 'direct + ancestor',
      location: { directory: wsA }
    },
    ses_ovl_opt: { id: 'ses_ovl_opt', agent: 'build', title: 'direct + options', location: { directory: wsA } },
    ses_direct_only: { id: 'ses_direct_only', agent: 'build', title: 'direct only', location: { directory: wsA } }
  };
  const overlapCtx = options => ({
    location: { directory: wsA },
    options,
    session: {
      async get({ sessionID }) {
        const info = overlapSessions[sessionID];
        if (!info) throw new Error(`Session not found: ${sessionID}`);
        return structuredClone(info);
      },
      async list() {
        return { data: structuredClone(Object.values(overlapSessions)) };
      }
    }
  });
  const overlapActions = (options, protect) => ({
    ctx: overlapCtx(options),
    readConfig: () => ({ protect }),
    resolveTarget: async raw => ({ sessionID: String(raw), info: overlapSessions[raw] }),
    resolveMode: () => ({ mode: 'queue', forced: false }),
    senderLabel: () => 'tester',
    listSessions: async () => []
  });

  writeCfg({ protect: ['ses_ovl_parent', 'ses_ovl_child'] });
  const directPlusAncestor = await protectAction(
    overlapActions({}, reachCfgProtect()),
    { target: 'ses_ovl_child', enable: false, confirm: true }
  );
  expect(
    'C7 protectAction refuses unprotect when the direct entry is also protected by an ancestor (no write)',
    directPlusAncestor.ok === false &&
      /继承/.test(directPlusAncestor.detail) &&
      directPlusAncestor.detail.includes('ses_ovl_parent') &&
      JSON.stringify(readCfg().protect) === JSON.stringify(['ses_ovl_parent', 'ses_ovl_child']),
    JSON.stringify({ detail: directPlusAncestor.detail, protect: readCfg().protect })
  );

  writeCfg({ protect: ['ses_ovl_opt'] });
  const directPlusOptions = await protectAction(
    overlapActions({ protect: ['ses_ovl_opt'] }, ['ses_ovl_opt']),
    { target: 'ses_ovl_opt', enable: false, confirm: true }
  );
  expect(
    'C7 protectAction refuses unprotect when the direct entry is also in options.protect (no write)',
    directPlusOptions.ok === false &&
      /options/.test(directPlusOptions.detail) &&
      JSON.stringify(readCfg().protect) === JSON.stringify(['ses_ovl_opt']),
    JSON.stringify({ detail: directPlusOptions.detail, protect: readCfg().protect })
  );

  writeCfg({ protect: ['ses_direct_only'] });
  const directOnlyPreview = await protectAction(
    overlapActions({}, reachCfgProtect()),
    { target: 'ses_direct_only', enable: false, confirm: false }
  );
  const directOnlyRemoved = await protectAction(
    overlapActions({}, reachCfgProtect()),
    { target: 'ses_direct_only', enable: false, confirm: true }
  );
  expect(
    'C7 protectAction unprotect previews then removes a direct-only entry (no other protection remains)',
    directOnlyPreview.ok === true &&
      directOnlyPreview.preview === true &&
      directOnlyRemoved.ok === true &&
      directOnlyRemoved.action === 'unprotect' &&
      JSON.stringify(readCfg().protect) === JSON.stringify([]),
    JSON.stringify({
      preview: directOnlyPreview.preview,
      result: directOnlyRemoved.detail,
      protect: readCfg().protect
    })
  );
  writeCfg({ protect: ['ses_base'] });

  const idempotentUnprotect = await protectAction(fakeActions, {
    target: 'ses_plain',
    enable: false,
    confirm: true
  });
  expect(
    'C7 protectAction unprotect is an idempotent ok when the session is not protected at all',
    idempotentUnprotect.ok === true &&
      idempotentUnprotect.action === 'unprotect' &&
      /幂等/.test(idempotentUnprotect.detail) &&
      JSON.stringify(readCfg().protect) === JSON.stringify(['ses_base']),
    JSON.stringify(idempotentUnprotect.detail)
  );
  const invalidSid = await protectAction(fakeActions, { target: 'not-a-sid', enable: true, confirm: true });
  const missingSid = await protectAction(fakeActions, { target: 'ses_missing', enable: true, confirm: true });
  expect(
    'C7 protectAction rejects invalid/missing target sids readably with no write',
    invalidSid.ok === false &&
      /格式不合法/.test(invalidSid.detail) &&
      missingSid.ok === false &&
      /不存在|不可读/.test(missingSid.detail) &&
      JSON.stringify(readCfg().protect) === JSON.stringify(['ses_base']),
    JSON.stringify({ invalid: invalidSid.detail, missing: missingSid.detail })
  );
  writeCfg('{ bad again');
  const badConfigAction = await protectAction(fakeActions, { target: 'ses_plain', enable: true, confirm: true });
  expect(
    'C7 protectAction reports malformed collab.json as ok:false without overwriting it',
    badConfigAction.ok === false &&
      /JSON/.test(badConfigAction.detail) &&
      readFileSync(configPath, 'utf8') === '{ bad again',
    badConfigAction.detail
  );
  writeCfg({ protect: [] });
}

/* ------------------------------------- 7. Desktop GUI manifest (Psychoscript) */

const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8'));
expect(
  'C2 package exports ./gui-experimental manifest and ships dist + gui',
  pkg.exports?.['./gui-experimental'] === './gui/plugin.toml' &&
    pkg.files?.includes('dist') &&
    pkg.files?.includes('gui'),
  JSON.stringify(pkg.exports)
);

const manifestPath = resolve(import.meta.dirname, '../gui/plugin.toml');
const initPath = resolve(import.meta.dirname, '../gui/init.js');
expect(
  'C2 Psychoscript GUI ships gui/plugin.toml and gui/init.js',
  existsSync(manifestPath) && existsSync(initPath),
  `${manifestPath} / ${initPath}`
);
if (existsSync(manifestPath) && existsSync(initPath)) {
  const manifestSource = readFileSync(manifestPath, 'utf8');
  const initSource = readFileSync(initPath, 'utf8');
  expect(
    'C2 manifest declares id=collab, contract 1.22 and server-rpc capability',
    /^id\s*=\s*"collab"$/m.test(manifestSource) &&
      /^contract\s*=\s*"1\.22"$/m.test(manifestSource) &&
      /^entry\s*=\s*"init\.js"$/m.test(manifestSource) &&
      /capabilities\s*=\s*\[[^\]]*"server-rpc"/.test(manifestSource)
  );
  expect(
    'C2 Psychoscript GUI defines a window and lists the panel by default, autoOpen:false restores + menu only',
    initSource.includes('defineWindow') &&
      /autoOpen\s*!==\s*false/.test(initSource) &&
      /!autoOpen[\s\S]{0,200}!openList\.includes\(PANEL_ID\)/.test(initSource)
  );
  const menuBlock = /ctx\.AddMenuItem\(\{([\s\S]*?)\n\s*\}\);/.exec(initSource)?.[1] || '';
  expect(
    'C2 + menu item has no opened predicate, so it stays available in every PanelState',
    menuBlock.includes("menu: 'session.panel'") && !/\bopened\s*:/.test(menuBlock),
    menuBlock.trim().slice(0, 160)
  );
}

/* ------------------------- 7b. old SolidJS GUI bundle removed (0.11.0) ----- */

const guiEntry = resolve(import.meta.dirname, '../dist/gui-experimental.cjs');
expect('C2 legacy dist/gui-experimental.cjs is no longer built', !existsSync(guiEntry), guiEntry);
expect(
  'C2 legacy GUI sources and build config are removed',
  !existsSync(resolve(import.meta.dirname, '../src/gui.tsx')) &&
    !existsSync(resolve(import.meta.dirname, '../vite.gui.config.ts')) &&
    !existsSync(resolve(import.meta.dirname, '../test/gui-entry.mjs')) &&
    !existsSync(resolve(import.meta.dirname, '../test/gui-panel.mjs'))
);
expect(
  'C2 package scripts/deps no longer reference the legacy GUI',
  !('@opencode/plugin-legacy' in (pkg.devDependencies || {})) &&
    !/vite\.gui\.config|gui-entry\.mjs|gui-panel\.mjs/.test(String(pkg.scripts?.build || '')) &&
    !/gui-entry\.mjs|gui-panel\.mjs/.test(String(pkg.scripts?.test || ''))
);

/* ---------------------------------------------------------------- 9. TUI half */

const tuiEntry = resolve(import.meta.dirname, '../dist/tui.js');
const hasTui = existsSync(tuiEntry);
expect('C2 dist/tui.js exists', hasTui, tuiEntry);
if (hasTui) {
  const bundle = readFileSync(tuiEntry, 'utf8');
  const imported = [...bundle.matchAll(/from\s+"([^"]+)"/g)].map(match => match[1]);
  expect(
    'C2 the TUI bundle imports only modules the host provides',
    imported.length > 0 && imported.every(name => /^(@opencode\/|@opentui\/|solid-js(\/|$))/.test(name)),
    imported.join(', ')
  );
  expect(
    'C2 the TUI bundle declares the panel, the slash command and both slots',
    bundle.includes('collab.status') &&
      bundle.includes('collab.tui') &&
      bundle.includes('session.panel') &&
      bundle.includes('sidebar.content') &&
      bundle.includes('ctrl+shift+l')
  );
  expect(
    'C2 the TUI bundle has no write path (no lock/unlock/prompt call)',
    !/collab_unlock|session\.prompt|\.prompt\(/.test(bundle)
  );
  const pkg = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8'));
  expect(
    'C2 package exports ./tui and lists the OpenTUI peers',
    pkg.exports?.['./tui'] === './dist/tui.js' &&
      Boolean(pkg.peerDependencies?.['@opentui/core']) &&
      Boolean(pkg.peerDependencies?.['@opentui/solid']) &&
      Boolean(pkg.peerDependencies?.['solid-js']),
    JSON.stringify(pkg.peerDependencies)
  );
}

/* ------------------------ 10. 0.9.7: the optional `contract` block ---------- */

/*
 * R1/R5 (`11-21-collab-board-contract`): a session row may carry the contract
 * from `collab-contract/<sid>.json` — **optionally**. Three things must hold:
 *
 *   - no file → no `contract` key, and the whole snapshot is byte-for-byte the
 *     0.9.6 payload (golden below, produced by building HEAD before this task);
 *   - a file → mission / progress / todos (/ drift) derived from it;
 *   - a corrupt file → the key is omitted, one log line, no throw — and reading
 *     never creates a file the session did not have.
 *
 * The cache is proved the honest way (no internals): restore the file's old
 * mtime after changing its bytes — a cached poll keeps the old value, a real
 * mtime change picks the new one.
 */
const contractDir = process.env.COLLAB_CONTRACT_DIR;
mkdirSync(contractDir, { recursive: true });
const contractPath = sid => resolve(contractDir, `${sid}.json`);
/**
 * A fresh mtime per fixture write, so a fixture never depends on two writes
 * landing in different filesystem buckets. `stamp` pins it explicitly (the
 * "same mtime, new bytes" case the removed cache could not see).
 */
let stampCursor = now;
const nextStamp = () => new Date((stampCursor += 1_000));
const writeContractFixture = (sid, value, stamp) => {
  writeFileSync(contractPath(sid), typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  if (stamp) utimesSync(contractPath(sid), stamp, stamp);
};

const COMPAT_SESSIONS = [
  { id: 'ses_c1', agent: 'build', title: 'compat one', location: { directory: '/data/project/compat' }, time: { busy: 1 } },
  { id: 'ses_c2', agent: 'explore', title: 'compat two', location: { directory: '/data/project/compat' } }
];
const compatSource = () => ({
  sessions: async () => COMPAT_SESSIONS,
  locks: () => [
    {
      resource: 'named:compat',
      kind: 'named',
      mode: 'exclusive',
      holders: ['ses_c1'],
      waiters: [],
      waiting: [],
      acquiredAt: now - 60_000,
      ttlMs: 900_000,
      expiresAt: now + 840_000,
      history: []
    }
  ],
  handoffs: () => [
    {
      bid: 'b_compat0001',
      state: 'open',
      from: { sid: 'ses_c1' },
      createdAt: now - 30_000,
      workspace: '/data/project/compat',
      title: 'compat proposal'
    }
  ],
  queue: () => [{ id: 'q_compat01', target: 'ses_p', at: now - 10_000, summary: 'please verify', seenAt: null }],
  freezes: () => [],
  index: () => ({ available: true })
});

/** Built from HEAD (`0.9.6`) with exactly this fixture — no `contract` anywhere. */
const GOLDEN_0P9_6 =
  '{"at":1800000000000,"sessions":[{"sid":"ses_c1","title":"compat one","agent":"build","busy":true,"workspace":"/data/project/compat"},{"sid":"ses_c2","title":"compat two","agent":"explore","busy":false,"workspace":"/data/project/compat"}],"locks":[{"resource":"named:compat","kind":"named","mode":"exclusive","holders":["ses_c1"],"waiters":0,"waiting":[],"expiresInMs":840000}],"handoffs":[{"bid":"b_compat0001","state":"open","ageMs":30000,"from":"ses_c1","workspace":"/data/project/compat","title":"compat proposal"}],"queue":[{"queueId":"q_compat01","target":"ses_p","ageMs":10000,"summary":"please verify","seen":false}],"index":{"available":true},"reachable":true}';

rmSync(contractPath('ses_c1'), { force: true });
rmSync(contractPath('ses_c2'), { force: true });
{
  const snapshot = await buildSnapshot(compatSource(), { session: 'ses_c2', workspace: '/data/project/compat' }, now);
  expect(
    'C10 no contract file: the snapshot is byte-for-byte the 0.9.6 payload (no `contract` key)',
    JSON.stringify(snapshot) === GOLDEN_0P9_6,
    JSON.stringify(snapshot)
  );
  expect(
    'C10 reading a snapshot never creates a contract file (R5)',
    !existsSync(contractPath('ses_c1')) && !existsSync(contractPath('ses_c2')),
    `${existsSync(contractPath('ses_c1'))} / ${existsSync(contractPath('ses_c2'))}`
  );
}

// A real contract: mission + two milestones (one lit) + four todos.
writeContractFixture('ses_c1', {
  v: 1,
  sid: 'ses_c1',
  updatedAt: now - 1_000,
  mission: {
    oneLine: '排钟 B4 接线',
    inScope: ['排钟'],
    outOfScope: ['ws集群实施'],
    handoffTo: { ws集群实施: 'ses_edc3aaaaaaaaaaaa' },
    state: 'active',
    confirmedBy: '@human',
    confirmedAt: now - 7200_000
  },
  plan: {
    milestones: [
      { id: 'M1', title: '接线', done: true, evidence: 'commit:abc' },
      { id: 'M2', title: '双写验证', done: false },
      { id: 'M3', title: '收尾', done: false }
    ],
    lastAdvancedAt: now - 7200_000
  },
  todos: [
    { id: 'T1', kind: 'mainline', subject: '接线', status: 'open', blockingOn: 'me', since: now - 3600_000 },
    { id: 'T2', kind: 'collab', subject: '等复核', status: 'blocked', blockingOn: 'ses_x', since: now - 3600_000 },
    { id: 'T3', kind: 'mainline', subject: '收尾', status: 'suspended', since: now - 3600_000 },
    { id: 'T4', kind: 'mainline', subject: '旧', status: 'closed', since: now - 7200_000, closedAt: now - 3600_000 }
  ],
  todoSeq: 4,
  peers: [],
  turn: { count: 3, lastAt: now - 60_000, startedAt: now - 60_000, lastAdvancedAt: now - 7200_000, noAdvanceTurns: 2 }
}, nextStamp());
{
  const snapshot = await buildSnapshot(compatSource(), { session: 'ses_c2', workspace: '/data/project/compat' }, now);
  const row = snapshot.sessions.find(session => session.sid === 'ses_c1');
  const other = snapshot.sessions.find(session => session.sid === 'ses_c2');
  expect(
    'C10 a contract file adds the optional block with all four faces',
    JSON.stringify(row?.contract) ===
      JSON.stringify({
        mission: {
          oneLine: '排钟 B4 接线',
          state: 'active',
          confirmed: true,
          inScope: ['排钟'],
          outOfScope: ['ws集群实施'],
          handoffTo: { ws集群实施: 'ses_edc3aaaaaaaaaaaa' }
        },
        progress: { lit: 1, total: 3, next: 'M2「双写验证」' },
        todos: { open: 3, blocked: 1, suspended: 1, drifted: 0 }
      }),
    JSON.stringify(row?.contract)
  );
  expect(
    'C10 a session without a file still omits the key (per-session, not per-snapshot)',
    other !== undefined && !('contract' in other),
    JSON.stringify(other)
  );
}

// Drift: 6 quiet turns, last advance 11.2h ago → the `[drift]` reason + `since`.
writeContractFixture('ses_c2', {
  v: 1,
  sid: 'ses_c2',
  updatedAt: now - 1_000,
  mission: { oneLine: '排钟 B4 接线', state: 'active', confirmedBy: '@human', confirmedAt: now - 7200_000 },
  plan: { milestones: [], lastAdvancedAt: now - 11.2 * 3600_000 },
  todos: [],
  todoSeq: 0,
  peers: [],
  turn: {
    count: 9,
    lastAt: now - 60_000,
    startedAt: now - 60_000,
    lastAdvancedAt: now - 11.2 * 3600_000,
    noAdvanceTurns: 6
  }
}, nextStamp());
{
  const snapshot = await buildSnapshot(compatSource(), { session: 'ses_c2', workspace: '/data/project/compat' }, now);
  const row = snapshot.sessions.find(session => session.sid === 'ses_c2');
  const drift = row?.contract?.drift;
  expect(
    'C10 a drifted contract carries the evaluated reason and the moment it is measured from',
    drift?.drifted === true &&
      String(drift.reason).includes('连续 6 轮无主线动作') &&
      drift.since === now - 11.2 * 3600_000,
    JSON.stringify(drift)
  );
  expect(
    'C10 … and no empty `progress` / `todos` faces (缺项隐藏)',
    row?.contract?.progress === undefined && row?.contract?.todos === undefined,
    JSON.stringify(row?.contract)
  );
}

// `suspended-expired`: the injection quotes the suspension age (`已挂起 4.0d 未醒`),
// so `since` must be that same moment — not `now` (the TUI printed `drift <1m`).
writeContractFixture('ses_c2', {
  v: 1,
  sid: 'ses_c2',
  updatedAt: now - 1_000,
  mission: { oneLine: '排钟 B4 接线', state: 'active', confirmedBy: '@human', confirmedAt: now - 7200_000 },
  plan: { milestones: [], lastAdvancedAt: 0 },
  todos: [
    {
      id: 'T1',
      kind: 'mainline',
      subject: '等复核',
      status: 'suspended',
      parkedAt: now - 4 * 86_400_000,
      wakeWhen: { kind: 'time', at: now - 3 * 86_400_000 },
      since: now - 4 * 86_400_000
    }
  ],
  todoSeq: 1,
  peers: [],
  turn: { count: 2, lastAt: now - 60_000, startedAt: now - 60_000, lastAdvancedAt: 0, noAdvanceTurns: 1 }
}, nextStamp());
{
  const snapshot = await buildSnapshot(compatSource(), {}, now);
  const drift = snapshot.sessions.find(session => session.sid === 'ses_c2')?.contract?.drift;
  expect(
    'C10 a 4-day expired suspension is measured from its own age (since ≈ now − 4d), not from `now`',
    drift?.drifted === true &&
      String(drift.reason).includes('已挂起 4.0d 未醒') &&
      Math.abs(Number(drift.since) - (now - 4 * 86_400_000)) < 1000,
    JSON.stringify(drift)
  );
}

// `unresolved`: the reason text already says 未处置 — appending the marker again
// printed 「未处置 … · 未处置」 in the GUI row.
writeContractFixture('ses_c2', {
  v: 1,
  sid: 'ses_c2',
  updatedAt: now - 1_000,
  mission: { oneLine: '排钟 B4 接线', state: 'active', confirmedBy: '@human', confirmedAt: now - 7200_000 },
  plan: { milestones: [], lastAdvancedAt: now - 600_000 },
  todos: [],
  todoSeq: 0,
  peers: [],
  turn: {
    count: 5,
    lastAt: now - 60_000,
    startedAt: now - 60_000,
    lastAdvancedAt: now - 600_000,
    noAdvanceTurns: 2,
    driftAt: now - 600_000
  }
}, nextStamp());
{
  const snapshot = await buildSnapshot(compatSource(), {}, now);
  const drift = snapshot.sessions.find(session => session.sid === 'ses_c2')?.contract?.drift;
  const occurrences = String(drift?.reason ?? '').match(/未处置/g)?.length ?? 0;
  expect(
    'C10 the unresolved reminder does not repeat 未处置 (the reason already says it)',
    drift?.drifted === true && occurrences === 1 && String(drift.reason).includes('上次漂移提醒未处置'),
    JSON.stringify(drift)
  );
}

// 0.10.x: no mtime cache — a write inside the same mtime bucket is visible.
// The local filesystem's mtime granularity is ~4 ms, so `write → poll → write
// → poll` can land both writes on one stamp. The old cache then served the
// first value **until the next write** (unbounded staleness); reading every
// snapshot makes the second value visible immediately.
{
  // The **current** mtime, whatever the last fixture write stamped.
  const before = new Date(statSync(contractPath('ses_c2')).mtimeMs);
  const snapshotA = await buildSnapshot(compatSource(), {}, now);
  const first = snapshotA.sessions.find(session => session.sid === 'ses_c2')?.contract?.mission?.oneLine;
  // Same mtime, different bytes — the exact case a cache cannot see.
  writeContractFixture('ses_c2', {
    v: 1,
    sid: 'ses_c2',
    updatedAt: now - 500,
    mission: { oneLine: '改过的契约', state: 'active', confirmedBy: '@human' },
    plan: { milestones: [], lastAdvancedAt: 0 },
    todos: [],
    todoSeq: 0,
    peers: [],
    turn: { count: 1, lastAt: 1, startedAt: 1, lastAdvancedAt: 0, noAdvanceTurns: 0 }
  }, before);
  const sameStamp = (await buildSnapshot(compatSource(), {}, now)).sessions.find(session => session.sid === 'ses_c2');
  expect(
    'C10 契约不走 mtime 缓存：同一 mtime 桶内的二次写，下一次快照就读到新值',
    first === '排钟 B4 接线' && sameStamp?.contract?.mission?.oneLine === '改过的契约',
    JSON.stringify({ first, sameStamp: sameStamp?.contract?.mission?.oneLine })
  );
}

// Corrupt: one log line, the key is omitted, nothing throws.
{
  writeContractFixture('ses_c2', '{ this is not json');
  const logged = [];
  const original = console.error;
  console.error = (...args) => logged.push(args.map(value => String(value)).join(' '));
  let snapshot;
  let thrown;
  try {
    snapshot = await buildSnapshot(compatSource(), {}, now);
  } catch (error) {
    thrown = error;
  } finally {
    console.error = original;
  }
  const row = snapshot?.sessions.find(session => session.sid === 'ses_c2');
  expect(
    'C10 a corrupt contract omits the block, logs exactly one line and never throws',
    !thrown &&
      row !== undefined &&
      !('contract' in row) &&
      logged.filter(line => line.includes('ignoring unreadable contract')).length === 1,
    JSON.stringify({ thrown: thrown ? String(thrown) : null, logged })
  );
}

// 0.10.x (C2 review): a 2 s poll reads every contract file, so an unparseable
// one must not print a line twice a second (GUI + TUI poll independently). The
// log is throttled by **file + mtime**: same bytes → one line, rewrite → one
// more.
{
  writeContractFixture('ses_c2', '{ still not json', nextStamp());
  const logged = [];
  const original = console.error;
  console.error = (...args) => logged.push(args.map(value => String(value)).join(' '));
  try {
    for (let index = 0; index < 3; index += 1) await buildSnapshot(compatSource(), {}, now);
    const sameVersion = logged.filter(line => line.includes('ignoring unreadable contract')).length;
    // A rewrite moves the mtime: that is a new occurrence, so it logs again.
    writeContractFixture('ses_c2', '{ rewritten, still not json', nextStamp());
    await buildSnapshot(compatSource(), {}, now);
    const afterRewrite = logged.filter(line => line.includes('ignoring unreadable contract')).length;
    expect(
      'C2 损坏契约日志按「路径 + mtime」节流：同一版本 3 次快照只 1 条，改写后第 2 条',
      sameVersion === 1 && afterRewrite === 2,
      JSON.stringify({ sameVersion, afterRewrite, logged })
    );
  } finally {
    console.error = original;
  }
}

// Parseable but **not ours** (`v: 2`): also "no contract", but silently — an
// older / newer file is not corruption, so it must not log.
{
  writeContractFixture('ses_c2', {
    v: 2,
    sid: 'ses_c2',
    updatedAt: now - 1_000,
    mission: { oneLine: '未来版本的契约' },
    plan: { milestones: [], lastAdvancedAt: 0 },
    todos: [],
    peers: [],
    turn: { count: 1 }
  }, nextStamp());
  const logged = [];
  const original = console.error;
  console.error = (...args) => logged.push(args.map(value => String(value)).join(' '));
  let snapshot;
  let thrown;
  try {
    snapshot = await buildSnapshot(compatSource(), {}, now);
  } catch (error) {
    thrown = error;
  } finally {
    console.error = original;
  }
  const row = snapshot?.sessions.find(session => session.sid === 'ses_c2');
  expect(
    'C10 an unknown-version contract is treated as "no contract" **without** a log line (not corruption)',
    !thrown && row !== undefined && !('contract' in row) && logged.length === 0,
    JSON.stringify({ thrown: thrown ? String(thrown) : null, logged })
  );
}

// Cost with 100 sessions, no cache: every poll re-reads 100 contract files.
// 0.10.x traded the (stale-capable) mtime cache for correctness — the numbers
// below are the price, and the assertion is that a 2 s tick can afford it.
{
  const many = Array.from({ length: 100 }, (_, index) => ({
    id: `ses_perf${String(index).padStart(3, '0')}`,
    agent: 'build',
    title: `perf ${index}`,
    location: { directory: '/data/project/perf' }
  }));
  const source = () => ({
    sessions: async () => many,
    locks: () => [],
    handoffs: () => [],
    queue: () => [],
    freezes: () => [],
    index: () => ({ available: true })
  });
  const time = async (fn, runs = 1) => {
    let total = 0;
    for (let index = 0; index < runs; index += 1) {
      const started = process.hrtime.bigint();
      await fn();
      total += Number(process.hrtime.bigint() - started) / 1e6;
    }
    return total / runs;
  };
  const bare = await time(() => buildSnapshot(source(), {}, now), 5);
  for (const session of many) {
    writeContractFixture(session.id, {
      v: 1,
      sid: session.id,
      updatedAt: now - 1_000,
      mission: { oneLine: `会话 ${session.id}`, state: 'active', confirmedBy: '@human' },
      plan: { milestones: [{ id: 'M1', title: 'a', done: false }], lastAdvancedAt: 0 },
      todos: [{ id: 'T1', kind: 'mainline', subject: 'a', status: 'open', since: now - 1_000 }],
      todoSeq: 1,
      peers: [],
      turn: { count: 1, lastAt: 1, startedAt: 1, lastAdvancedAt: 0, noAdvanceTurns: 1 }
    }, nextStamp());
  }
  const cold = await time(() => buildSnapshot(source(), {}, now), 1);
  const every = await time(() => buildSnapshot(source(), {}, now), 5);
  expect(
    'C10 100 sessions 无缓存：每次轮询都读 100 个契约文件，额外耗时在 2s 轮询预算内（报数）',
    every < cold + 5 && every - bare <= 40,
    `no contracts ${bare.toFixed(2)}ms · first (100 files) ${cold.toFixed(2)}ms · every poll ${every.toFixed(2)}ms/poll (+${(every - bare).toFixed(2)}ms)`
  );

  // Leave the shared temp contract dir as we found it: a stray contract here
  // would otherwise leak into another suite's snapshot (they all point
  // `COLLAB_CONTRACT_DIR` at the same temp path).
  for (const name of readdirSync(contractDir)) {
    if (/^ses_(c1|c2|perf)/.test(name)) rmSync(resolve(contractDir, name), { force: true });
  }
}

const failed = checks.filter(check => !check.ok);
console.log(`\n=== ${checks.length - failed.length}/${checks.length} checks passed`);
if (failed.length) {
  for (const check of failed) console.log(`FAIL: ${check.title}`);
  process.exit(1);
}
process.exit(0);
