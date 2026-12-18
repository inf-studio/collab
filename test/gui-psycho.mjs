/**
 * P2 tests for the Psychoscript GUI: manifest/package wiring, the pure-core
 * bundle (`gui/lib/core.js`) and the window-level snapshot store
 * (`gui/lib/store.js`).
 *
 * Run directly (`node test/gui-psycho.mjs`) or via `pnpm test` (after build).
 * No real host, no DOM, no 2 s waits: `test/gui-psycho-harness.mjs` provides the
 * vm CommonJS loader, fake clock and fake `WindowContext`.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ROOT,
  createFakeCtx,
  createFakeClock,
  createFakeSignal,
  createLoader,
  deferred,
  emptySnapshot,
  failResponse,
  fakeSession,
  flush,
  okResponse
} from './gui-psycho-harness.mjs';

const checks = [];
const expect = (title, ok, detail = '') => {
  checks.push({ title, ok: Boolean(ok) });
  console.log(`  ${ok ? '✓' : '✗'} ${title}${detail ? ` — ${detail}` : ''}`);
};
const json = value => JSON.stringify(value);
const sameJson = (left, right) => json(left) === json(right);

/* ------------------------------------------------------------ 1. manifest + package wiring */

console.log('\n1. manifest / package wiring');
{
  const manifestPath = resolve(ROOT, 'gui/plugin.toml');
  const parsed = spawnSync(
    'python3',
    [
      '-c',
      'import json,sys,tomllib; print(json.dumps(tomllib.load(open(sys.argv[1], "rb"))))',
      manifestPath
    ],
    { encoding: 'utf8' }
  );
  expect('plugin.toml parses with python3 tomllib', parsed.status === 0, (parsed.stderr || '').trim());
  const manifest = parsed.status === 0 ? JSON.parse(parsed.stdout) : {};

  const schema = JSON.parse(
    readFileSync(resolve(ROOT, 'node_modules/@opencode/plugin/gui-experimental/plugin.schema.json'), 'utf8')
  );
  const missing = schema.required.filter(key => !(key in manifest));
  expect('manifest has every schema-required field', missing.length === 0, missing.join(', ') || schema.required.join(', '));
  const unknown = Object.keys(manifest).filter(key => !(key in schema.properties));
  expect('manifest declares only schema properties', unknown.length === 0, unknown.join(', ') || 'ok');

  const patternFails = Object.entries(schema.properties)
    .filter(([key, prop]) => typeof prop.pattern === 'string' && key in manifest)
    .filter(([key, prop]) => !new RegExp(prop.pattern).test(String(manifest[key])))
    .map(([key]) => key);
  expect('manifest string fields match the schema patterns', patternFails.length === 0, patternFails.join(', ') || 'ok');

  const capabilityEnum = schema.properties.capabilities.items.enum;
  const capabilities = Array.isArray(manifest.capabilities) ? manifest.capabilities : [];
  expect(
    'manifest requests server-rpc (and only schema capabilities)',
    capabilities.includes('server-rpc') &&
      new Set(capabilities).size === capabilities.length &&
      capabilities.every(cap => capabilityEnum.includes(cap)),
    json(capabilities)
  );
  expect(
    'manifest is id=collab, contract=1.22, entry=init.js',
    manifest.id === 'collab' && manifest.contract === '1.22' && manifest.entry === 'init.js' && schema.title.includes('1.22'),
    json({ id: manifest.id, contract: manifest.contract, entry: manifest.entry })
  );
  const initSource = readFileSync(resolve(ROOT, 'gui/init.js'), 'utf8');
  const initVersion = /PLUGIN_VERSION\s*=\s*'([^']+)'/.exec(initSource)?.[1];
  expect(
    'manifest version matches gui/init.js PLUGIN_VERSION',
    Boolean(manifest.version) && manifest.version === initVersion,
    `${manifest.version} / ${initVersion}`
  );
  expect(
    'manifest entry file exists',
    Boolean(manifest.entry) && existsSync(resolve(ROOT, 'gui', String(manifest.entry))),
    String(manifest.entry)
  );

  const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
  expect(
    'package.json ./gui-experimental exports gui/plugin.toml (no legacy .cjs)',
    pkg.exports?.['./gui-experimental'] === './gui/plugin.toml' &&
      !/gui-experimental\.cjs|vite\.gui/.test(json(pkg.exports?.['./gui-experimental'] ?? '')),
    json(pkg.exports?.['./gui-experimental'])
  );
  expect('package.json ships the gui folder', Array.isArray(pkg.files) && pkg.files.includes('gui'), json(pkg.files));
  expect(
    'package.json build regenerates gui/lib/core.js before tui/gui builds',
    /build-gui-core\.mjs/.test(String(pkg.scripts?.build || '')),
    String(pkg.scripts?.build || '')
  );
  expect(
    'package.json devDependencies target @opencode/plugin 2.6.x',
    /^\^?2\.6\./.test(String(pkg.devDependencies?.['@opencode/plugin'] || '')),
    String(pkg.devDependencies?.['@opencode/plugin'] || '')
  );
  const pkgVersion = String(pkg.version || '');
  const constantsVersion = /PLUGIN_VERSION\s*=\s*'([^']+)'/.exec(
    readFileSync(resolve(ROOT, 'src/constants.ts'), 'utf8')
  )?.[1];
  expect(
    'package.json version matches manifest/init/constants PLUGIN_VERSION',
    pkgVersion === manifest.version && pkgVersion === initVersion && pkgVersion === constantsVersion,
    JSON.stringify({ package: pkgVersion, manifest: manifest.version, init: initVersion, constants: constantsVersion })
  );
}

/* ------------------------------------------------------------ 2. core bundle + parity */

console.log('\n2. core bundle exports + parity with src/core');
const loader = createLoader();
const core = loader.fromRoot('gui/lib/core.js');
{
  const requiredFns = [
    'buildBoard',
    'boardOrphans',
    'contractBadge',
    'contractRows',
    'decisionRowText',
    'buildGraph',
    'clampPan',
    'layoutGraph',
    'viewBoxAttr',
    'viewBoxOf',
    'zoomBy',
    'countsOf',
    'pendingCountOf'
  ];
  const missingFns = requiredFns.filter(name => typeof core[name] !== 'function');
  expect('core.js exposes every required function', missingFns.length === 0, missingFns.join(', ') || requiredFns.length + ' fns');
  expect(
    'core.js exposes graph constants (GRAPH_NODE_LIMIT=8, GRAPH_VIEW 640x360, box sizes)',
    core.GRAPH_NODE_LIMIT === 8 &&
      core.GRAPH_BOX_H === 22 &&
      core.GRAPH_BOX_MIN_W === 44 &&
      core.GRAPH_BADGE_W === 12 &&
      sameJson(core.GRAPH_VIEW, { width: 640, height: 360 }),
    json({ limit: core.GRAPH_NODE_LIMIT, view: core.GRAPH_VIEW })
  );
  const coreText = readFileSync(resolve(ROOT, 'gui/lib/core.js'), 'utf8');
  expect(
    'core.js is self-contained CommonJS (no require/import/node: specifier)',
    !/\brequire\s*\(/.test(coreText) && !/\bimport\s*\(/.test(coreText) && !/["']node:/.test(coreText),
    `${coreText.length} bytes`
  );

  const NOW = 1_760_000_000_000;
  const contract = {
    mission: {
      oneLine: '排钟 B4 接线',
      state: 'active',
      confirmed: true,
      inScope: ['排钟'],
      outOfScope: ['ws集群'],
      handoffTo: { ws集群: 'ses_remote_long_id' }
    },
    progress: { lit: 2, total: 5, next: 'M3 复核' },
    todos: { open: 3, blocked: 1, suspended: 0, drifted: 0 },
    drift: { drifted: true, reason: '连续 6 轮无主线动作', since: NOW - 5 * 3_600_000 }
  };
  const snapshot = {
    at: NOW,
    reachable: true,
    actions: true,
    index: { available: true },
    sessions: [
      {
        sid: 'ses_alpha',
        title: 'Alpha 主线',
        agent: 'build',
        busy: true,
        workspace: '/data/project/alpha',
        contract
      },
      { sid: 'ses_beta', title: 'Beta 协作', agent: 'build', busy: false, workspace: '/data/project/alpha' },
      {
        sid: 'ses_child',
        title: '子会话',
        agent: 'explore',
        busy: false,
        workspace: '/data/project/alpha',
        parent: 'ses_alpha'
      },
      {
        sid: 'ses_arch',
        title: '归档会话',
        agent: 'build',
        busy: true,
        workspace: '/data/project/alpha',
        archived: true
      },
      { sid: 'ses_gamma', title: 'Gamma', agent: 'build', busy: false, workspace: '/data/project/beta' }
    ],
    locks: [
      {
        resource: 'named:build',
        kind: 'named',
        mode: 'exclusive',
        holders: ['ses_alpha'],
        waiters: 1,
        waiting: ['ses_beta'],
        expiresInMs: 120000,
        waiterAgeMs: [3000],
        staleWaiters: [],
        stale: false,
        reason: '排钟 build'
      },
      {
        resource: 'file:src/core/board.ts',
        kind: 'file',
        mode: 'shared',
        holders: ['ses_gamma'],
        waiters: 0,
        waiting: [],
        expiresInMs: 60000
      },
      {
        resource: 'file:orphan.txt',
        kind: 'file',
        mode: 'exclusive',
        holders: ['ses_unknown'],
        waiters: 0,
        waiting: [],
        expiresInMs: 1000
      }
    ],
    handoffs: [
      {
        bid: 'b_1',
        state: 'open',
        ageMs: 1000,
        from: 'ses_alpha',
        claimBy: 'ses_beta',
        workspace: '/data/project/alpha',
        title: '交接一',
        priority: 'urgent',
        origin: 'ses_gamma'
      },
      {
        bid: 'b_2',
        state: 'claimed',
        ageMs: 2000,
        from: 'ses_alpha',
        claimBy: 'ses_child',
        workspace: '/data/project/alpha',
        title: 'spawn 子会话',
        kind: 'spawn',
        spawned: 'ses_child'
      },
      { bid: 'b_3', state: 'open', ageMs: 3000, from: 'ses_gamma', workspace: '/data/project/beta', title: '跨仓交接' }
    ],
    queue: [
      {
        queueId: 'q_1',
        target: 'ses_protected',
        ageMs: 4000,
        summary: '等 protected 会话',
        seen: false,
        bid: 'b_1',
        priority: 'urgent'
      }
    ],
    decisions: {
      total: 2,
      conflicts: 1,
      oldestAgeMs: 15_120_000,
      items: [
        {
          key: 't_abc',
          id: 'D1',
          question: '要不要迁移 GUI？',
          owner: 'ses_alpha',
          at: NOW - 15_120_000,
          ageMs: 15_120_000,
          origin: 'manual'
        },
        {
          key: 'b_1',
          id: 'D2',
          question: '冲突待裁决',
          owner: 'human',
          at: NOW - 3_600_000,
          ageMs: 3_600_000,
          origin: 'conflict',
          ttlLeftMs: 72_000_000
        }
      ]
    }
  };

  const srcBoard = await import('../src/core/board.ts');
  const srcContract = await import('../src/core/contract-view.ts');
  const srcDecision = await import('../src/core/decision-view.ts');
  const srcGraph = await import('../src/core/graph.ts');
  const srcGraphLayout = await import('../src/core/graph-layout.ts');
  const srcCounts = await import('../src/core/counts.ts');

  const bundleBoard = core.buildBoard(snapshot, [], NOW, 'ses_alpha');
  const srcBoardOut = srcBoard.buildBoard(snapshot, [], NOW, 'ses_alpha');
  expect('buildBoard matches src/core on the representative fixture', sameJson(bundleBoard, srcBoardOut));
  expect(
    'boardOrphans matches src/core on the representative fixture',
    sameJson(core.boardOrphans(snapshot, bundleBoard), srcBoard.boardOrphans(snapshot, srcBoardOut))
  );

  for (const graphOptions of [
    { level: 'global', now: NOW },
    { level: 'workspace', workspace: '/data/project/alpha', now: NOW },
    { level: 'session', session: 'ses_alpha', now: NOW }
  ]) {
    const bundleGraph = core.buildGraph(snapshot, [], graphOptions);
    const srcGraphView = srcGraph.buildGraph(snapshot, [], graphOptions);
    expect(`buildGraph(${graphOptions.level}) matches src/core`, sameJson(bundleGraph, srcGraphView));
    const layoutOptions = { center: bundleGraph.nodes[0]?.id };
    const layoutJson = layout => ({
      points: [...layout.points.entries()],
      labels: [...layout.labels.entries()],
      widths: [...layout.widths.entries()],
      width: layout.width,
      height: layout.height
    });
    const bundleLayout = core.layoutGraph(bundleGraph.nodes, layoutOptions);
    const srcLayout = srcGraphLayout.layoutGraph(srcGraphView.nodes, layoutOptions);
    expect(
      `layoutGraph(${graphOptions.level}) matches src/core (positions, labels, widths)`,
      json(layoutJson(bundleLayout)) === json(layoutJson(srcLayout))
    );
  }

  const pan = { x: 120, y: -80 };
  const pointer = { x: 420, y: 130 };
  const rect = { left: 10, top: 20, width: 640, height: 360 };
  for (const [zoom, panValue] of [
    [1.6, pan],
    [0.2, pan],
    [9, { x: 9999, y: -9999 }]
  ]) {
    expect(
      `viewBoxOf(${zoom}) matches src/core`,
      sameJson(core.viewBoxOf(zoom, panValue), srcGraphLayout.viewBoxOf(zoom, panValue))
    );
    expect(
      `clampPan(${zoom}) matches src/core`,
      sameJson(core.clampPan(panValue, zoom), srcGraphLayout.clampPan(panValue, zoom))
    );
  }
  expect(
    'zoomBy matches src/core (pointer-anchored, clamped)',
    sameJson(core.zoomBy(1.4, pan, -220, pointer, rect), srcGraphLayout.zoomBy(1.4, pan, -220, pointer, rect)) &&
      sameJson(core.zoomBy(1.4, pan, 900, pointer, rect), srcGraphLayout.zoomBy(1.4, pan, 900, pointer, rect))
  );
  expect(
    'viewBoxAttr matches src/core',
    core.viewBoxAttr(core.viewBoxOf(1.6, pan)) === srcGraphLayout.viewBoxAttr(srcGraphLayout.viewBoxOf(1.6, pan))
  );

  expect(
    'contractBadge / contractRows match src/core',
    sameJson(core.contractBadge(contract), srcContract.contractBadge(contract)) &&
      sameJson(core.contractRows(contract, NOW), srcContract.contractRows(contract, NOW))
  );
  expect(
    'decisionRowText matches src/core (manual + conflict)',
    snapshot.decisions.items.every(
      row => core.decisionRowText(row) === srcDecision.decisionRowText(row)
    )
  );
  const pending = { list: sid => (sid === 'ses_alpha' ? [1, 2] : []) };
  expect(
    'countsOf / pendingCountOf match src/core',
    sameJson(core.countsOf(snapshot), srcCounts.countsOf(snapshot)) &&
      core.pendingCountOf(pending, 'ses_alpha') === srcCounts.pendingCountOf(pending, 'ses_alpha') &&
      core.pendingCountOf(undefined, 'ses_alpha') === srcCounts.pendingCountOf(undefined, 'ses_alpha')
  );
}

/* ------------------------------------------------------------ 3. snapshot store */

console.log('\n3. snapshot store (poll / single-flight / switch / errors / dispose)');
const storeModule = loader.fromRoot('gui/lib/store.js');
const { POLL_MS, RPC_ID, createSnapshotStore, describeError, sourceFor } = storeModule;
{
  expect(
    'store constants: POLL_MS=2000, RPC_ID=collab.state',
    POLL_MS === 2000 && RPC_ID === 'collab.state',
    `${POLL_MS} / ${RPC_ID}`
  );
  expect(
    'unwrapRpc accepts both the 2.6 { output } wire envelope and a direct payload',
    storeModule.unwrapRpc({ ok: true, status: 200, json: { output: { at: 5 } }, text: '' }, 'snapshot').at === 5 &&
      storeModule.unwrapRpc({ ok: true, status: 200, json: { at: 6 }, text: '' }, 'snapshot').at === 6
  );
  {
    let message = '';
    try {
      storeModule.unwrapRpc(
        failResponse(400, { _tag: 'RpcError', type: 'rpc.invalid_input', message: 'Expected object' }),
        'snapshot'
      );
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(
      'unwrapRpc surfaces a 2.6 RpcError message + HTTP status',
      /Expected object/.test(message) && /HTTP 400/.test(message),
      message
    );
  }

  const A = fakeSession('ses_alpha', { serverId: 'srv-a' });
  const B = fakeSession('ses_beta', { serverId: 'srv-b' });
  const C = fakeSession('ses_gamma', { serverId: 'srv-b' });

  /* a. initial load, 2 s cadence, single-flight, publish + signal fire */
  {
    const clock = createFakeClock();
    const pending = [];
    const ctx = createFakeCtx({
      session: A,
      list: [A, B, C],
      rpc: () => {
        const entry = deferred();
        pending.push(entry);
        return entry.promise;
      }
    });
    expect(
      'sourceFor names server + session (local when no session)',
      sourceFor(ctx.ctx).key === 'srv-a\nses_alpha' && sourceFor(ctx.ctx).server === 'srv-a' && sourceFor(ctx.ctx).session === 'ses_alpha',
      json(sourceFor(ctx.ctx))
    );
    const store = createSnapshotStore(ctx.ctx, {
      setInterval: clock.setInterval,
      clearInterval: clock.clearInterval
    });
    const version0 = store.version();
    store.start();
    expect(
      'start() loads immediately, names the routed session, schedules one timer',
      ctx.rpcCalls.length === 1 &&
        ctx.rpcCalls[0].rpcId === 'collab.state' &&
        ctx.rpcCalls[0].method === 'snapshot' &&
        json(ctx.rpcCalls[0].input) === json({ session: 'ses_alpha' }) &&
        store.polling &&
        clock.active() === 1,
      json(ctx.rpcCalls[0] || null)
    );

    clock.advance(POLL_MS);
    await flush();
    expect('a 2 s tick while a request is in flight sends nothing (single-flight)', ctx.rpcCalls.length === 1, `${ctx.rpcCalls.length} calls`);

    const snap1 = emptySnapshot({ at: 111, locks: [{ holders: ['ses_alpha'] }] });
    pending.shift().resolve(okResponse(snap1));
    await flush();
    expect(
      'success publishes data, clears error, fires the signal',
      store.state.data?.at === 111 &&
        store.state.loading === false &&
        store.state.error === undefined &&
        store.state.sourceKey === 'srv-a\nses_alpha' &&
        store.version() > version0,
      json({ at: store.state.data?.at, v: store.version(), v0: version0 })
    );

    clock.advance(POLL_MS - 1);
    await flush();
    expect('no tick before the 2 s mark', ctx.rpcCalls.length === 1, `${ctx.rpcCalls.length} calls`);
    clock.advance(1);
    await flush();
    expect('the next 2 s mark sends the next snapshot request', ctx.rpcCalls.length === 2, `${ctx.rpcCalls.length} calls`);

    const snap2 = emptySnapshot({ at: 222 });
    pending.shift().resolve(okResponse(snap2));
    await flush();
    expect('the refreshed snapshot replaces the previous data', store.state.data?.at === 222 && store.state.data?.locks.length === 0, json({ at: store.state.data?.at }));
    store.dispose();
  }

  /* b. routed session switch: adopt at once, drop late replies, reload immediately */
  {
    const clock = createFakeClock();
    const pending = [];
    const ctx = createFakeCtx({
      session: A,
      list: [A, B, C],
      rpc: () => {
        const entry = deferred();
        pending.push(entry);
        return entry.promise;
      }
    });
    const store = createSnapshotStore(ctx.ctx, {
      setInterval: clock.setInterval,
      clearInterval: clock.clearInterval
    });
    store.start();
    expect('store poll starts with the first offered session', ctx.rpcCalls.length === 1 && ctx.rpcCalls[0].input.session === 'ses_alpha', json(ctx.rpcCalls));

    ctx.setRouted(B);
    expect(
      'switching the routed session adopts the new source at once (old rows dropped, loading)',
      store.state.sourceKey === 'srv-b\nses_beta' &&
        store.state.data === undefined &&
        store.state.error === undefined &&
        store.state.loading === true,
      json({ key: store.state.sourceKey, data: Boolean(store.state.data), loading: store.state.loading })
    );
    expect(
      'while the old request is in flight no second request is sent yet',
      ctx.rpcCalls.length === 1,
      `${ctx.rpcCalls.length} calls`
    );

    pending[0].resolve(okResponse(emptySnapshot({ at: 901 })));
    await flush();
    expect(
      'the late reply for the previous source is discarded, then the new source is fetched once',
      store.state.data === undefined &&
        ctx.rpcCalls.length === 2 &&
        ctx.rpcCalls[1].input.session === 'ses_beta' &&
        store.state.loading === true,
      json(ctx.rpcCalls.map(call => call.input))
    );
    pending[1].resolve(okResponse(emptySnapshot({ at: 902 })));
    await flush();
    expect(
      'the new source snapshot is what lands (no cross-source carry-over)',
      store.state.data?.at === 902 && store.state.sourceKey === 'srv-b\nses_beta' && store.state.loading === false,
      json({ at: store.state.data?.at, key: store.state.sourceKey })
    );

    ctx.setRouted(C);
    expect(
      'switching when nothing is in flight requests the new source immediately',
      ctx.rpcCalls.length === 3 &&
        ctx.rpcCalls[2].input.session === 'ses_gamma' &&
        store.state.sourceKey === 'srv-b\nses_gamma' &&
        store.state.data === undefined,
      json(ctx.rpcCalls.map(call => call.input))
    );
    pending[2].resolve(okResponse(emptySnapshot({ at: 903 })));
    await flush();
    expect('the third source snapshot lands', store.state.data?.at === 903, String(store.state.data?.at));
    store.dispose();
  }

  /* c. failures keep the last snapshot, recover clears the error */
  {
    const clock = createFakeClock();
    const replies = [
      () => Promise.resolve(okResponse(emptySnapshot({ at: 1 }))),
      () => Promise.resolve(failResponse(503, { message: 'server busy' })),
      () => Promise.reject(new Error('connect ECONNREFUSED 127.0.0.1:1')),
      () => Promise.resolve(okResponse(emptySnapshot({ at: 3 })))
    ];
    let step = 0;
    const ctx = createFakeCtx({
      session: A,
      list: [A],
      rpc: async () => replies[Math.min(step++, replies.length - 1)]()
    });
    const store = createSnapshotStore(ctx.ctx, {
      setInterval: clock.setInterval,
      clearInterval: clock.clearInterval
    });
    store.start();
    await flush();
    expect('baseline snapshot loaded', store.state.data?.at === 1 && store.state.error === undefined, String(store.state.data?.at));

    clock.advance(POLL_MS);
    await flush();
    expect(
      'ok:false records the error (message + HTTP status) and keeps the last data',
      /server busy/.test(store.state.error ?? '') &&
        /HTTP 503/.test(store.state.error ?? '') &&
        store.state.data?.at === 1 &&
        store.state.loading === false,
      String(store.state.error)
    );

    clock.advance(POLL_MS);
    await flush();
    expect(
      'a rejected transport records the error and still keeps the last data',
      /ECONNREFUSED/.test(store.state.error ?? '') && store.state.data?.at === 1,
      String(store.state.error)
    );

    clock.advance(POLL_MS);
    await flush();
    expect(
      'recovery clears the error and publishes the fresh snapshot',
      store.state.error === undefined && store.state.data?.at === 3 && store.state.loading === false,
      json({ error: store.state.error, at: store.state.data?.at })
    );
    expect(
      'describeError caps long messages at 160 characters on one line',
      describeError(`boom\n${'x'.repeat(400)}`).length === 160 && !describeError('a\nb').includes('\n'),
      String(describeError(`boom\n${'x'.repeat(400)}`).length)
    );
    store.dispose();
  }

  /* c2. window visibility pauses/resumes the single poller */
  {
    const clock = createFakeClock();
    const visibility = createFakeSignal();
    const ctx = createFakeCtx({
      session: A,
      list: [A],
      services: {
        App: { Version: '2.6.4', Platform: 'linux', VisibilityChanged: visibility.signal }
      },
      rpc: async () => okResponse(emptySnapshot({ at: 7 }))
    });
    const store = createSnapshotStore(ctx.ctx, {
      setInterval: clock.setInterval,
      clearInterval: clock.clearInterval
    });
    store.start();
    await flush();
    const started = ctx.rpcCalls.length;
    expect(
      'visibility: the window starts visible and polls (one timer)',
      started === 1 && store.polling && clock.active() === 1,
      json({ calls: started, timers: clock.active() })
    );
    visibility.fire(false);
    expect(
      'VisibilityChanged(false) stops the poller (no timer left)',
      !store.polling && clock.active() === 0,
      json({ polling: store.polling, timers: clock.active() })
    );
    clock.advance(POLL_MS * 3);
    await flush();
    expect(
      'a hidden window sends no tick',
      ctx.rpcCalls.length === started && ctx.rpcCalls.length === started,
      `${ctx.rpcCalls.length} calls`
    );
    visibility.fire(true);
    await flush();
    expect(
      'VisibilityChanged(true) restarts the one poller and reloads immediately',
      store.polling && clock.active() === 1 && ctx.rpcCalls.length === started + 1,
      json({ polling: store.polling, timers: clock.active(), calls: ctx.rpcCalls.length })
    );
    visibility.fire(true);
    await flush();
    expect(
      'a duplicate visible event adds no second timer or request',
      store.polling && clock.active() === 1 && ctx.rpcCalls.length === started + 1,
      json({ timers: clock.active(), calls: ctx.rpcCalls.length })
    );
    clock.advance(POLL_MS);
    await flush();
    expect(
      'after resuming, the 2 s cadence continues',
      ctx.rpcCalls.length === started + 2,
      `${ctx.rpcCalls.length} calls`
    );
    store.dispose();
    expect(
      'dispose disconnects VisibilityChanged too (no listener, no timer)',
      visibility.count() === 0 && clock.active() === 0,
      json({ listeners: visibility.count(), timers: clock.active() })
    );
    visibility.fire(false);
    visibility.fire(true);
    await flush();
    expect(
      'a disposed store ignores late visibility events',
      !store.polling && clock.active() === 0,
      json({ polling: store.polling, timers: clock.active() })
    );
  }

  /* d. dispose / abort / empty session list */
  {
    const clock = createFakeClock();
    const ctx = createFakeCtx({ session: A, list: [A, B], rpc: async () => okResponse(emptySnapshot({ at: 5 })) });
    const store = createSnapshotStore(ctx.ctx, {
      setInterval: clock.setInterval,
      clearInterval: clock.clearInterval
    });
    store.start();
    await flush();
    const before = ctx.rpcCalls.length;
    expect(
      'store polls and listens for routed-session changes',
      before === 1 && store.polling && ctx.routedChanged.count() === 1 && ctx.disposing.count() === 1,
      `${before} calls, routed=${ctx.routedChanged.count()}, disposing=${ctx.disposing.count()}`
    );
    store.dispose();
    expect(
      'dispose clears the timer and disconnects every listener',
      store.disposed && !store.polling && clock.active() === 0 && ctx.routedChanged.count() === 0 && ctx.disposing.count() === 0,
      json({ polling: store.polling, timers: clock.active(), routed: ctx.routedChanged.count(), disposing: ctx.disposing.count() })
    );
    clock.advance(POLL_MS * 3);
    await flush();
    ctx.setRouted(B);
    await flush();
    expect('after dispose, ticks and routed changes send no requests', ctx.rpcCalls.length === before, `${ctx.rpcCalls.length} calls`);
    let threw = false;
    try {
      store.dispose();
    } catch {
      threw = true;
    }
    expect('dispose is idempotent', !threw);

    // task.signal abort (the Psychoscript teardown path)
    const controller = new AbortController();
    const clockAbort = createFakeClock();
    const ctxAbort = createFakeCtx({ session: A, list: [A], rpc: async () => okResponse(emptySnapshot({ at: 6 })) });
    const storeAbort = createSnapshotStore(ctxAbort.ctx, {
      setInterval: clockAbort.setInterval,
      clearInterval: clockAbort.clearInterval,
      signal: controller.signal
    });
    storeAbort.start();
    await flush();
    expect('abort-driven store starts polling', storeAbort.polling && ctxAbort.rpcCalls.length === 1);
    controller.abort();
    expect('aborting the disposal signal disposes the store', storeAbort.disposed && !storeAbort.polling && clockAbort.active() === 0);
    clockAbort.advance(POLL_MS * 2);
    await flush();
    expect('no request after abort', ctxAbort.rpcCalls.length === 1, `${ctxAbort.rpcCalls.length} calls`);

    // no sessions at all: start() is a no-op
    const clockIdle = createFakeClock();
    const ctxIdle = createFakeCtx({ session: null, list: [], rpc: async () => okResponse(emptySnapshot()) });
    const storeIdle = createSnapshotStore(ctxIdle.ctx, {
      setInterval: clockIdle.setInterval,
      clearInterval: clockIdle.clearInterval
    });
    storeIdle.start();
    await flush();
    expect(
      'with no sessions listed start() neither requests nor schedules a timer',
      ctxIdle.rpcCalls.length === 0 && !storeIdle.polling && clockIdle.active() === 0,
      `${ctxIdle.rpcCalls.length} calls`
    );
    expect(
      'sourceFor falls back to local\\n when no session is routed',
      sourceFor(ctxIdle.ctx).key === 'local\n' && sourceFor(ctxIdle.ctx).session === undefined,
      json(sourceFor(ctxIdle.ctx))
    );
    storeIdle.dispose();
  }
}

/* ------------------------------------------------------------ summary */

const failed = checks.filter(check => !check.ok);
console.log(`\n=== ${checks.length - failed.length}/${checks.length} checks passed`);
if (failed.length) {
  for (const check of failed) console.log(`FAIL: ${check.title}`);
  process.exit(1);
}
process.exit(0);
