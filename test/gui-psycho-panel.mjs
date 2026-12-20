/**
 * P3 tests for the Psychoscript GUI: locale catalogs + i18n keys, all six
 * contribution entry points, the read-only board tree (workspace/session
 * groups, archived fold, orphans, contract block, decision inbox, detail items,
 * status lines, narrow/wide layouts), row interactions, and the stable-row
 * key/version semantics (`ui.each` + `view.Memo`).
 *
 * Run directly (`node test/gui-psycho-panel.mjs`) or via `pnpm test`.
 * No real host, no DOM: `test/gui-psycho-harness.mjs` supplies the vm loader,
 * fake UI node constructors, keyed memo view and service doubles.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ROOT,
  createFakeCtx,
  createFakeI18n,
  createFakeStore,
  createFakeUi,
  createFakeView,
  createLoader,
  emptySnapshot,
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
const clone = value => JSON.parse(JSON.stringify(value));
const NOW = 1_760_000_000_000;

/* ------------------------------------------------------------- shared loader */

const fakeUi = createFakeUi();
const pluginModule = { defineWindow: setup => ({ setup }) };
const loader = createLoader({
  modules: {
    '@opencode/plugin': pluginModule,
    '@opencode/ui': fakeUi.ui
  }
});
const panelModule = loader.fromRoot('gui/lib/panel.js');
const entriesModule = loader.fromRoot('gui/lib/entries.js');
const formatModule = loader.fromRoot('gui/lib/format.js');
const interactModule = loader.fromRoot('gui/lib/interact.js');

/* ------------------------------------------------------------------ fixture */

function baseSnapshot() {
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
  return {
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
      {
        sid: 'ses_beta',
        title: 'Beta 协作',
        agent: 'build',
        busy: false,
        workspace: '/data/project/alpha'
      },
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
      {
        sid: 'ses_gamma',
        title: 'Gamma',
        agent: 'build',
        busy: false,
        workspace: '/data/project/beta'
      },
      {
        sid: 'ses_quiet',
        title: 'Quiet',
        agent: 'build',
        busy: false,
        workspace: '/data/project/beta'
      }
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
        resource: 'named:deploy',
        kind: 'named',
        mode: 'exclusive',
        holders: ['ses_gamma'],
        waiters: 2,
        waiting: ['ses_alpha', 'ses_beta'],
        expiresInMs: 60000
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
        priority: 'urgent'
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
      {
        bid: 'b_3',
        state: 'open',
        ageMs: 3000,
        from: 'ses_gamma',
        workspace: '/data/project/beta',
        title: '跨仓交接'
      },
      {
        bid: 'b_orphan',
        state: 'open',
        ageMs: 4000,
        from: 'ses_unknown',
        workspace: '/data/project/alpha',
        title: '孤儿交接'
      }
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
}

/* --------------------------------------------------------------- tree helpers */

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
function findAll(root, predicate) {
  const out = [];
  walk(root, node => {
    if (predicate(node)) out.push(node);
  });
  return out;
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

/* ------------------------------------------------------------------ sections */

console.log('\n1. locale catalogs + i18n');
{
  const en = JSON.parse(readFileSync(resolve(ROOT, 'gui/locales/en.json'), 'utf8'));
  const zh = JSON.parse(readFileSync(resolve(ROOT, 'gui/locales/zh.json'), 'utf8'));
  const flat = catalog =>
    catalog && typeof catalog === 'object' && !Array.isArray(catalog) &&
    Object.values(catalog).every(value => typeof value === 'string' && value.length > 0);
  expect('en.json is a valid flat string catalog', flat(en));
  expect('zh.json is a valid flat string catalog', flat(zh));
  const enKeys = Object.keys(en).sort();
  const zhKeys = Object.keys(zh).sort();
  expect(
    'en and zh catalogs carry the identical key set',
    json(enKeys) === json(zhKeys),
    `${enKeys.length} keys (en=${Object.keys(en).length}, zh=${Object.keys(zh).length})`
  );
  const critical = [
    'panel.title',
    'panel.description',
    'panel.open',
    'panel.archived',
    'panel.selectedGone',
    'panel.workspaceGone',
    'panel.treeToggle',
    'panel.contract.mission',
    'decision.head',
    'decision.noSession',
    'pill.held.one',
    'pill.held.other',
    'command.open',
    'command.description',
    'header.counts',
    'header.unreachable',
    'row.jumpFailed',
    'titlebar.title',
    'probe.title',
    'probe.description',
    'graph.title',
    'action.escalate'
  ];
  const missingCritical = critical.filter(key => !(key in en) || !(key in zh));
  expect('catalogs include every legacy key family (panel/decision/pill/command/header/row/titlebar/probe/graph/action)', missingCritical.length === 0, missingCritical.join(', ') || `${critical.length} keys`);

  // Collect every key the GUI source references: literal `t('…')` / `T('…')`
  // calls plus every catalog-shaped string literal (map values such as the
  // contract labels). Plural base keys are satisfied by `<key>.one`/`.other`.
  const files = [];
  const walkDir = dir => {
    for (const name of readdirSync(dir)) {
      const full = resolve(dir, name);
      if (statSync(full).isDirectory()) walkDir(full);
      else if (full.endsWith('.js')) files.push(full);
    }
  };
  walkDir(resolve(ROOT, 'gui'));
  const used = new Set();
  for (const file of files) {
    if (file.endsWith('gui/lib/core.js')) continue;
    const source = readFileSync(file, 'utf8');
    for (const match of source.matchAll(/\bt\(\s*['"]([A-Za-z0-9_.-]+)['"]/g)) used.add(match[1]);
    for (const match of source.matchAll(
      /['"]((?:panel|decision|pill|command|header|row|titlebar|probe|graph|action)\.[A-Za-z0-9_.]+)['"]/g
    )) {
      used.add(match[1]);
    }
  }
  const missingKeys = [...used].filter(
    key =>
      !(
        (key in en && key in zh) ||
        (`${key}.one` in en && `${key}.other` in en && `${key}.one` in zh && `${key}.other` in zh)
      )
  );
  expect(
    'every key referenced by gui/**/*.js exists in en and zh (incl. plural bases)',
    used.size > 50 && missingKeys.length === 0,
    missingKeys.join(', ') || `${used.size} referenced keys`
  );

  const i18n = createFakeI18n('en');
  expect('en placeholders interpolate', i18n.t('header.counts', { held: 1, waiting: 2, protected: 3, host: 4 }) === '1 held · 2 waiting · 3 for protected · 4 host queue');
  expect(
    'en plural picks .one/.other by count',
    i18n.t('pill.held', { count: 1 }) === '1 lease' && i18n.t('pill.held', { count: 3 }) === '3 leases'
  );
  i18n.setLocale('zh');
  expect(
    'zh catalog switches copy and plural forms',
    i18n.t('panel.title') === '协作' &&
      i18n.t('panel.open') === '协作' &&
      i18n.t('command.open') === '协作' &&
      i18n.t('pill.held', { count: 3 }) === '锁 3'
  );
  i18n.setLocale('en');
  expect(
    'en panel/command open labels stay unchanged while key sets match',
    i18n.t('panel.open') === 'Open collab panel' && i18n.t('command.open') === 'Open collab panel'
  );
  i18n.setLocale('zh');
}

/* ------------------------------------------------------- 2. entries + init */

console.log('\n2. entry points (init.js setup: panel / command / menu / titlebar / slot / composer pill)');
{
  const snapshot = baseSnapshot();
  /** @type {Record<string, 'closed' | 'listed' | 'selected' | 'visible'>} */
  const layoutStates = {};
  const calls = { openPanel: [], tabOpen: [], copy: [], toasts: [], panelState: [] };
  const i18n = createFakeI18n('en');
  const services = {
    I18n: i18n.service,
    Layout: {
      OpenPanel: (panelId, options) => calls.openPanel.push({ panelId, options }),
      PanelState: (panelId, sessionId) => {
        calls.panelState.push({ panelId, sessionId });
        return layoutStates[sessionId] ?? 'closed';
      }
    },
    Toast: {
      Show: spec => calls.toasts.push(spec),
      Info: (title, description) => calls.toasts.push({ title, description, variant: 'default' }),
      Success: (title, description) => calls.toasts.push({ title, description, variant: 'success' }),
      Error: (title, description) => calls.toasts.push({ title, description, variant: 'error' })
    },
    Tabs: { Open: spec => { calls.tabOpen.push(spec); return 'tab_1'; } },
    System: { CopyText: text => calls.copy.push(text) },
    App: { Version: '2.6.4', Platform: 'linux' },
    Dialog: {
      ConfirmAsync: async () => false,
      PromptAsync: async () => null
    }
  };
  const session = fakeSession('ses_alpha', { serverId: 'srv-a', directory: '/data/project/alpha' });
  const host = createFakeCtx({
    session,
    list: [session],
    services,
    rpc: async () => okResponse(snapshot)
  });
  loader.fromRoot('gui/init.js').setup(host.ctx);
  await flush();
  const reg = kind => host.registrations.find(item => item.kind === kind)?.spec;
  const kinds = host.registrations.map(item => item.kind).sort();
  expect(
    'setup registers all six contribution kinds once',
    json(kinds) === json(['command', 'composer-pill', 'menu-item', 'panel', 'slot', 'titlebar-item']),
    json(kinds)
  );
  expect(
    'setup starts the single window store (one snapshot RPC, routed session named)',
    host.rpcCalls.length === 1 && host.rpcCalls[0].method === 'snapshot' && host.rpcCalls[0].input.session === 'ses_alpha',
    json(host.rpcCalls)
  );

  {
    const panel = reg('panel');
    expect(
      'panel: id=main, i18n title/description, lock icon, fallback, mobile menu view',
      panel.id === 'main' &&
        panel.title === 'Collab' &&
        panel.description === 'Cross-session collaboration board' &&
        panel.icon === 'lock' &&
        panel.fallback === true &&
        panel.mobile?.kind === 'menu' &&
        panel.mobile?.title === 'Collab' &&
        panel.mobile?.icon === 'lock',
      json({ id: panel.id, title: panel.title, mobile: panel.mobile })
    );
    const tabs = panel.list('ses_alpha', []);
    expect(
      'panel.list auto-opens one main tab when autoOpen is default',
      Array.isArray(tabs) && tabs.length === 1 && tabs[0].instance === 'main' && tabs[0].title === 'Collab' && tabs[0].icon === 'lock',
      json(tabs)
    );
    expect(
      'panel.list returns [] with autoOpen:false until the tab is open',
      (() => {
        const optOut = createFakeCtx({ session, list: [session], services, options: { autoOpen: false }, rpc: async () => okResponse(snapshot) });
        loader.fromRoot('gui/init.js').setup(optOut.ctx);
        const optPanel = optOut.registrations.find(item => item.kind === 'panel').spec;
        const closed = optPanel.list('ses_alpha', []);
        const opened = optPanel.list('ses_alpha', ['main']);
        optOut.dispose();
        return closed.length === 0 && opened.length === 1;
      })()
    );
  }

  {
    const command = reg('command');
    expect(
      'command: id=open, mod+shift+l, /collab, navigation, group, description',
      command.id === 'open' &&
        command.bind === 'mod+shift+l' &&
        command.slash?.name === 'collab' &&
        command.section === 'navigation' &&
        command.group === 'Collab' &&
        command.title === 'Open collab panel' &&
        command.description === 'Read-only: leases, open hand-offs, and the owner queue',
      json({ id: command.id, bind: command.bind, slash: command.slash, title: command.title })
    );
    expect('command.enabled follows the routed session (true now)', command.enabled() === true);
    calls.openPanel.length = 0;
    command.run();
    expect(
      'command.run opens the main panel instance for the routed session',
      calls.openPanel.length === 1 &&
        calls.openPanel[0].panelId === 'main' &&
        json(calls.openPanel[0].options) === json({ instance: 'main' }),
      json(calls.openPanel)
    );
  }

  {
    const menu = reg('menu-item');
    expect(
      'menu item: session.panel, id=open, title/icon from i18n',
      menu.menu === 'session.panel' && menu.id === 'open' && menu.title === 'Open collab panel' && menu.icon === 'lock',
      json({ menu: menu.menu, id: menu.id, title: menu.title })
    );
    layoutStates.ses_a = 'selected';
    layoutStates.ses_b = 'visible';
    layoutStates.ses_c = 'listed';
    layoutStates.ses_d = 'closed';
    expect(
      'menu item has no opened predicate, so the host keeps it in the + menu in every PanelState',
      typeof menu.opened !== 'function' &&
        !('opened' in menu) &&
        ['ses_a', 'ses_b', 'ses_c', 'ses_d'].every(
          sid => menu.opened === undefined || menu.opened(sid) === false
        ),
      json({ opened: typeof menu.opened, keys: Object.keys(menu) })
    );
    calls.openPanel.length = 0;
    for (const sid of ['ses_a', 'ses_b', 'ses_c', 'ses_d']) menu.run(sid);
    const stateCalls = calls.openPanel.slice();
    expect(
      'menu.run calls Layout.OpenPanel in every PanelState (already open => focus existing panel)',
      stateCalls.length === 4 &&
        stateCalls.every(
          (call, index) =>
            call.panelId === 'main' &&
            json(call.options) === json({ sessionId: ['ses_a', 'ses_b', 'ses_c', 'ses_d'][index], instance: 'main' })
        ),
      json(stateCalls)
    );
    calls.openPanel.length = 0;
    menu.run('ses_beta');
    expect(
      'menu.run(sid) opens/focuses the panel for that session in every state (no toggle/close)',
      calls.openPanel.length === 1 &&
        calls.openPanel[0].panelId === 'main' &&
        json(calls.openPanel[0].options) === json({ sessionId: 'ses_beta', instance: 'main' }),
      json(calls.openPanel)
    );
    calls.openPanel.length = 0;
    menu.run(undefined);
    expect(
      'menu.run(undefined) falls back to the routed session (instance only)',
      calls.openPanel.length === 1 && json(calls.openPanel[0].options) === json({ instance: 'main' }),
      json(calls.openPanel)
    );
  }

  {
    const zhI18n = createFakeI18n('zh');
    const zhHost = createFakeCtx({
      session,
      list: [session],
      services: { ...services, I18n: zhI18n.service },
      rpc: async () => okResponse(snapshot)
    });
    loader.fromRoot('gui/init.js').setup(zhHost.ctx);
    await flush();
    const zhMenu = zhHost.registrations.find(item => item.kind === 'menu-item')?.spec;
    const zhCommand = zhHost.registrations.find(item => item.kind === 'command')?.spec;
    expect(
      'zh locale + menu and command titles are both 协作',
      zhMenu?.title === '协作' && zhCommand?.title === '协作',
      json({ menu: zhMenu?.title, command: zhCommand?.title })
    );
    zhHost.dispose();
  }

  {
    const titlebar = reg('titlebar-item');
    expect('titlebar: id=status, icon lock', titlebar.id === 'status' && titlebar.icon === undefined);
    const view = titlebar.show();
    const expectedCount = snapshot.locks.length + snapshot.handoffs.length + snapshot.queue.length;
    expect(
      'titlebar.show after a snapshot reads `collab N` with locks+handoffs+queue',
      view.label === `collab ${expectedCount}` && view.title === 'Collab status — open the panel' && view.icon === 'lock',
      json(view)
    );
    calls.openPanel.length = 0;
    titlebar.run();
    expect('titlebar.run opens the panel when a session is routed', calls.openPanel.length === 1 && calls.openPanel[0].panelId === 'main');
  }

  {
    const slot = reg('slot');
    expect(
      'session.header slot: id=header, at=session.header, order=20, render fn',
      slot.id === 'header' && slot.at === 'session.header' && slot.order === 20 && typeof slot.render === 'function',
      json({ id: slot.id, at: slot.at, order: slot.order })
    );
    const view = createFakeView();
    const node = slot.render(view, { sessionId: 'ses_alpha', directory: '/data/project/alpha' });
    const text = node?.props?.text ?? '';
    expect(
      'header counts: three numbers + honest n/a for host queue when the host has no pending API',
      text === '4 held · 3 waiting · 1 for protected · n/a host queue',
      text
    );
    calls.openPanel.length = 0;
    press(node);
    expect(
      'header counts click opens the panel for its session',
      calls.openPanel.length === 1 &&
        calls.openPanel[0].panelId === 'main' &&
        json(calls.openPanel[0].options) === json({ sessionId: 'ses_alpha', instance: 'main' }),
      json(calls.openPanel)
    );
    i18n.setLocale('zh');
    const zhNode = slot.render(createFakeView(), { sessionId: 'ses_alpha' });
    expect(
      'header counts switch to zh copy through I18n',
      zhNode?.props?.text === '持有 4 · 排队 3 · 待受保护 1 · 宿主排队 n/a',
      zhNode?.props?.text
    );
    i18n.setLocale('en');
  }

  {
    const pill = reg('composer-pill');
    expect('composer pill: id=collab, order=20', pill.id === 'collab' && pill.order === 20);
    const alpha = pill.show({ sessionId: 'ses_alpha', directory: '/data/project/alpha' });
    expect(
      'composer pill: held + waiting label/rows/tone for alpha (position 1)',
      alpha &&
        alpha.icon === 'lock' &&
        alpha.tone === 'warning' &&
        alpha.label === '1 lease · 1 waiting' &&
        alpha.title === 'Collaboration leases' &&
        alpha.rows?.length === 2 &&
        alpha.rows[0].id === 'held:named:build' &&
        alpha.rows[0].tone === 'success' &&
        alpha.rows[0].detail === 'left 2m' &&
        alpha.rows[1].id === 'waiting:named:deploy' &&
        alpha.rows[1].tone === 'warning' &&
        alpha.rows[1].detail === 'queue #1',
      json(alpha)
    );
    const beta = pill.show({ sessionId: 'ses_beta', directory: '/data/project/alpha' });
    expect(
      'composer pill: beta waits on two leases (#1 build, #2 deploy) → warning tone, both rows',
      beta &&
        beta.tone === 'warning' &&
        beta.label === '2 waiting' &&
        beta.rows?.length === 2 &&
        beta.rows[0].id === 'waiting:named:build' &&
        beta.rows[0].detail === 'queue #1' &&
        beta.rows[1].id === 'waiting:named:deploy' &&
        beta.rows[1].detail === 'queue #2' &&
        beta.rows[1].tone === 'danger',
      json(beta)
    );
    const gamma = pill.show({ sessionId: 'ses_gamma', directory: '/data/project/beta' });
    expect(
      'composer pill: gamma holds two leases → success tone',
      gamma && gamma.tone === 'success' && gamma.label === '2 leases' && gamma.rows?.length === 2,
      json(gamma)
    );
    const quiet = pill.show({ sessionId: 'ses_quiet', directory: '/data/project/beta' });
    expect('composer pill hides when the session holds/waits on nothing', quiet === undefined, json(quiet));
  }

  // No-session host: command/titlebar/menu probe toast + enabled false; header
  // slot renders nothing before data; titlebar reads `collab` until data lands.
  {
    calls.toasts.length = 0;
    calls.openPanel.length = 0;
    const emptyHost = createFakeCtx({
      session: null,
      list: [],
      services,
      rpc: async () => okResponse(emptySnapshot())
    });
    loader.fromRoot('gui/init.js').setup(emptyHost.ctx);
    await flush();
    const command = emptyHost.registrations.find(item => item.kind === 'command').spec;
    const titlebar = emptyHost.registrations.find(item => item.kind === 'titlebar-item').spec;
    const slot = emptyHost.registrations.find(item => item.kind === 'slot').spec;
    expect('no routed session: command.enabled() is false', command.enabled() === false);
    expect('no session listed: store polls nothing', emptyHost.rpcCalls.length === 0, `${emptyHost.rpcCalls.length} calls`);
    expect('no snapshot: titlebar reads `collab` (never `collab 0`)', titlebar.show().label === 'collab', json(titlebar.show()));
    expect('no snapshot and no error: header slot renders null', slot.render(createFakeView(), { sessionId: '' }) === null);
    command.run();
    titlebar.run();
    expect(
      'command/titlebar with no routed session show the probe toast (both)',
      calls.toasts.length === 2 &&
        calls.toasts.every(
          toast =>
            toast.title === 'Collab GUI loaded' &&
            /plugin v0\.11\.2-rc\.2 ·/.test(toast.description) &&
            /id=collab/.test(toast.description) &&
            /panel=collab:main/.test(toast.description) &&
            /app=2\.6\.4\(linux\)/.test(toast.description) &&
            /server=this computer/.test(toast.description)
        ) &&
        calls.openPanel.length === 0,
      json(calls.toasts[0])
    );
    emptyHost.dispose();
  }

  // Error state in header: `collab: n/a`, still clickable.
  {
    const store = createFakeStore({ loading: false, error: 'server busy', data: undefined, at: 0 });
    const ctx = createFakeCtx({ session, list: [session], services });
    const node = entriesModule.headerCountsNode(createFakeView(), { sessionId: 'ses_alpha' }, { ctx: ctx.ctx, store, t: i18n.t, version: '0.11.2-rc.2', panelId: 'main' });
    calls.openPanel.length = 0;
    press(node);
    expect(
      'header counts on error read `collab: n/a` and still open the panel',
      node?.props?.text === 'collab: n/a' &&
        calls.openPanel.length === 1 &&
        calls.openPanel[0].options?.sessionId === 'ses_alpha' &&
        calls.openPanel[0].options?.instance === 'main',
      json({ text: node?.props?.text, opened: calls.openPanel })
    );
    const okStore = createFakeStore({ loading: false, data: undefined, at: 0 });
    expect(
      'header counts with neither data nor error render nothing',
      entriesModule.headerCountsNode(createFakeView(), { sessionId: 'ses_alpha' }, { ctx: ctx.ctx, store: okStore, t: i18n.t }) === null
    );
  }

  // Host pending: absent → null / n/a; pending object with list → real count.
  {
    const store = createFakeStore({ loading: false, data: snapshot, at: NOW });
    const noPendingCtx = createFakeCtx({ session, list: [session], services });
    expect(
      'hostPendingCount returns null when the routed session has no pending object (honest n/a)',
      entriesModule.hostPendingCount(noPendingCtx.ctx, 'ses_alpha') === null
    );
    const pendingCtx = createFakeCtx({
      session: fakeSession('ses_alpha', {
        serverId: 'srv-a',
        directory: '/data/project/alpha',
        server: { data: { session: { pending: { list: sid => (sid === 'ses_alpha' ? [{}, {}] : []) } } } }
      }),
      list: [session],
      services
    });
    expect(
      'hostPendingCount reads a pending object with list() and returns its length',
      entriesModule.hostPendingCount(pendingCtx.ctx, 'ses_alpha') === 2
    );
    const withPending = entriesModule.headerCountsNode(
      createFakeView(),
      { sessionId: 'ses_alpha' },
      { ctx: pendingCtx.ctx, store, t: i18n.t, version: '0.11.2-rc.2', panelId: 'main' }
    );
    expect(
      'header counts show the numeric host queue when the pending API exists',
      withPending?.props?.text === '4 held · 3 waiting · 1 for protected · 2 host queue',
      withPending?.props?.text
    );
    const emptyPendingCtx = createFakeCtx({
      session: fakeSession('ses_alpha', {
        serverId: 'srv-a',
        directory: '/data/project/alpha',
        server: { data: { session: { pending: { list: () => [] } } } }
      }),
      list: [session],
      services
    });
    expect(
      'an empty pending list is a real 0, not n/a',
      entriesModule.hostPendingCount(emptyPendingCtx.ctx, 'ses_alpha') === 0
    );
    const emptyNode = entriesModule.headerCountsNode(
      createFakeView(),
      { sessionId: 'ses_alpha' },
      { ctx: emptyPendingCtx.ctx, store, t: i18n.t, version: '0.11.2-rc.2', panelId: 'main' }
    );
    expect(
      'header counts show 0 when the pending list is present but empty',
      emptyNode?.props?.text === '4 held · 3 waiting · 1 for protected · 0 host queue',
      emptyNode?.props?.text
    );
  }

  // titlebarView pure: no data → collab; data → collab N.
  {
    const store = createFakeStore({ loading: false, data: emptySnapshot({ locks: [{}, {}], handoffs: [{}], queue: [{}] }), at: 1 });
    expect(
      'titlebarView counts locks+handoffs+queue',
      entriesModule.titlebarView(store, i18n.t).label === 'collab 4',
      entriesModule.titlebarView(store, i18n.t).label
    );
  }

  // Sessions appearing later start the poller (Sessions.Changed) without a
  // second timer.
  {
    const lateHost = createFakeCtx({
      session: null,
      list: [],
      services,
      rpc: async () => okResponse(snapshot)
    });
    loader.fromRoot('gui/init.js').setup(lateHost.ctx);
    await flush();
    expect('late-session host starts with zero RPC calls', lateHost.rpcCalls.length === 0, `${lateHost.rpcCalls.length} calls`);
    lateHost.setList([session]);
    lateHost.setRouted(session);
    await flush();
    expect(
      'a session appearing later starts polling immediately (one request)',
      lateHost.rpcCalls.length === 1 && lateHost.rpcCalls[0].input.session === 'ses_alpha',
      json(lateHost.rpcCalls)
    );
    lateHost.dispose();
  }

  host.dispose();
}

/* --------------------------------------------------------- 3. panel rendering */

console.log('\n3. panel rendering (tree / status / decisions / detail / layouts)');

function makePanelEnv(options = {}) {
  const snapshot = options.snapshot === undefined ? baseSnapshot() : options.snapshot;
  const i18n = createFakeI18n(options.locale || 'en');
  const calls = { toasts: [], tabOpen: [], copy: [], openPanel: [] };
  let tabResult = options.tabResult === undefined ? () => 'tab_1' : options.tabResult;
  let copyThrows = options.copyThrows === true;
  const services = {
    I18n: i18n.service,
    Layout: { OpenPanel: (panelId, opts) => calls.openPanel.push({ panelId, options: opts }), PanelState: () => 'closed' },
    Toast: { Show: spec => calls.toasts.push(spec) },
    Tabs: {
      Open: spec => {
        calls.tabOpen.push(spec);
        return typeof tabResult === 'function' ? tabResult(spec) : tabResult;
      }
    },
    System: {
      CopyText: text => {
        calls.copy.push(text);
        if (copyThrows) throw new Error('clipboard denied');
      }
    },
    App: { Version: '2.6.4', Platform: 'linux' }
  };
  const session = options.session === undefined
    ? fakeSession('ses_alpha', { serverId: 'srv-a', directory: '/data/project/alpha' })
    : options.session;
  const ctxWrap = createFakeCtx({
    session,
    list: session ? [session] : [],
    services,
    options: options.options || {},
    rpc: async () => okResponse(emptySnapshot())
  });
  /** @type {any} */
  const storeState = {
    at: options.at === undefined ? NOW : options.at,
    loading: false,
    data: snapshot,
    error: options.error,
    sourceKey: options.sourceKey || 'srv-a\nses_alpha',
    source: options.source === undefined ? { server: 'srv-a', session: 'ses_alpha' } : options.source,
    ...(options.storePatch || {})
  };
  const store = createFakeStore(storeState);
  const state = panelModule.createPanelState(ctxWrap.ctx, store, { t: i18n.t });
  return {
    ctx: ctxWrap.ctx,
    ctxWrap,
    i18n,
    calls,
    store,
    state,
    slots: options.slots,
    setTabResult(value) {
      tabResult = value;
    },
    setCopyThrows(value) {
      copyThrows = value;
    }
  };
}

function renderEnv(env, props = {}, view = createFakeView()) {
  fakeUi.eachCalls.length = 0;
  const root = panelModule.renderPanel(view, props, {
    ctx: env.ctx,
    store: env.store,
    state: env.state,
    t: env.i18n.t,
    ...(env.slots ? { slots: env.slots } : {})
  });
  return { root, eachCalls: fakeUi.eachCalls.slice(), view };
}

const WIDE = { sessionId: 'ses_alpha', placement: 'side', width: 900, height: 720 };
const NARROW = { sessionId: 'ses_alpha', placement: 'side', width: 600, height: 720 };

{
  const env = makePanelEnv();
  const { root, eachCalls } = renderEnv(env, WIDE);
  const text = collectText(root);
  const sidebar = eachCalls.find(call => call.keys.some(key => String(key).startsWith('workspace:')));
  expect(
    'wide render starts with source badge, split, sidebar and detail-pane',
    findNode(root, node => node.props?.key === 'source') !== undefined &&
      findNode(root, node => node.props?.key === 'split') !== undefined &&
      findNode(root, node => node.props?.key === 'sidebar') !== undefined &&
      findNode(root, node => node.props?.key === 'detail-pane') !== undefined,
    json(sidebar?.keys)
  );
  expect(
    'sidebar keys: workspace headers, active tree roots (children collapsed), archived fold, orphan headings/rows',
    sidebar &&
      ['workspace:/data/project/alpha', 'session:ses_alpha', 'session:ses_beta', 'archived-toggle:/data/project/alpha', 'workspace:/data/project/beta', 'session:ses_gamma', 'session:ses_quiet', 'orphan:locks-head', 'orphan-lock:file:orphan.txt', 'orphan:handoffs-head', 'orphan-handoff:b_orphan'].every(key => sidebar.keys.includes(key)) &&
      !sidebar.keys.includes('session:ses_child') &&
      !sidebar.keys.includes('session:ses_arch'),
    json(sidebar?.keys)
  );
  const alphaRow = findNode(root, node => node.props?.key === 'session-row:ses_alpha');
  const alphaToggle = findNode(alphaRow, node => node.props?.key === 'session-tree-toggle');
  expect(
    'parent session row shows a fold toggle (`▸ 1`) with descendants help; child stays hidden by default',
    alphaRow &&
      alphaRow.props.pl === 4 &&
      alphaToggle &&
      alphaToggle.props.role === 'button' &&
      alphaToggle.props.cursor === 'pointer' &&
      alphaToggle.props.hover === 'surface-hover' &&
      collectText(alphaToggle) === '▸ 1' &&
      alphaToggle.props.help === 'child sessions (1) · click to fold or expand' &&
      findNode(root, node => node.props?.key === 'session-row:ses_child') === undefined &&
      findNode(root, node => node.props?.key === 'session-tree-spacer') !== undefined,
    json({ text: collectText(alphaToggle), help: alphaToggle?.props?.help, pl: alphaRow?.props?.pl })
  );
  expect(
    'workspace labels and counts: alpha (3 sessions · 1 lease · 3 hand-offs · 1 archived), beta',
    /\/data\/project\/alpha/.test(text) === false &&
      text.includes('alpha') &&
      text.includes('3 sessions · 1 leases · 3 hand-offs · 1 archived') &&
      text.includes('beta') &&
      text.includes('2 sessions · 2 leases · 1 hand-offs · 0 archived'),
    sidebar?.keys.join(', ')
  );
  const rowTerms = ['Alpha 主线', 'Beta 协作', '🔒1', '⏳1', '‹2›', '⇢1', '◇', 'ses_alpha', 'this session'];
  expect(
    'session rows carry title, agent, badges, short sid and contract badge',
    rowTerms.every(term => text.includes(term)),
    JSON.stringify(rowTerms.filter(term => !text.includes(term)))
  );
  expect(
    'archived fold is collapsed by default: toggle reads `▸ Archived 1`, archived row absent',
    text.includes('▸ Archived 1') && !text.includes('归档会话')
  );
  expect(
    'orphan rows are rendered (lock + handoff) and never silently dropped',
    text.includes('Leases (1) · unclaimed') &&
      text.includes('Open hand-offs (1) · unclaimed') &&
      text.includes('file:orphan.txt') &&
      text.includes('b_orphan') &&
      text.includes('孤儿交接')
  );
  expect(
    'no session selected: detail pane shows `panel.pick` (no contract/items)',
    text.includes('Select a session to see its details.') && !text.includes('Contract'),
    'pick'
  );
  expect(
    'status footer: updated time + read-only note',
    text.includes(`updated ${formatModule.fmtClock(NOW)}`) &&
      text.includes('read-only views · actions ask first'),
    formatModule.fmtClock(NOW)
  );
}

{
  const env = makePanelEnv();
  const row = findNode(renderEnv(env, WIDE).root, node => node.props?.key === 'session-row:ses_alpha');
  expect('session row exists and is not selected', row && row.props.selected === false);
  press(row);
  expect('pressing a session row selects it (toggle)', env.state.selected === 'ses_alpha');
  const { root } = renderEnv(env, WIDE);
  const text = collectText(root);
  const selectedRow = findNode(root, node => node.props?.key === 'session-row:ses_alpha');
  expect('re-render marks the row selected', selectedRow?.props.selected === true);
  expect(
    'detail header: full title, full sid, agent, current badge',
    text.includes('Alpha 主线') && text.includes('ses_alpha') && text.includes('build') && text.includes('this session')
  );
  const contractTerms = ['Contract', 'Mainline', 'Scope', 'Progress', 'Todos', 'Drift', '排钟 B4 接线（已确认）', '做 排钟 · 不做 ws集群 · ws集群→ses_remo…g_id', '2/5 · 下一里程碑 M3 复核', '3 open · 1 blocked · 0 suspended · 0 drifted', '连续 6 轮无主线动作'];
  expect(
    'detail contract block: heading + fixed row labels + values',
    contractTerms.every(term => text.includes(term)),
    JSON.stringify(contractTerms.filter(term => !text.includes(term)))
  );
  expect(
    'detail items: leases (2) → hand-offs (2) → owner queue (1) → spawned (1) with rows',
    text.includes('Leases (2)') &&
      text.includes('Open hand-offs (2)') &&
      text.includes('Owner queue (1)') &&
      text.includes('Spawned (1)') &&
      text.includes('named:build') &&
      text.includes('named:deploy') &&
      text.includes('2 waiting') &&
      text.includes('mine') &&
      text.includes('b_1') &&
      text.includes('urgent') &&
      text.includes('q_1') &&
      text.includes('pending') &&
      text.includes('4s') &&
      text.includes('↳') &&
      text.includes('claimed'),
    'detail items'
  );
  expect(
    'detail order is header → contract → items (no graph/actions in P3)',
    (() => {
      const detail = findNode(root, node => node.props?.key === 'detail');
      const childKeys = detail?.children?.map(child => child?.props?.key) ?? [];
      return (
        childKeys[0] === 'detail-header' &&
        childKeys[1] === 'slot-contract' &&
        childKeys[2] === 'detail-items'
      );
    })(),
    'detail child order'
  );

  // Workspace selection (click toggles; clears session selection).
  const wsBox = findNode(root, node => node.props?.key === 'workspace-name');
  press(wsBox);
  expect(
    'pressing a workspace header selects it and clears the session selection',
    env.state.selectedWorkspace !== null && env.state.selected === null,
    json({ ws: env.state.selectedWorkspace, sid: env.state.selected })
  );
  const wsRoot = renderEnv(env, WIDE).root;
  const selectedWs = findNode(wsRoot, node => node.props?.key === 'workspace-name' && node.props?.selected === true);
  expect('workspace selection paints the selected workspace', selectedWs !== undefined);
  press(selectedWs);
  expect('pressing the selected workspace again clears it', env.state.selectedWorkspace === null);

  // Archived fold toggles and shows the archived row (busy forced false).
  const toggle = findNode(renderEnv(env, WIDE).root, node => node.props?.key === 'arch-toggle-row:/data/project/alpha');
  press(toggle);
  expect('archived toggle expands the fold', env.state.isExpanded('archived:/data/project/alpha') === true);
  const expanded = renderEnv(env, WIDE);
  const expandedText = collectText(expanded.root);
  expect(
    'expanded fold shows `▾ Archived 1` and the archived session row',
    expandedText.includes('▾ Archived 1') && expandedText.includes('归档会话')
  );
  const sidebarCall = expanded.eachCalls.find(call => call.keys.includes('archived-toggle:/data/project/alpha'));
  expect(
    'expanded sidebar keys include session:ses_arch',
    sidebarCall?.keys.includes('session:ses_arch') === true,
    json(sidebarCall?.keys)
  );
  const archRow = findNode(expanded.root, node => node.props?.key === 'session-row:ses_arch');
  const archDot = findNode(archRow, node => node.props?.key === 'session-dot');
  expect(
    'archived row renders [archived] and is never painted busy',
    collectText(archRow).includes('[archived]') && archDot?.props?.fill === 'text-weaker' && archDot?.props?.opacity === 0.35
  );
}

{
  // Orphan queue rows: the owner-queue belongs to the routed session; when the
  // panel renders for a session not listed in the snapshot, the queue row must
  // still surface under the orphan section (never dropped, stable key).
  const orphanQueueEnv = makePanelEnv();
  const rendered = renderEnv(orphanQueueEnv, { ...WIDE, sessionId: 'ses_nobody' });
  const sidebar = rendered.eachCalls.find(call => call.keys.some(key => String(key).startsWith('workspace:')));
  const text = collectText(rendered.root);
  expect(
    'orphan owner-queue rows render under `Owner queue (N) · unclaimed` with a stable key',
    sidebar?.keys.includes('orphan:queue-head') === true &&
      sidebar?.keys.includes('orphan-queue:q_1') === true &&
      text.includes('Owner queue (1) · unclaimed') &&
      text.includes('q_1') &&
      text.includes('等 protected 会话'),
    json(sidebar?.keys.filter(key => String(key).startsWith('orphan')))
  );
}

{
  // Detail for sessions without contract / without items.
  const env = makePanelEnv();
  env.state.select('ses_beta');
  const betaText = collectText(renderEnv(env, WIDE).root);
  expect(
    'contract-less session renders no contract block',
    !betaText.includes('Contract') && !betaText.includes('Mainline') && betaText.includes('Beta 协作')
  );
  env.state.select('ses_quiet');
  const quietDetail = findNode(renderEnv(env, WIDE).root, node => node.props?.key === 'detail');
  const quietText = collectText(quietDetail);
  expect(
    'session with no relations shows `panel.detailEmpty`',
    quietText.includes('No leases, hand-offs or queue items for this session.') && !quietText.includes('Leases (')
  );
}

{
  // Loading / empty / error / index / source.
  const loadingEnv = makePanelEnv({ snapshot: undefined, storePatch: { loading: true, data: undefined } });
  const loadingText = collectText(renderEnv(loadingEnv, WIDE).root);
  expect('loading state shows `panel.loading` and no footer', loadingText.includes('Loading…') && !loadingText.includes('updated '));

  const emptyEnv = makePanelEnv({ snapshot: undefined, storePatch: { loading: false, data: undefined, error: undefined } });
  const emptyText = collectText(renderEnv(emptyEnv, WIDE).root);
  expect('loaded with no data shows `panel.empty`', emptyText.includes('No collaboration activity.'));

  const errorEnv = makePanelEnv({ snapshot: undefined, storePatch: { loading: false, data: undefined, error: 'connect ECONNREFUSED' } });
  const errorText = collectText(renderEnv(errorEnv, WIDE).root);
  expect(
    'unreachable server shows the error banner (title + detail) and no empty fallback',
    errorText.includes('server unreachable') && errorText.includes('connect ECONNREFUSED') && !errorText.includes('No collaboration activity.')
  );

  const staleEnv = makePanelEnv({ error: 'server busy (HTTP 503)' });
  const staleText = collectText(renderEnv(staleEnv, WIDE).root);
  expect(
    'a failed poll keeps the last snapshot rows and adds the banner',
    staleText.includes('server unreachable') &&
      staleText.includes('server busy (HTTP 503)') &&
      staleText.includes('Alpha 主线')
  );

  const snap = baseSnapshot();
  snap.index = { available: false, reason: 'locked' };
  const indexEnv = makePanelEnv({ snapshot: snap });
  const indexText = collectText(renderEnv(indexEnv, WIDE).root);
  expect(
    'index unavailable marker shows the reason while rows stay visible',
    indexText.includes('[index unavailable] locked') && indexText.includes('Alpha 主线')
  );

  const remoteText = collectText(renderEnv(makePanelEnv({ source: { server: 'srv-remote', session: 'ses_alpha' } }), WIDE).root);
  const localText = collectText(renderEnv(makePanelEnv({ source: { server: 'local', session: 'ses_alpha' } }), WIDE).root);
  const sourceNode = findNode(renderEnv(makePanelEnv({ source: { server: 'srv-remote', session: 'ses_alpha' } }), WIDE).root, node => node.props?.key === 'source');
  expect(
    'source badge names a remote server, hides the local one, and carries the source tooltip',
    remoteText.includes('@srv-remote') && !localText.includes('@local') && sourceNode?.props?.help === 'Rows come from this server',
    sourceNode?.props?.help
  );

  const zhEnv = makePanelEnv({ locale: 'zh' });
  zhEnv.state.select('ses_alpha');
  const zhText = collectText(renderEnv(zhEnv, WIDE).root);
  expect(
    'zh catalog renders zh workspace counts, archived fold, contract labels and footer',
    zhText.includes('已归档 1') &&
      zhText.includes('会话契约') &&
      zhText.includes('主线') &&
      zhText.includes('边界') &&
      zhText.includes('视图只读 · 动作需确认') &&
      zhText.includes('Decisions waiting: 2') === false &&
      zhText.includes('待决策 2（⚠1）'),
    'zh copy'
  );
}

{
  // Decision inbox: collapsed head → expanded rows → clickable jump only.
  const env = makePanelEnv();
  const first = renderEnv(env, WIDE);
  const head = findNode(first.root, node => node.props?.key === 'decisions-head');
  const collapsedText = collectText(first.root);
  expect(
    'decision inbox: collapsed head `▸ Decisions waiting: 2 (⚠1)`, rows hidden',
    head !== undefined &&
      collapsedText.includes('▸ Decisions waiting: 2 (⚠1)') &&
      !first.eachCalls.some(call => call.keys.some(key => String(key).startsWith('decision:'))),
    'head'
  );
  press(head);
  expect('pressing the decision head expands the inbox', env.state.decisionOpen === true);
  const second = renderEnv(env, WIDE);
  const expandedText = collectText(second.root);
  const decisionCall = second.eachCalls.find(call => call.keys.some(key => String(key).startsWith('decision:')));
  const row1 = findNode(second.root, node => node.props?.key === 'decision-row:t_abc:D1');
  const row2 = findNode(second.root, node => node.props?.key === 'decision-row:b_1:D2');
  expect(
    'expanded inbox renders core.decisionRowText rows keyed by key+id, plus readonly foot',
    expandedText.includes('▾ Decisions waiting: 2 (⚠1)') &&
      json(decisionCall?.keys) === json(['decision:t_abc:D1', 'decision:b_1:D2']) &&
      expandedText.includes('read-only · answer in that session'),
    json(decisionCall?.keys)
  );
  expect(
    'session-owned decision is clickable, human-owned is not (jumpHint / noSession help)',
    typeof row1?.props?.onPress === 'function' &&
      row1?.props?.help === 'ses_alpha · open this session' &&
      row2?.props?.onPress === undefined &&
      row2?.props?.help === 'No session to open for this decision',
    json({ row1: row1?.props?.help, row2: row2?.props?.help })
  );
  const rpcBefore = env.ctxWrap.rpcCalls.length;
  press(row1);
  expect(
    'clicking a decision row only jumps to its owner session (zero write RPC)',
    env.calls.tabOpen.length === 1 &&
      json(env.calls.tabOpen[0]) === json({ server: 'srv-a', sessionId: 'ses_alpha', focus: true }) &&
      env.ctxWrap.rpcCalls.length === rpcBefore,
    json(env.calls.tabOpen[0])
  );
  env.calls.toasts.length = 0;
  env.setTabResult(() => null);
  press(row1);
  expect(
    'a failed decision jump shows the error toast',
    env.calls.toasts.length === 1 &&
      env.calls.toasts[0].title === 'Could not open the session' &&
      env.calls.toasts[0].description === 'ses_alpha' &&
      env.calls.toasts[0].variant === 'error',
    json(env.calls.toasts[0])
  );

  const truncatedSnap = baseSnapshot();
  truncatedSnap.decisions.truncated = true;
  truncatedSnap.decisions.keys = 5;
  truncatedSnap.decisions.scannedKeys = 3;
  const truncEnv = makePanelEnv({ snapshot: truncatedSnap });
  const truncHead = collectText(renderEnv(truncEnv, WIDE).root);
  expect(
    'truncated decision scan appends `(scanned 3/5 keys)`',
    truncHead.includes('Decisions waiting: 2 (⚠1) (scanned 3/5 keys)')
  );
}

/* ------------------------------------------- 3b. sidebar session tree (parent) */

console.log('\n3b. sidebar session tree (parent nesting / default fold / auto-reveal)');

function treeSnapshot() {
  return {
    at: NOW,
    reachable: true,
    index: { available: true },
    sessions: [
      { sid: 'ses_root', title: 'Root 主线', agent: 'build', busy: false, workspace: '/data/project/tree' },
      {
        sid: 'ses_child',
        title: 'Child 会话',
        agent: 'explore',
        busy: true,
        workspace: '/data/project/tree',
        parent: 'ses_root'
      },
      {
        sid: 'ses_grand',
        title: 'Grand 子会话',
        agent: 'explore',
        busy: false,
        workspace: '/data/project/tree',
        parent: 'ses_child'
      },
      {
        sid: 'ses_sibling',
        title: 'Sibling 会话',
        agent: 'explore',
        busy: false,
        workspace: '/data/project/tree',
        parent: 'ses_root'
      },
      { sid: 'ses_zz', title: 'Other root', agent: 'build', busy: false, workspace: '/data/project/tree' }
    ],
    locks: [],
    handoffs: [],
    queue: []
  };
}
const TREE_PROPS = { sessionId: '', placement: 'side', width: 900, height: 720 };
const sidebarOf = eachCalls =>
  eachCalls.find(call => call.keys.some(key => String(key).startsWith('workspace:')));
const sessionKeysOf = sidebar => sidebar.keys.filter(key => String(key).startsWith('session:'));
const rowOf = (root, sid) => findNode(root, node => node.props?.key === `session-row:${sid}`);
const toggleOf = (root, sid) => {
  const row = rowOf(root, sid);
  return row ? findNode(row, node => node.props?.key === 'session-tree-toggle') : undefined;
};

{
  const env = makePanelEnv({ snapshot: treeSnapshot(), session: null });
  const first = renderEnv(env, TREE_PROPS);
  const sidebar = sidebarOf(first.eachCalls);
  const order = sessionKeysOf(sidebar);
  expect(
    'A1 default collapsed: only tree roots render (sid order), child sessions hidden',
    json(order) === json(['session:ses_root', 'session:ses_zz']) &&
      !sidebar.keys.includes('session:ses_child'),
    json(order)
  );
  const rootRow = rowOf(first.root, 'ses_root');
  const rootToggle = toggleOf(first.root, 'ses_root');
  const zzRow = rowOf(first.root, 'ses_zz');
  expect(
    'A1 parent row: `▸ 3` toggle (all descendants) + base indent; leaf row has a spacer and no toggle',
    rootRow?.props?.pl === 4 &&
      collectText(rootToggle) === '▸ 3' &&
      rootToggle?.props?.help === 'child sessions (3) · click to fold or expand' &&
      rootToggle?.props?.minW === 28 &&
      rootToggle?.props?.w === undefined &&
      zzRow?.props?.pl === 4 &&
      toggleOf(first.root, 'ses_zz') === undefined &&
      findNode(zzRow, node => node.props?.key === 'session-tree-spacer') !== undefined,
    json({ toggle: collectText(rootToggle), pl: rootRow?.props?.pl, zzPl: zzRow?.props?.pl, minW: rootToggle?.props?.minW })
  );
  press(rootToggle);
  expect(
    'A2 pressing the parent toggle expands without selecting the row',
    env.state.isExpanded('tree:ses_root') === true && env.state.selected === null,
    json({ selected: env.state.selected, expanded: env.state.isExpanded('tree:ses_root') })
  );
  const second = renderEnv(env, TREE_PROPS);
  const secondSidebar = sidebarOf(second.eachCalls);
  expect(
    'A1 expanded root: children ordered busy-first then sid, both indent one level; grandchildren stay collapsed',
    json(sessionKeysOf(secondSidebar)) ===
      json(['session:ses_root', 'session:ses_child', 'session:ses_sibling', 'session:ses_zz']) &&
      rowOf(second.root, 'ses_root').props.pl === 4 &&
      rowOf(second.root, 'ses_child').props.pl === 18 &&
      rowOf(second.root, 'ses_sibling').props.pl === 18 &&
      rowOf(second.root, 'ses_zz').props.pl === 4 &&
      collectText(toggleOf(second.root, 'ses_child')) === '▸ 1' &&
      toggleOf(second.root, 'ses_sibling') === undefined &&
      collectText(toggleOf(second.root, 'ses_root')) === '▾ 3' &&
      !secondSidebar.keys.includes('session:ses_grand'),
    json(sessionKeysOf(secondSidebar))
  );
  press(toggleOf(second.root, 'ses_child'));
  expect(
    'A2 expanding the child reveals the grandchild without selecting anything',
    env.state.isExpanded('tree:ses_child') === true && env.state.selected === null
  );
  const third = renderEnv(env, TREE_PROPS);
  const thirdSidebar = sidebarOf(third.eachCalls);
  expect(
    'A1 multi-level: grandchild follows its parent at depth 2 with a spacer (no toggle)',
    json(sessionKeysOf(thirdSidebar)) ===
      json(['session:ses_root', 'session:ses_child', 'session:ses_grand', 'session:ses_sibling', 'session:ses_zz']) &&
      rowOf(third.root, 'ses_grand').props.pl === 32 &&
      toggleOf(third.root, 'ses_grand') === undefined &&
      collectText(toggleOf(third.root, 'ses_child')) === '▾ 1',
    json(sessionKeysOf(thirdSidebar))
  );
  press(rowOf(third.root, 'ses_root'));
  expect('A2 clicking the row itself still selects it', env.state.selected === 'ses_root');
  const beforeCollapse = renderEnv(env, TREE_PROPS);
  press(toggleOf(beforeCollapse.root, 'ses_root'));
  const collapsed = renderEnv(env, TREE_PROPS);
  const collapsedSidebar = sidebarOf(collapsed.eachCalls);
  expect(
    'A2 collapsing the parent hides every descendant again and keeps the selection',
    env.state.isExpanded('tree:ses_root') === false &&
      env.state.selected === 'ses_root' &&
      json(sessionKeysOf(collapsedSidebar)) === json(['session:ses_root', 'session:ses_zz']) &&
      collectText(toggleOf(collapsed.root, 'ses_root')) === '▸ 3',
    json(sessionKeysOf(collapsedSidebar))
  );
}

{
  const env = makePanelEnv({ snapshot: treeSnapshot(), session: null });
  renderEnv(env, TREE_PROPS);
  press(toggleOf(renderEnv(env, TREE_PROPS).root, 'ses_root'));
  const expanded = renderEnv(env, TREE_PROPS);
  const baseline = sidebarOf(expanded.eachCalls);
  press(toggleOf(expanded.root, 'ses_child'));
  const deep = renderEnv(env, TREE_PROPS);
  const deepSidebar = sidebarOf(deep.eachCalls);
  const changed = deepSidebar.keys
    .map((key, index) => ({ key, index }))
    .filter(
      entry =>
        baseline.keys.includes(entry.key) &&
        baseline.versions[baseline.keys.indexOf(entry.key)] !== deepSidebar.versions[entry.index]
    );
  expect(
    'R5 expanding one node changes only that node row version and adds its child key',
    json(changed.map(entry => entry.key)) === json(['session:ses_child']) &&
      json(baseline.keys.filter(key => !deepSidebar.keys.includes(key))) === json([]) &&
      json(deepSidebar.keys.filter(key => !baseline.keys.includes(key))) === json(['session:ses_grand']),
    json({
      changed: changed.map(entry => entry.key),
      added: deepSidebar.keys.filter(key => !baseline.keys.includes(key))
    })
  );
  env.store.set({ data: clone(treeSnapshot()), at: NOW + 2000 });
  const polled = renderEnv(env, TREE_PROPS);
  const polledSidebar = sidebarOf(polled.eachCalls);
  expect(
    'A2/R5 a 2 s poll keeps both folds and keeps every sidebar key/version stable (fresh objects)',
    env.state.isExpanded('tree:ses_root') === true &&
      env.state.isExpanded('tree:ses_child') === true &&
      json(polledSidebar.keys) === json(deepSidebar.keys) &&
      json(polledSidebar.versions) === json(deepSidebar.versions),
    `${polledSidebar.keys.length} keys`
  );
  const renamed = treeSnapshot();
  renamed.sessions.find(session => session.sid === 'ses_grand').title = 'Grand 改名';
  env.store.set({ data: renamed, at: NOW + 3000 });
  const afterRename = renderEnv(env, TREE_PROPS);
  const renamedSidebar = sidebarOf(afterRename.eachCalls);
  const changedIndexes = polledSidebar.keys
    .map((key, index) => (polledSidebar.versions[index] === renamedSidebar.versions[index] ? -1 : index))
    .filter(index => index >= 0);
  expect(
    'R5 changing a nested session title rebuilds only that nested row (parent/child rows untouched)',
    json(renamedSidebar.keys) === json(polledSidebar.keys) &&
      json(changedIndexes) === json([polledSidebar.keys.indexOf('session:ses_grand')]),
    json(renamedSidebar.keys.filter((key, index) => changedIndexes.includes(index)))
  );
}

{
  const env = makePanelEnv({ snapshot: treeSnapshot(), session: null });
  const currentChild = { ...TREE_PROPS, sessionId: 'ses_child' };
  const first = renderEnv(env, currentChild);
  const firstSidebar = sidebarOf(first.eachCalls);
  expect(
    'A2/Q2 routed child auto-reveals its ancestor chain on first render',
    env.state.isExpanded('tree:ses_root') === true &&
      firstSidebar.keys.includes('session:ses_root') &&
      firstSidebar.keys.includes('session:ses_child') &&
      firstSidebar.keys.includes('session:ses_sibling') &&
      !firstSidebar.keys.includes('session:ses_grand'),
    json(sessionKeysOf(firstSidebar))
  );
  press(toggleOf(first.root, 'ses_root'));
  env.store.set({ data: clone(treeSnapshot()), at: NOW + 2000 });
  const polled = renderEnv(env, currentChild);
  const polledSidebar = sidebarOf(polled.eachCalls);
  expect(
    'A2/Q2 a user-collapsed ancestor stays collapsed across a poll with the same routed session',
    env.state.isExpanded('tree:ses_root') === false &&
      !polledSidebar.keys.includes('session:ses_child') &&
      collectText(toggleOf(polled.root, 'ses_root')) === '▸ 3',
    json(sessionKeysOf(polledSidebar))
  );
  const currentGrand = { ...TREE_PROPS, sessionId: 'ses_grand' };
  const switched = renderEnv(env, currentGrand);
  const switchedSidebar = sidebarOf(switched.eachCalls);
  expect(
    'A2/Q2 changing the routed session re-reveals the new target ancestor chain (grandchild visible)',
    env.state.isExpanded('tree:ses_root') === true &&
      env.state.isExpanded('tree:ses_child') === true &&
      switchedSidebar.keys.includes('session:ses_grand') &&
      rowOf(switched.root, 'ses_grand').props.pl === 32,
    json(sessionKeysOf(switchedSidebar))
  );

  const selEnv = makePanelEnv({ snapshot: treeSnapshot(), session: null });
  const initial = renderEnv(selEnv, TREE_PROPS);
  expect(
    'baseline before selecting a grandchild: children stay hidden',
    !sidebarOf(initial.eachCalls).keys.includes('session:ses_child')
  );
  selEnv.state.select('ses_grand');
  const selected = renderEnv(selEnv, TREE_PROPS);
  const selectedSidebar = sidebarOf(selected.eachCalls);
  expect(
    'A2/Q2 selecting a grandchild auto-expands both ancestors and marks it selected',
    selEnv.state.isExpanded('tree:ses_root') === true &&
      selEnv.state.isExpanded('tree:ses_child') === true &&
      selectedSidebar.keys.includes('session:ses_grand') &&
      rowOf(selected.root, 'ses_grand').props.selected === true,
    json(sessionKeysOf(selectedSidebar))
  );
  press(toggleOf(selected.root, 'ses_root'));
  selEnv.store.set({ data: clone(treeSnapshot()), at: NOW + 2000 });
  const stillSelected = renderEnv(selEnv, TREE_PROPS);
  const stillSidebar = sidebarOf(stillSelected.eachCalls);
  expect(
    'A2 collapsing a selected child ancestor hides its row without clearing selection or crashing the detail pane',
    selEnv.state.selected === 'ses_grand' &&
      !stillSidebar.keys.includes('session:ses_grand') &&
      collectText(findNode(stillSelected.root, node => node.props?.key === 'detail')).includes('Grand 子会话'),
    json({ selected: selEnv.state.selected, keys: sessionKeysOf(stillSidebar) })
  );
  selEnv.state.select('ses_sibling');
  const switchedSel = renderEnv(selEnv, TREE_PROPS);
  const switchedSelSidebar = sidebarOf(switchedSel.eachCalls);
  expect(
    'A2/Q2 changing the selection re-reveals ancestors for the new target',
    selEnv.state.isExpanded('tree:ses_root') === true &&
      switchedSelSidebar.keys.includes('session:ses_sibling') &&
      rowOf(switchedSel.root, 'ses_sibling').props.selected === true,
    json(sessionKeysOf(switchedSelSidebar))
  );
}

{
  // Regression: an empty/partial first snapshot must not lock the reveal
  // signature; the later snapshot with root+child auto-expands ancestors.
  const empty = treeSnapshot();
  empty.sessions = [];
  const env = makePanelEnv({ snapshot: empty, session: null });
  const currentChild = { ...TREE_PROPS, sessionId: 'ses_child' };
  const first = renderEnv(env, currentChild);
  expect(
    'A2/Q2 regression: empty first snapshot renders no session rows and does not lock the reveal signature',
    collectText(first.root).includes('No collaboration activity.') &&
      (!sidebarOf(first.eachCalls) || !sidebarOf(first.eachCalls).keys.includes('session:ses_child')),
    json({ revealKey: env.state.revealKey, text: collectText(first.root).slice(0, 120) })
  );
  env.store.set({ data: treeSnapshot(), at: NOW + 2000 });
  const second = renderEnv(env, currentChild);
  const secondSidebar = sidebarOf(second.eachCalls);
  expect(
    'A2/Q2 regression: a later snapshot resolving the routed child auto-expands its ancestors',
    env.state.isExpanded('tree:ses_root') === true &&
      secondSidebar.keys.includes('session:ses_root') &&
      secondSidebar.keys.includes('session:ses_child') &&
      rowOf(second.root, 'ses_child').props.pl === 18,
    json(sessionKeysOf(secondSidebar))
  );
}

{
  // Regression: target first appears as a root (no parent), later poll adds
  // its parent → ancestor chain changes and reveals; manual collapse stays.
  const orphanChild = () => ({
    at: NOW,
    reachable: true,
    index: { available: true },
    sessions: [
      { sid: 'ses_child', title: 'Child 会话', agent: 'explore', busy: true, workspace: '/data/project/tree' }
    ],
    locks: [],
    handoffs: [],
    queue: []
  });
  const env = makePanelEnv({ snapshot: orphanChild(), session: null });
  const currentChild = { ...TREE_PROPS, sessionId: 'ses_child' };
  const first = renderEnv(env, currentChild);
  const firstSidebar = sidebarOf(first.eachCalls);
  expect(
    'A2/Q2 regression: child first seen as a root is visible without any expanded ancestor',
    json(sessionKeysOf(firstSidebar)) === json(['session:ses_child']) &&
      env.state.isExpanded('tree:ses_root') === false &&
      toggleOf(first.root, 'ses_child') === undefined,
    json(sessionKeysOf(firstSidebar))
  );
  env.store.set({ data: treeSnapshot(), at: NOW + 2000 });
  const second = renderEnv(env, currentChild);
  const secondSidebar = sidebarOf(second.eachCalls);
  expect(
    'A2/Q2 regression: a parent appearing on a later poll changes the chain and auto-expands it',
    env.state.isExpanded('tree:ses_root') === true &&
      secondSidebar.keys.includes('session:ses_root') &&
      secondSidebar.keys.includes('session:ses_child') &&
      rowOf(second.root, 'ses_child').props.pl === 18 &&
      collectText(toggleOf(second.root, 'ses_root')) === '▾ 3',
    json(sessionKeysOf(secondSidebar))
  );
  press(toggleOf(second.root, 'ses_root'));
  env.store.set({ data: clone(treeSnapshot()), at: NOW + 4000 });
  const third = renderEnv(env, currentChild);
  const thirdSidebar = sidebarOf(third.eachCalls);
  expect(
    'A2/Q2 regression: after the chain-based reveal, manual collapse still survives identical polls',
    env.state.isExpanded('tree:ses_root') === false &&
      !thirdSidebar.keys.includes('session:ses_child') &&
      collectText(toggleOf(third.root, 'ses_root')) === '▸ 3',
    json(sessionKeysOf(thirdSidebar))
  );
}

{
  const edgeSnapshot = () => ({
    at: NOW,
    reachable: true,
    index: { available: true },
    sessions: [
      { sid: 'ses_root', title: 'Edge root', agent: 'build', busy: false, workspace: '/data/project/edge' },
      {
        sid: 'ses_ghost',
        title: 'Missing parent',
        agent: 'build',
        busy: false,
        workspace: '/data/project/edge',
        parent: 'ses_nope'
      },
      {
        sid: 'ses_cross',
        title: 'Cross parent',
        agent: 'build',
        busy: false,
        workspace: '/data/project/edge',
        parent: 'ses_other_root'
      },
      {
        sid: 'ses_self',
        title: 'Self loop',
        agent: 'build',
        busy: false,
        workspace: '/data/project/edge',
        parent: 'ses_self'
      },
      {
        sid: 'ses_cyc1',
        title: 'Cycle one',
        agent: 'build',
        busy: false,
        workspace: '/data/project/edge',
        parent: 'ses_cyc2'
      },
      {
        sid: 'ses_cyc2',
        title: 'Cycle two',
        agent: 'build',
        busy: false,
        workspace: '/data/project/edge',
        parent: 'ses_cyc1'
      },
      {
        sid: 'ses_arch_child',
        title: 'Child of archived',
        agent: 'build',
        busy: false,
        workspace: '/data/project/edge',
        parent: 'ses_arch_parent'
      },
      {
        sid: 'ses_arch_parent',
        title: 'Archived parent',
        agent: 'build',
        busy: false,
        workspace: '/data/project/edge',
        archived: true
      },
      {
        sid: 'ses_other_root',
        title: 'Other workspace root',
        agent: 'build',
        busy: false,
        workspace: '/data/project/other'
      }
    ],
    locks: [],
    handoffs: [],
    queue: []
  });
  const env = makePanelEnv({ snapshot: edgeSnapshot(), session: null });
  const rendered = renderEnv(env, TREE_PROPS);
  const sidebar = sidebarOf(rendered.eachCalls);
  const keys = sidebar.keys;
  expect(
    'A3/R4 missing / cross-workspace / archived / self parents fall back to roots (no drop, no cross-workspace nesting)',
    [
      'session:ses_root',
      'session:ses_ghost',
      'session:ses_cross',
      'session:ses_self',
      'session:ses_arch_child',
      'session:ses_other_root'
    ].every(key => keys.includes(key)) &&
      !keys.includes('session:ses_arch_parent') &&
      keys.includes('session:ses_cyc1') !== keys.includes('session:ses_cyc2') &&
      new Set(keys.map(String)).size === keys.length &&
      keys.indexOf('workspace:/data/project/edge') < keys.indexOf('workspace:/data/project/other'),
    json(keys)
  );
  const cycRootSid = toggleOf(rendered.root, 'ses_cyc1') ? 'ses_cyc1' : 'ses_cyc2';
  const cycChildSid = cycRootSid === 'ses_cyc1' ? 'ses_cyc2' : 'ses_cyc1';
  const cycToggle = toggleOf(rendered.root, cycRootSid);
  expect(
    'A3 two-node cycle becomes one root with the other member as its single child',
    Boolean(cycToggle) && collectText(cycToggle) === '▸ 1' && rowOf(rendered.root, cycRootSid) !== undefined,
    json({ cycRootSid, toggle: collectText(cycToggle) })
  );
  press(cycToggle);
  const expanded = renderEnv(env, TREE_PROPS);
  const expandedSidebar = sidebarOf(expanded.eachCalls);
  expect(
    'A3 expanding a cycle node shows the other member once (no loop); all active sessions render exactly once',
    expandedSidebar.keys.includes(`session:${cycChildSid}`) &&
      new Set(expandedSidebar.keys.map(String)).size === expandedSidebar.keys.length &&
      sessionKeysOf(expandedSidebar).length === 8,
    json(sessionKeysOf(expandedSidebar))
  );
  const tree = panelModule.buildSessionTree([
    { sid: 'p', busy: false, parent: undefined },
    { sid: 'c', busy: true, parent: 'p' },
    { sid: 'g', busy: false, parent: 'c' },
    { sid: 's', busy: false, parent: 'p' },
    { sid: 'a', busy: false, parent: 'b' },
    { sid: 'b', busy: false, parent: 'a' }
  ]);
  const flat = [];
  const visit = (nodes, depth) => {
    for (const node of nodes) {
      flat.push({ sid: node.sid, depth });
      visit(node.children, depth + 1);
    }
  };
  visit(tree, 0);
  expect(
    'R1/R3 buildSessionTree: deterministic pre-order, busy-first siblings, recursive descendant counts, cycle fallback',
    json(tree.map(node => node.sid)) === json(['p', 'a']) &&
      json(flat) ===
        json([
          { sid: 'p', depth: 0 },
          { sid: 'c', depth: 1 },
          { sid: 'g', depth: 2 },
          { sid: 's', depth: 1 },
          { sid: 'a', depth: 0 },
          { sid: 'b', depth: 1 }
        ]) &&
      tree[0].descendants === 3 &&
      tree[0].children[0].descendants === 1 &&
      tree[1].children[0].children.length === 0,
    json({ flat, descendants: tree[0]?.descendants })
  );
  const triple = panelModule.buildSessionTree([
    { sid: 'x1', busy: false, parent: 'x2' },
    { sid: 'x2', busy: false, parent: 'x3' },
    { sid: 'x3', busy: false, parent: 'x1' }
  ]);
  const tripleFlat = [];
  const visitTriple = nodes => {
    for (const node of nodes) {
      tripleFlat.push(node.sid);
      visitTriple(node.children);
    }
  };
  visitTriple(triple);
  expect(
    'R1 three-node cycle: one deterministic root chain, every session once, no infinite loop',
    json(tripleFlat) === json(['x1', 'x3', 'x2']) &&
      triple.length === 1 &&
      triple[0].descendants === 2,
    json({ roots: triple.map(node => node.sid), flat: tripleFlat, descendants: triple[0]?.descendants })
  );
  press(findNode(rendered.root, node => node.props?.key === 'arch-toggle-row:/data/project/edge'));
  const archived = renderEnv(env, TREE_PROPS);
  const archivedSidebar = sidebarOf(archived.eachCalls);
  expect(
    'A4 archived sessions stay in the flat archived fold (not nested in the tree)',
    archivedSidebar.keys.includes('session:ses_arch_parent') &&
      rowOf(archived.root, 'ses_arch_parent').props.pl === 4 &&
      toggleOf(archived.root, 'ses_arch_parent') === undefined,
    json(sessionKeysOf(archivedSidebar))
  );
  const zhEnv = makePanelEnv({ snapshot: treeSnapshot(), session: null, locale: 'zh' });
  const zhToggle = toggleOf(renderEnv(zhEnv, TREE_PROPS).root, 'ses_root');
  expect(
    'R6 zh locale renders the tree toggle help from the catalog',
    zhToggle?.props?.help === '子会话（3）· 点击折叠或展开' && collectText(zhToggle) === '▸ 3',
    json({ help: zhToggle?.props?.help, text: collectText(zhToggle) })
  );
}

/* ------------------------------------------------- 4. row interactions + gone */


/* ------------------------- 3c. orphan hand-off actions + bulk archive ------- */

console.log('\n3c. orphan hand-off actions + finished-child archive entries');

function orphanFixture() {
  return {
    at: NOW,
    reachable: true,
    actions: true,
    index: { available: true },
    sessions: [
      { sid: 'ses_root', title: 'Root', agent: 'build', busy: false, workspace: '/data/project/alpha' },
      { sid: 'ses_child_idle', title: 'Idle child', agent: 'explore', busy: false, workspace: '/data/project/alpha', parent: 'ses_root' },
      { sid: 'ses_child_grand', title: 'Grand child', agent: 'explore', busy: false, workspace: '/data/project/alpha', parent: 'ses_child_idle' },
      { sid: 'ses_child_busy', title: 'Busy child', agent: 'explore', busy: true, workspace: '/data/project/alpha', parent: 'ses_root' },
      { sid: 'ses_child_handoff', title: 'Handoff child', agent: 'explore', busy: false, workspace: '/data/project/alpha', parent: 'ses_root' },
      { sid: 'ses_child_lock', title: 'Lock child', agent: 'explore', busy: false, workspace: '/data/project/alpha', parent: 'ses_root' },
      { sid: 'ses_current_child', title: 'Current child', agent: 'explore', busy: false, workspace: '/data/project/alpha', parent: 'ses_root' },
      { sid: 'ses_child_arch', title: 'Archived child', agent: 'explore', busy: false, workspace: '/data/project/alpha', parent: 'ses_root', archived: true },
      { sid: 'ses_child_protected', title: 'Protected child', agent: 'explore', busy: false, workspace: '/data/project/alpha', parent: 'ses_root', protected: true },
      { sid: 'ses_beta_root', title: 'Beta root', agent: 'build', busy: false, workspace: '/data/project/beta' },
      { sid: 'ses_beta_child', title: 'Beta child', agent: 'explore', busy: false, workspace: '/data/project/beta', parent: 'ses_beta_root' },
      { sid: 'ses_beta_cross', title: 'Cross parent child', agent: 'explore', busy: false, workspace: '/data/project/beta', parent: 'ses_root' }
    ],
    locks: [
      { resource: 'named:child-lock', kind: 'named', mode: 'exclusive', holders: ['ses_child_lock'], waiters: 0, waiting: [], expiresInMs: 60000 }
    ],
    handoffs: [
      {
        bid: 'b_child_handoff',
        state: 'open',
        ageMs: 1000,
        from: 'ses_root',
        claimBy: 'ses_child_handoff',
        workspace: '/data/project/alpha',
        title: 'Owns child?'
      },
      {
        bid: 'b_open',
        state: 'acked',
        ageMs: 2000,
        from: 'ses_x',
        claimBy: 'ses_y',
        workspace: '/data/project/alpha',
        title: '孤儿开放'
      },
      {
        bid: 'b_plain',
        state: 'open',
        ageMs: 3000,
        title: '缺字段'
      },
      {
        bid: 'b_arch',
        state: 'acked',
        ageMs: 4000,
        from: 'ses_z',
        claimBy: '',
        workspace: '/data/project/alpha',
        title: '孤儿归档',
        archived: true
      }
    ],
    queue: []
  };
}

function actionSlotsDouble() {
  const state = { busy: null, armed: null, enabled: true };
  const calls = { handoffArchive: [], archiveChildren: [] };
  return {
    state,
    calls,
    slots: {
      handoffArchive: (bid, restore) => calls.handoffArchive.push({ bid, restore }),
      archiveChildren: (targets, opts) =>
        calls.archiveChildren.push({ sids: targets.map(target => String(target.sid)), opts }),
      actionUi: () => state,
      sidebarVersion: scope =>
        json([
          String(scope),
          state.busy,
          state.armed && state.armed.sid === scope ? state.armed : null,
          state.enabled
        ])
    }
  };
}

{
  const double = actionSlotsDouble();
  const env = makePanelEnv({ snapshot: orphanFixture(), slots: double.slots });
  const first = renderEnv(env, WIDE);
  const text = collectText(first.root);
  const sidebar = sidebarOf(first.eachCalls);
  expect(
    'R1.3 orphan hand-offs split open/archived: open head counts only unarchived, archived fold is collapsed by default',
    text.includes('Open hand-offs (2) · unclaimed') &&
      text.includes('Archived hand-offs (1) · unclaimed') &&
      sidebar.keys.includes('orphan-handoff:b_open') &&
      !sidebar.keys.includes('orphan-archived-handoff:b_arch') &&
      !collectText(first.root).includes('孤儿归档'),
    json(sidebar.keys.filter(key => String(key).startsWith('orphan')))
  );

  const openRow = findNode(first.root, node => node.props?.key === 'orphan-handoff-row:b_open');
  expect(
    'R1.1 orphan hand-off row is a clickable box with ▸ summary (bid/state/flags/age/title)',
    openRow &&
      openRow.props.role === 'button' &&
      typeof openRow.props.onPress === 'function' &&
      collectText(openRow).includes('▸') &&
      collectText(openRow).includes('b_open') &&
      collectText(openRow).includes('acked') &&
      collectText(openRow).includes('孤儿开放') &&
      collectText(openRow).includes('2s'),
    collectText(openRow).slice(0, 120)
  );
  press(openRow);
  expect('R1.1 pressing the row toggles expanded state (orphan-handoff:<bid>)', env.state.isExpanded('orphan-handoff:b_open') === true);
  const expanded = renderEnv(env, WIDE);
  const expandedText = collectText(expanded.root);
  expect(
    'R1.1 expanded row shows from/claimBy/workspace, ▾ indicator, copy + archive buttons',
    expandedText.includes('▾') &&
      expandedText.includes('from: ses_x') &&
      expandedText.includes('claimant: ses_y') &&
      expandedText.includes('workspace: /data/project/alpha') &&
      findByKey(expanded.root, 'orphan-handoff-copy:b_open') &&
      findByKey(expanded.root, 'orphan-handoff-archive:b_open'),
    expandedText.slice(0, 240)
  );
  env.calls.copy.length = 0;
  env.calls.toasts.length = 0;
  press(findByKey(expanded.root, 'orphan-handoff-copy:b_open'));
  expect(
    'R1.1 copy bid uses System.CopyText and toasts row.copiedBid',
    env.calls.copy.at(-1) === 'b_open' &&
      env.calls.toasts.at(-1)?.title === 'Hand-off id copied' &&
      env.calls.toasts.at(-1)?.description === 'b_open' &&
      env.calls.toasts.at(-1)?.variant === 'success',
    json(env.calls.toasts.at(-1))
  );
  press(findByKey(expanded.root, 'orphan-handoff-archive:b_open'));
  expect(
    'R1.2 archive button requests record-level archive for that bid (restore=false)',
    json(double.calls.handoffArchive) === json([{ bid: 'b_open', restore: false }]),
    json(double.calls.handoffArchive)
  );

  // missing fields render `-` placeholders
  press(findNode(expanded.root, node => node.props?.key === 'orphan-handoff-row:b_plain'));
  const plain = renderEnv(env, WIDE);
  const plainRow = findNode(plain.root, node => node.props?.key === 'orphan-handoff-row:b_plain');
  expect(
    'R1.1 missing from/claimBy/workspace show placeholder dashes',
    collectText(plainRow).includes('from: -') &&
      collectText(plainRow).includes('claimant: -') &&
      collectText(plainRow).includes('workspace: -'),
    collectText(plainRow)
  );

  // archived fold expands, archived row expands, restore button works.
  press(findNode(plain.root, node => node.props?.key === 'orphan:archived-handoffs-toggle'));
  expect('R1.3 archived hand-offs fold toggles (default collapsed, state key orphan-archived-handoffs)', env.state.isExpanded('orphan-archived-handoffs') === true);
  const archivedOpen = renderEnv(env, WIDE);
  const archivedSidebar = sidebarOf(archivedOpen.eachCalls);
  expect(
    'R1.3 expanded archived fold shows archived row with [archived] and restore button after expand',
    archivedSidebar.keys.includes('orphan-archived-handoff:b_arch') &&
      collectText(findNode(archivedOpen.root, node => node.props?.key === 'orphan-archived-handoff-row:b_arch')).includes('[archived]') &&
      !findByKey(archivedOpen.root, 'orphan-handoff-restore:b_arch'),
    json(archivedSidebar.keys.filter(key => String(key).startsWith('orphan')))
  );
  press(findNode(archivedOpen.root, node => node.props?.key === 'orphan-archived-handoff-row:b_arch'));
  const archivedExpanded = renderEnv(env, WIDE);
  const restoreBtn = findByKey(archivedExpanded.root, 'orphan-handoff-restore:b_arch');
  expect('R1.2 archived row exposes a restore button (no archive button)', restoreBtn && !findByKey(archivedExpanded.root, 'orphan-handoff-archive:b_arch'));
  press(restoreBtn);
  expect(
    'R1.2 restore button requests record-level restore for that bid',
    json(double.calls.handoffArchive.at(-1)) === json({ bid: 'b_arch', restore: true }),
    json(double.calls.handoffArchive)
  );

  // after archive poll: open count drops, archived count grows, row moves
  const moved = orphanFixture();
  moved.handoffs.find(handoff => handoff.bid === 'b_open').archived = true;
  env.store.set({ data: moved, at: NOW + 2000 });
  const afterMove = renderEnv(env, WIDE);
  const movedText = collectText(afterMove.root);
  const movedSidebar = sidebarOf(afterMove.eachCalls);
  expect(
    'R1.3 archiving moves the row from open list to archived fold and updates both counts',
    movedText.includes('Open hand-offs (1) · unclaimed') &&
      movedText.includes('Archived hand-offs (2) · unclaimed') &&
      movedSidebar.keys.includes('orphan-archived-handoff:b_open') &&
      !movedSidebar.keys.some(key => key === 'orphan-handoff:b_open') &&
      afterMove.root !== undefined,
    json(movedSidebar.keys.filter(key => String(key).startsWith('orphan')))
  );
}

{
  const double = actionSlotsDouble();
  const snap = orphanFixture();
  snap.actions = false;
  const env = makePanelEnv({ snapshot: snap, slots: double.slots });
  env.state.toggleExpanded('orphan-handoff:b_open');
  env.state.toggleExpanded('orphan-archived-handoffs');
  env.state.toggleExpanded('orphan-handoff:b_arch');
  const rendered = renderEnv(env, WIDE);
  expect(
    'R1.4 actions:false hides every orphan write button (copy/expand stay available)',
    findByKey(rendered.root, 'orphan-handoff-copy:b_open') &&
      !findByKey(rendered.root, 'orphan-handoff-archive:b_open') &&
      !findByKey(rendered.root, 'orphan-handoff-restore:b_arch'),
    json(double.calls)
  );

  const withoutSlots = makePanelEnv({ snapshot: orphanFixture() });
  withoutSlots.state.toggleExpanded('orphan-handoff:b_open');
  const noSlotRender = renderEnv(withoutSlots, WIDE);
  expect(
    'R1.4 without any action callback the row still expands/copies read-only (no archive/restore button)',
    findByKey(noSlotRender.root, 'orphan-handoff-copy:b_open') &&
      !findByKey(noSlotRender.root, 'orphan-handoff-archive:b_open'),
    'no slots'
  );
}

{
  // Candidate filtering + three entry points + stable rows
  const double = actionSlotsDouble();
  const captured = [];
  const slots = {
    ...double.slots,
    actions: entry => {
      captured.push(entry);
      return fakeUi.ui.col({ key: 'slot-actions' }, []);
    }
  };
  const env = makePanelEnv({ snapshot: orphanFixture(), slots });
  env.state.select('ses_root');
  const props = { sessionId: 'ses_current_child', placement: 'side', width: 900, height: 720 };
  const rendered = renderEnv(env, props);
  const alphaButton = findByKey(rendered.root, 'workspace-archive-children:/data/project/alpha');
  const betaButton = findByKey(rendered.root, 'workspace-archive-children:/data/project/beta');
  const globalButton = findByKey(rendered.root, 'archive-all-children');
  expect(
    'R2.2 workspace/global archive-children buttons show candidate counts (busy/archived/current/handoff/lock excluded)',
    alphaButton?.props.text === 'Archive finished children (2)' &&
      betaButton?.props.text === 'Archive finished children (2)' &&
      globalButton?.props.text === 'Archive all finished children (4)' &&
      typeof alphaButton?.props.onPress === 'function',
    json({ alpha: alphaButton?.props?.text, beta: betaButton?.props?.text, global: globalButton?.props?.text })
  );

  press(alphaButton);
  press(betaButton);
  press(globalButton);
  const calls = double.calls.archiveChildren;
  expect(
    'R2.2 workspace buttons target only their workspace; global targets every workspace stably',
    json(calls[0]) ===
      json({
        sids: ['ses_child_grand', 'ses_child_idle'],
        opts: { scopeKey: 'workspace:/data/project/alpha', scopeLabel: 'alpha' }
      }) &&
      json(calls[1]) ===
        json({
          sids: ['ses_beta_child', 'ses_beta_cross'],
          opts: { scopeKey: 'workspace:/data/project/beta', scopeLabel: 'beta' }
        }) &&
      json(calls[2]?.sids) ===
        json(['ses_child_grand', 'ses_child_idle', 'ses_beta_child', 'ses_beta_cross']) &&
      calls[2]?.opts?.scopeKey === 'all',
    json(calls)
  );

  const actionEntry = captured.at(-1);
  expect(
    'R2.2 parent detail slot receives only multi-level descendant candidates (root excluded)',
    actionEntry &&
      json(actionEntry.childTargets.map(session => session.sid)) ===
        json(['ses_child_grand', 'ses_child_idle']),
    json(actionEntry?.childTargets?.map(session => session.sid))
  );

  // Locally selected idle child is excluded from workspace/global candidates
  // (same exclusion as the routed current session), and returns when cleared.
  double.calls.archiveChildren.length = 0;
  env.state.select('ses_child_idle');
  const selectedRender = renderEnv(env, props);
  const selectedAlpha = findByKey(selectedRender.root, 'workspace-archive-children:/data/project/alpha');
  const selectedBeta = findByKey(selectedRender.root, 'workspace-archive-children:/data/project/beta');
  const selectedGlobal = findByKey(selectedRender.root, 'archive-all-children');
  expect(
    'R2.1 locally selected child is excluded from workspace/global candidate counts',
    selectedAlpha?.props.text === 'Archive finished children (1)' &&
      selectedBeta?.props.text === 'Archive finished children (2)' &&
      selectedGlobal?.props.text === 'Archive all finished children (3)',
    json({ alpha: selectedAlpha?.props?.text, beta: selectedBeta?.props?.text, global: selectedGlobal?.props?.text })
  );
  press(selectedGlobal);
  expect(
    'R2.3 selected child is absent from the global batch target list (confirmation/RPC input)',
    json(double.calls.archiveChildren.at(-1)?.sids) ===
      json(['ses_child_grand', 'ses_beta_child', 'ses_beta_cross']) &&
      !double.calls.archiveChildren.at(-1)?.sids.includes('ses_child_idle'),
    json(double.calls.archiveChildren.at(-1))
  );
  const selectedSidebarBefore = sidebarOf(selectedRender.eachCalls);
  env.store.set({ data: clone(orphanFixture()), at: NOW + 2000 });
  const selectedPoll = renderEnv(env, props);
  const selectedSidebarAfter = sidebarOf(selectedPoll.eachCalls);
  expect(
    'R2.4 identical snapshot poll while a child is selected keeps every row key/version stable',
    json(selectedSidebarBefore.keys) === json(selectedSidebarAfter.keys) &&
      json(selectedSidebarBefore.versions) === json(selectedSidebarAfter.versions),
    `${selectedSidebarAfter.keys.length} keys`
  );
  env.state.back();
  const clearedRender = renderEnv(env, props);
  const clearedAlpha = findByKey(clearedRender.root, 'workspace-archive-children:/data/project/alpha');
  const clearedGlobal = findByKey(clearedRender.root, 'archive-all-children');
  double.calls.archiveChildren.length = 0;
  press(clearedGlobal);
  expect(
    'R2.1 clearing selection restores the idle child as a workspace/global candidate',
    clearedAlpha?.props.text === 'Archive finished children (2)' &&
      clearedGlobal?.props.text === 'Archive all finished children (4)' &&
      json(double.calls.archiveChildren.at(-1)?.sids) ===
        json(['ses_child_grand', 'ses_child_idle', 'ses_beta_child', 'ses_beta_cross']),
    json({ alpha: clearedAlpha?.props?.text, global: clearedGlobal?.props?.text, calls: double.calls.archiveChildren.at(-1) })
  );

  // Pure candidate rules (queue exclusion + cycle safe descendants).
  expect(
    'R2.1 candidate predicate excludes handoffs/locks/queue/busy/archived/current/protected or parent-less sessions',
    panelModule.isFinishedChildCandidate(
      { sid: 'x', parent: 'root', busy: false, archived: false, handoffs: [], locks: [], queue: [{ queueId: 'q' }] },
      ''
    ) === false &&
      panelModule.isFinishedChildCandidate(
        { sid: 'x', parent: 'root', busy: false, archived: false, handoffs: [], locks: [], queue: [] },
        ''
      ) === true &&
      panelModule.isFinishedChildCandidate(
        { sid: 'x', busy: false, archived: false, handoffs: [], locks: [], queue: [] },
        ''
      ) === false &&
      panelModule.isFinishedChildCandidate(
        { sid: 'x', parent: 'root', busy: false, archived: false, handoffs: [], locks: [], queue: [] },
        'x'
      ) === false &&
      panelModule.isFinishedChildCandidate(
        { sid: 'x', parent: 'root', busy: false, archived: false, protected: true, handoffs: [], locks: [], queue: [] },
        ''
      ) === false &&
      panelModule.isFinishedChildCandidate(
        { sid: 'x', parent: 'root', busy: false, archived: false, handoffs: [], locks: [], queue: [] },
        '',
        'x'
      ) === false,
    'predicate'
  );
  const cyclic = [
    {
      workspace: '/w',
      sessions: [
        { sid: 'ses_root', title: 'root', agent: 'build', busy: false, workspace: '/w', parent: 'ses_a', archived: false, handoffs: [], locks: [], queue: [] },
        { sid: 'ses_a', title: 'a', agent: 'build', busy: false, workspace: '/w', parent: 'ses_root', archived: false, handoffs: [], locks: [], queue: [] }
      ],
      archived: []
    }
  ];
  expect(
    'R2.2 descendant collection is cycle-safe and never includes the root',
    json(panelModule.descendantFinishedChildSessions(cyclic, '', 'ses_root').map(session => session.sid)) ===
      json(['ses_a'])
  );

  // Protected badge on session rows (and no archive-child candidate).
  const protectedBadgeSnap = {
    at: NOW,
    reachable: true,
    actions: true,
    sessions: [
      { sid: 'ses_prot', title: 'Protected root', agent: 'build', busy: false, workspace: '/data/project/alpha', protected: true },
      { sid: 'ses_prot_child', title: 'Protected child', agent: 'explore', busy: false, workspace: '/data/project/alpha', parent: 'ses_prot', protected: true }
    ],
    locks: [],
    handoffs: [],
    queue: []
  };
  const badgeEnv = makePanelEnv({ snapshot: protectedBadgeSnap, slots });
  const badgeRender = renderEnv(badgeEnv, WIDE);
  const protRow = findByKey(badgeRender.root, 'session-row:ses_prot');
  const protBadge = findNode(protRow, node => node.props?.key === 'badge:protected');
  expect(
    'R1.5 session row shows a [protected] badge (help panel.badgeProtected)',
    protBadge?.props?.text === '[protected]' &&
      protBadge?.props?.variant === 'danger' &&
      protBadge?.props?.help === 'protected session (archive refused)' &&
      !findByKey(badgeRender.root, 'archive-all-children'),
    json({ badge: protBadge?.props })
  );
  const badgeSidebarBefore = sidebarOf(badgeRender.eachCalls);
  const flipped = clone(protectedBadgeSnap);
  flipped.sessions[0].protected = false;
  badgeEnv.store.set({ data: flipped, at: NOW + 2000 });
  const badgeFlipped = renderEnv(badgeEnv, WIDE);
  const badgeSidebarAfter = sidebarOf(badgeFlipped.eachCalls);
  const changedBadgeRows = badgeSidebarBefore.keys.filter((key, index) => {
    const at = badgeSidebarAfter.keys.indexOf(key);
    return at >= 0 && badgeSidebarAfter.versions[at] !== badgeSidebarBefore.versions[index];
  });
  expect(
    'R1.5 changing session.protected rebuilds only that session row',
    json(changedBadgeRows) === json(['session:ses_prot']),
    json({ changedBadgeRows, before: badgeSidebarBefore.keys })
  );

  // No candidates -> no buttons.
  const baseEnv = makePanelEnv();
  const baseRender = renderEnv(baseEnv, WIDE);
  expect(
    'R2.2 no eligible candidates renders no workspace/global archive-child buttons',
    !findByKey(baseRender.root, 'archive-all-children') &&
      !findByKey(baseRender.root, 'workspace-archive-children:/data/project/alpha'),
    'no buttons'
  );

  // actions:false hides all bulk buttons.
  const offSnap = orphanFixture();
  offSnap.actions = false;
  const offEnv = makePanelEnv({ snapshot: offSnap, slots });
  const offRender = renderEnv(offEnv, props);
  expect(
    'R2.2 actions:false hides workspace/global archive-child buttons',
    !findByKey(offRender.root, 'archive-all-children') &&
      !findByKey(offRender.root, 'workspace-archive-children:/data/project/alpha') &&
      !findByKey(offRender.root, 'workspace-archive-children:/data/project/beta'),
    'actions off'
  );

  // Narrow: list shows buttons; detail hides sidebar buttons.
  env.state.back();
  const narrowNoSel = renderEnv(env, { ...props, placement: 'side', width: 600, sessionId: 'ses_current_child' });
  env.state.select('ses_root');
  const narrowDetail = renderEnv(env, { ...props, placement: 'side', width: 600, sessionId: 'ses_current_child' });
  expect(
    'R2.2 narrow layout shows sidebar entry when list is visible and hides it in detail view',
    findByKey(narrowNoSel.root, 'archive-all-children') !== undefined &&
      findByKey(narrowDetail.root, 'archive-all-children') === undefined &&
      findByKey(narrowDetail.root, 'workspace-archive-children:/data/project/alpha') === undefined,
    'narrow'
  );

  // Stable rows: identical poll stable; arming one orphan changes only its row.
  const stableEnv = makePanelEnv({ snapshot: orphanFixture(), slots: double.slots });
  const before = renderEnv(stableEnv, WIDE);
  const beforeSidebar = sidebarOf(before.eachCalls);
  stableEnv.store.set({ data: clone(orphanFixture()), at: NOW + 2000 });
  const same = renderEnv(stableEnv, WIDE);
  const sameSidebar = sidebarOf(same.eachCalls);
  expect(
    'R2.4 identical snapshot poll keeps every sidebar key/version stable (fresh objects)',
    json(beforeSidebar.keys) === json(sameSidebar.keys) &&
      json(beforeSidebar.versions) === json(sameSidebar.versions),
    `${sameSidebar.keys.length} keys`
  );
  double.state.armed = { id: 'archiveHandoff', sid: 'b_open', kind: 'handoff' };
  const armed = renderEnv(stableEnv, WIDE);
  const armedSidebar = sidebarOf(armed.eachCalls);
  const changedRows = beforeSidebar.keys.filter((key, index) => {
    const at = armedSidebar.keys.indexOf(key);
    return at >= 0 && armedSidebar.versions[at] !== beforeSidebar.versions[index];
  });
  expect(
    'R2.4 arming one orphan hand-off rebuilds only that orphan row (no unrelated rows)',
    json(changedRows) === json(['orphan-handoff:b_open']),
    json(changedRows)
  );
}

console.log('\n4. row interactions (jump / copy / narrow / selection persistence / gone)');
{
  const env = makePanelEnv();
  const rowRoot = renderEnv(env, WIDE).root;
  const row = findNode(rowRoot, node => node.props?.key === 'session-row:ses_alpha');
  const titleBox = findNode(row, node => node.props?.key === 'session-title');
  const sidBox = findNode(row, node => node.props?.key === 'session-sid');
  press(titleBox);
  expect(
    'clicking a session title jumps to that session on the snapshot server',
    env.calls.tabOpen.length === 1 &&
      json(env.calls.tabOpen[0]) === json({ server: 'srv-a', sessionId: 'ses_alpha', focus: true }),
    json(env.calls.tabOpen[0])
  );
  press(sidBox);
  expect(
    'clicking the short sid copies it and toasts success',
    env.calls.copy.length === 1 &&
      env.calls.copy[0] === 'ses_alpha' &&
      env.calls.toasts.length === 1 &&
      env.calls.toasts[0].title === 'Session id copied' &&
      env.calls.toasts[0].description === 'ses_alpha' &&
      env.calls.toasts[0].variant === 'success',
    json({ copy: env.calls.copy, toast: env.calls.toasts[0] })
  );
  env.calls.toasts.length = 0;
  env.setCopyThrows(true);
  press(sidBox);
  expect(
    'copy failure shows the error toast',
    env.calls.toasts.length === 1 &&
      env.calls.toasts[0].title === 'Could not copy the session id' &&
      env.calls.toasts[0].variant === 'error'
  );

  // detail full-sid click copies the full id
  env.setCopyThrows(false);
  env.state.select('ses_alpha');
  const detail = renderEnv(env, WIDE).root;
  const detailSid = findNode(detail, node => node.props?.key === 'detail-sid');
  env.calls.copy.length = 0;
  press(detailSid);
  expect('clicking the detail sid copies the full sid', env.calls.copy[0] === 'ses_alpha');

  // Jump failure when no server can be resolved.
  const noServerEnv = makePanelEnv({
    session: fakeSession('ses_alpha', { serverId: undefined, directory: '/data/project/alpha' }),
    source: {}
  });
  noServerEnv.calls.toasts.length = 0;
  const noServerRow = findNode(renderEnv(noServerEnv, WIDE).root, node => node.props?.key === 'session-row:ses_alpha');
  const noServerTitle = findNode(noServerRow, node => node.props?.key === 'session-title');
  press(noServerTitle);
  expect(
    'jump with no server/route shows `row.jumpFailed` and opens no tab',
    noServerEnv.calls.tabOpen.length === 0 &&
      noServerEnv.calls.toasts.length === 1 &&
      noServerEnv.calls.toasts[0].title === 'Could not open that session' &&
      noServerEnv.calls.toasts[0].description === 'ses_alpha',
    json(noServerEnv.calls.toasts[0])
  );

  // Tabs.Open returning null is a failure too (documented "could not open").
  const env2 = makePanelEnv();
  env2.setTabResult(() => null);
  const row2 = findNode(renderEnv(env2, WIDE).root, node => node.props?.key === 'session-row:ses_alpha');
  press(findNode(row2, node => node.props?.key === 'session-title'));
  expect(
    'Tabs.Open answering null surfaces the jump failure toast',
    env2.calls.toasts.length === 1 && env2.calls.toasts[0].title === 'Could not open that session'
  );
}

{
  // Layout regression (0.11.0-rc.2): root is not a scroll container; the split
  // row stretches to full height; sidebar and detail-pane are bounded,
  // independently scrollable columns; the footer stays a sibling of the split.
  const env = makePanelEnv();
  const wideRoot = renderEnv(env, WIDE).root;
  const narrowRoot = renderEnv(env, { ...NARROW, width: 600 }).root;
  const panelNode = findNode(wideRoot, node => node.props?.key === 'panel');
  const splitNode = findNode(wideRoot, node => node.props?.key === 'split');
  const sidebarWide = findNode(wideRoot, node => node.props?.key === 'sidebar');
  const detailNode = findNode(wideRoot, node => node.props?.key === 'detail-pane');
  const footerNode = findNode(wideRoot, node => node.props?.key === 'footer');
  const sidebarNarrow = findNode(narrowRoot, node => node.props?.key === 'sidebar');
  expect(
    'layout: root panel is full height without scrollY (fixed header/footer)',
    panelNode &&
      panelNode.props.h === 'full' &&
      panelNode.props.grow === 1 &&
      panelNode.props.pad === 10 &&
      panelNode.props.scrollY !== true,
    json(panelNode?.props)
  );
  expect(
    'layout: split row stretches (align stretch, minH 0, grow 1, shrink true)',
    splitNode &&
      splitNode.props.align === 'stretch' &&
      splitNode.props.minH === 0 &&
      splitNode.props.grow === 1 &&
      splitNode.props.shrink === true,
    json(splitNode?.props)
  );
  expect(
    'layout: wide sidebar is a bounded scroll column at 320px; narrow sidebar is full width',
    sidebarWide &&
      sidebarWide.props.scrollY === true &&
      sidebarWide.props.h === 'full' &&
      sidebarWide.props.minH === 0 &&
      sidebarWide.props.minW === 0 &&
      sidebarWide.props.shrink === true &&
      sidebarWide.props.w === 320 &&
      sidebarNarrow &&
      sidebarNarrow.props.w === 'full' &&
      sidebarNarrow.props.scrollY === true &&
      sidebarNarrow.props.h === 'full' &&
      sidebarNarrow.props.minH === 0,
    json({ wide: sidebarWide?.props, narrow: sidebarNarrow?.props })
  );
  expect(
    'layout: detail-pane is a bounded full-height scroll column (grow 1)',
    detailNode &&
      detailNode.props.scrollY === true &&
      detailNode.props.h === 'full' &&
      detailNode.props.minH === 0 &&
      detailNode.props.grow === 1 &&
      detailNode.props.shrink === true,
    json(detailNode?.props)
  );
  expect(
    'layout: footer is a direct child of the panel root, sibling of split (never nested in panes)',
    panelNode &&
      footerNode &&
      panelNode.children.some(child => child.props?.key === 'split') &&
      panelNode.children.some(child => child.props?.key === 'footer') &&
      !findNode(sidebarWide, node => node.props?.key === 'footer') &&
      !findNode(detailNode, node => node.props?.key === 'footer') &&
      !findNode(splitNode, node => node.props?.key === 'footer'),
    json(panelNode?.children?.map(child => child.props?.key))
  );
}

{
  // Narrow/wide breakpoint and single-column behavior.
  const env = makePanelEnv();
  const wide641 = renderEnv(env, { ...WIDE, width: 641 }).root;
  const narrow639 = renderEnv(env, { ...NARROW, width: 639 }).root;
  expect(
    'layout breakpoint: 641px keeps both panes, 639px shows list only until a selection',
    findNode(wide641, node => node.props?.key === 'sidebar') !== undefined &&
      findNode(wide641, node => node.props?.key === 'detail-pane') !== undefined &&
      findNode(narrow639, node => node.props?.key === 'sidebar') !== undefined &&
      findNode(narrow639, node => node.props?.key === 'detail-pane') === undefined
  );
  expect(
    'isNarrow: mobile placement is narrow regardless of width; 640 is narrow, 641 wide',
    panelModule.isNarrow({ placement: 'mobile', width: 1000 }) === true &&
      panelModule.isNarrow({ placement: 'side', width: 640 }) === true &&
      panelModule.isNarrow({ placement: 'side', width: 641 }) === false
  );
  env.state.select('ses_alpha');
  const narrowSelected = renderEnv(env, NARROW).root;
  const back = findNode(narrowSelected, node => node.props?.key === 'detail-back');
  expect(
    'narrow + selection shows detail only with a back button',
    findNode(narrowSelected, node => node.props?.key === 'sidebar') === undefined &&
      findNode(narrowSelected, node => node.props?.key === 'detail-pane') !== undefined &&
      collectText(back).includes('← Back to the list'),
    'narrow detail'
  );
  press(back);
  expect('back clears the selection and returns to the list', env.state.selected === null);
  const narrowList = renderEnv(env, NARROW).root;
  expect('narrow after back shows the list again', findNode(narrowList, node => node.props?.key === 'sidebar') !== undefined && findNode(narrowList, node => node.props?.key === 'detail-pane') === undefined);

  const mobileEnv = makePanelEnv();
  mobileEnv.state.select('ses_alpha');
  const mobileRoot = renderEnv(mobileEnv, { ...WIDE, placement: 'mobile' }).root;
  expect(
    'mobile placement renders the selected detail only (even at width 900)',
    findNode(mobileRoot, node => node.props?.key === 'detail-back') !== undefined &&
      findNode(mobileRoot, node => node.props?.key === 'sidebar') === undefined
  );
}

{
  // Local state survives snapshot replacement; disappearing selection toasts.
  const env = makePanelEnv();
  env.state.select('ses_alpha');
  env.state.toggleExpanded('archived:/data/project/alpha');
  env.state.toggleDecisions();
  const refreshed = baseSnapshot();
  refreshed.at = NOW + 2000;
  env.store.set({ at: refreshed.at, data: refreshed });
  expect(
    'a 2 s poll with the same entities keeps selection, archived fold and decision fold (no toast)',
    env.state.selected === 'ses_alpha' &&
      env.state.isExpanded('archived:/data/project/alpha') === true &&
      env.state.decisionOpen === true &&
      env.calls.toasts.length === 0,
    json({ selected: env.state.selected, toasts: env.calls.toasts })
  );
  const afterRefresh = renderEnv(env, WIDE).root;
  expect(
    'refreshed snapshot still renders the selected detail, expanded fold and open inbox',
    collectText(afterRefresh).includes('Alpha 主线') &&
      collectText(afterRefresh).includes('归档会话') &&
      collectText(afterRefresh).includes('▾ Decisions waiting: 2 (⚠1)')
  );

  // Poll failure (no data) is not a disappearance: selection stays during loading.
  env.store.set({ data: undefined, loading: true, error: undefined, at: 0 });
  expect('empty/loading poll does not clear the selection', env.state.selected === 'ses_alpha' && env.calls.toasts.length === 0);

  // Session gone from snapshot → selection cleared + toast.
  const withoutAlpha = baseSnapshot();
  withoutAlpha.sessions = withoutAlpha.sessions.filter(session => session.sid !== 'ses_alpha');
  env.store.set({ data: withoutAlpha, loading: false, at: NOW + 3000 });
  expect(
    'a selected session vanishing from the snapshot clears the selection and toasts `panel.selectedGone`',
    env.state.selected === null &&
      env.calls.toasts.length === 1 &&
      env.calls.toasts[0].title === 'Collab' &&
      env.calls.toasts[0].description === 'That session is no longer in the snapshot',
    json(env.calls.toasts)
  );

  // Workspace gone → workspace selection cleared + toast.
  const wsEnv = makePanelEnv();
  wsEnv.state.selectWorkspace('/data/project/alpha');
  const withoutAlphaWs = baseSnapshot();
  withoutAlphaWs.sessions = withoutAlphaWs.sessions.filter(session => session.workspace !== '/data/project/alpha');
  withoutAlphaWs.handoffs = withoutAlphaWs.handoffs.filter(handoff => handoff.workspace !== '/data/project/alpha');
  withoutAlphaWs.queue = [];
  wsEnv.store.set({ data: withoutAlphaWs, at: NOW + 3000 });
  expect(
    'a selected workspace vanishing from the snapshot clears it and toasts `panel.workspaceGone`',
    wsEnv.state.selectedWorkspace === null &&
      wsEnv.calls.toasts.length === 1 &&
      wsEnv.calls.toasts[0].description === 'That workspace is no longer in the snapshot',
    json(wsEnv.calls.toasts)
  );
}

/* ------------------------------------------------ 5. stable rows + memo */

console.log('\n5. stable rows (key / version) + memoized detail');
{
  const sidebarCallOf = eachCalls => {
    const call = eachCalls.find(entry => entry.keys.some(key => String(key).startsWith('workspace:')));
    return call;
  };
  const allRenderKeys = render => {
    const keys = [];
    for (const call of render.eachCalls) keys.push(...call.keys.map(String));
    for (const memo of render.view.memoCalls) keys.push(`memo:${memo.key}`);
    return keys;
  };

  const env = makePanelEnv();
  env.state.select('ses_alpha');

  // Baseline render (fresh view: every list is built and recorded).
  const first = renderEnv(env, WIDE);
  const firstSidebar = sidebarCallOf(first.eachCalls);
  expect(
    'sidebar is one flat keyed list with unique keys across the whole render',
    firstSidebar !== undefined &&
      (() => {
        const keys = allRenderKeys(first);
        return new Set(keys).size === keys.length;
      })(),
    `${firstSidebar?.keys.length} sidebar keys`
  );
  const firstContract = first.eachCalls.find(call => call.keys.some(key => String(key).startsWith('contract:')));
  const firstDetailLocks = first.eachCalls.find(call => call.keys.some(key => String(key).startsWith('detail-lock:')));

  // Identical content in brand-new objects → identical keys and versions.
  env.store.set({ data: clone(baseSnapshot()), at: NOW + 2000 });
  const identical = renderEnv(env, WIDE);
  const identicalSidebar = sidebarCallOf(identical.eachCalls);
  expect(
    'an identical snapshot (new object references) keeps every sidebar key and version stable',
    json(firstSidebar.keys) === json(identicalSidebar.keys) &&
      json(firstSidebar.versions) === json(identicalSidebar.versions),
    `${identicalSidebar.keys.length} keys`
  );
  const identicalContract = identical.eachCalls.find(call => call.keys.some(key => String(key).startsWith('contract:')));
  const identicalLocks = identical.eachCalls.find(call => call.keys.some(key => String(key).startsWith('detail-lock:')));
  expect(
    'contract row and detail lock keys/versions are stable across an identical snapshot',
    json(firstContract.keys) === json(identicalContract.keys) &&
      json(firstContract.versions) === json(identicalContract.versions) &&
      json(firstDetailLocks.keys) === json(identicalLocks.keys) &&
      json(firstDetailLocks.versions) === json(identicalLocks.versions)
  );

  // Memo: same version hits; contract/title/locale changes rebuild the detail.
  const view = createFakeView();
  renderEnv(env, WIDE, view);
  const memoFirst = view.memoCalls[view.memoCalls.length - 1];
  env.store.set({ data: clone(baseSnapshot()), at: NOW + 2500 });
  renderEnv(env, WIDE, view);
  const memoSecond = view.memoCalls[view.memoCalls.length - 1];
  expect(
    'detail memo misses on first render and hits on an identical snapshot (same version, not rebuilt)',
    memoFirst.key === 'detail' &&
      memoFirst.hit === false &&
      memoSecond.key === 'detail' &&
      memoSecond.hit === true,
    json({ first: memoFirst.hit, second: memoSecond.hit })
  );

  // One session title changes → only that row's version changes.
  const titleChanged = clone(baseSnapshot());
  titleChanged.sessions.find(session => session.sid === 'ses_beta').title = 'Beta 改名';
  env.store.set({ data: titleChanged, at: NOW + 3000 });
  const third = renderEnv(env, WIDE);
  const thirdSidebar = sidebarCallOf(third.eachCalls);
  const changedIndexes = firstSidebar.versions
    .map((version, index) => (version === thirdSidebar.versions[index] ? -1 : index))
    .filter(index => index >= 0);
  const betaIndex = firstSidebar.keys.indexOf('session:ses_beta');
  expect(
    'changing one session title changes only that session row version (key list unchanged)',
    json(firstSidebar.keys) === json(thirdSidebar.keys) &&
      json(changedIndexes) === json([betaIndex]),
    json({ changedIndexes, betaIndex })
  );
  const thirdContract = third.eachCalls.find(call => call.keys.some(key => String(key).startsWith('contract:')));
  expect(
    'an unselected session title change leaves the selected detail contract rows untouched',
    json(firstContract.keys) === json(thirdContract.keys) &&
      json(firstContract.versions) === json(thirdContract.versions)
  );

  // Adding a member adds only that key (the workspace counts row version may
  // change because its printed counts changed).
  const added = clone(baseSnapshot());
  added.sessions.push({
    sid: 'ses_new',
    title: '新会话',
    agent: 'build',
    busy: false,
    workspace: '/data/project/alpha'
  });
  env.store.set({ data: added, at: NOW + 4000 });
  const fourth = renderEnv(env, WIDE);
  const fourthSidebar = sidebarCallOf(fourth.eachCalls);
  const gainedKeys = fourthSidebar.keys.filter(key => !firstSidebar.keys.includes(key));
  const lostKeys = firstSidebar.keys.filter(key => !fourthSidebar.keys.includes(key));
  const otherChanged = firstSidebar.keys
    .map((key, index) => ({ key, index }))
    .filter(entry => entry.key !== 'workspace:/data/project/alpha')
    .filter(entry => firstSidebar.versions[entry.index] !== fourthSidebar.versions[fourthSidebar.keys.indexOf(entry.key)]);
  expect(
    'adding a session adds only its key; every other row keeps its version (workspace counts row updates)',
    json(gainedKeys) === json(['session:ses_new']) &&
      lostKeys.length === 0 &&
      otherChanged.length === 0 &&
      firstSidebar.versions[firstSidebar.keys.indexOf('workspace:/data/project/alpha')] !==
        fourthSidebar.versions[fourthSidebar.keys.indexOf('workspace:/data/project/alpha')],
    json({ gainedKeys, lostKeys, otherChanged: otherChanged.map(entry => entry.key) })
  );

  // Removing a session removes only its key.
  env.store.set({ data: clone(baseSnapshot()), at: NOW + 5000 });
  const fifth = renderEnv(env, WIDE);
  const fifthSidebar = sidebarCallOf(fifth.eachCalls);
  expect(
    'removing the session drops only its key',
    json(fifthSidebar.keys) === json(firstSidebar.keys),
    json(fifthSidebar.keys.filter(key => !firstSidebar.keys.includes(key)))
  );

  // Toggling archived fold: only the toggle row version changes + key exists.
  env.state.toggleExpanded('archived:/data/project/alpha');
  const folded = renderEnv(env, WIDE);
  const foldedSidebar = sidebarCallOf(folded.eachCalls);
  const toggleKey = 'archived-toggle:/data/project/alpha';
  const toggleIndex = foldedSidebar.keys.indexOf(toggleKey);
  const foldChanged = foldedSidebar.keys
    .map((key, index) => ({ key, index }))
    .filter(entry => entry.key !== toggleKey)
    .filter(entry => firstSidebar.keys.includes(entry.key) && firstSidebar.versions[firstSidebar.keys.indexOf(entry.key)] !== foldedSidebar.versions[entry.index]);
  expect(
    'expanding the archived fold changes only the toggle row version and adds session:ses_arch',
    foldedSidebar.keys.includes('session:ses_arch') &&
      foldedSidebar.versions[toggleIndex] !== firstSidebar.versions[firstSidebar.keys.indexOf(toggleKey)] &&
      foldChanged.length === 0,
    json({ toggleIndex, changed: foldChanged.map(entry => entry.key) })
  );

  // Contract change: only the selected session row + contract block change;
  // the detail memo rebuilds and only the todos contract row version changes.
  const contractChanged = clone(baseSnapshot());
  contractChanged.sessions.find(session => session.sid === 'ses_alpha').contract.todos.open = 4;
  env.store.set({ data: contractChanged, at: NOW + 6000 });
  const sixth = renderEnv(env, WIDE);
  const sixthSidebar = sidebarCallOf(sixth.eachCalls);
  const changedRows = sixthSidebar.keys
    .map((key, index) => ({ key, index }))
    .filter(entry => foldedSidebar.keys.includes(entry.key) && foldedSidebar.versions[foldedSidebar.keys.indexOf(entry.key)] !== sixthSidebar.versions[entry.index]);
  expect(
    'contract change updates only the affected session row (badge) in the sidebar',
    json(changedRows.map(entry => entry.key)) === json(['session:ses_alpha']),
    json(changedRows.map(entry => entry.key))
  );
  const sixthContract = sixth.eachCalls.find(call => call.keys.some(key => String(key).startsWith('contract:')));
  const contractChangedKeys = firstContract.keys.filter(
    (key, index) => firstContract.versions[index] !== sixthContract.versions[firstContract.keys.indexOf(key)]
  );
  expect(
    'only the todos contract row version changes (fixed order, untouched rows stable)',
    json(firstContract.keys) === json(['contract:mission', 'contract:scope', 'contract:progress', 'contract:todos', 'contract:drift']) &&
      json(contractChangedKeys) === json(['contract:todos']),
    json(contractChangedKeys)
  );
  renderEnv(env, WIDE, view);
  const memoAfterContract = view.memoCalls[view.memoCalls.length - 1];
  expect('contract change rebuilds the detail memo', memoAfterContract.key === 'detail' && memoAfterContract.hit === false, json({ hit: memoAfterContract.hit }));

  // Lock field change: only that lock row changes inside detail items.
  const lockChanged = clone(contractChanged);
  lockChanged.locks.find(lock => lock.resource === 'named:build').expiresInMs = 90000;
  env.store.set({ data: lockChanged, at: NOW + 7000 });
  const seventh = renderEnv(env, WIDE);
  const sixthDetailLocks = sixth.eachCalls.find(call => call.keys.some(key => String(key).startsWith('detail-lock:')));
  const seventhDetailLocks = seventh.eachCalls.find(call => call.keys.some(key => String(key).startsWith('detail-lock:')));
  const changedLocks = sixthDetailLocks.keys.filter(
    (key, index) => sixthDetailLocks.versions[index] !== seventhDetailLocks.versions[sixthDetailLocks.keys.indexOf(key)]
  );
  const seventhSidebar = sidebarCallOf(seventh.eachCalls);
  expect(
    'lock expiresInMs change rebuilds only that lock row; sidebar rows stay stable',
    json(changedLocks) === json(['detail-lock:named:build']) &&
      json(seventhSidebar.keys) === json(sixthSidebar.keys) &&
      json(seventhSidebar.versions) === json(sixthSidebar.versions),
    json({ changedLocks })
  );

  // Locale switch changes versions so memoized rows re-render in the new language.
  env.i18n.setLocale('zh');
  const eighth = renderEnv(env, WIDE, view);
  const eighthSidebar = sidebarCallOf(eighth.eachCalls);
  expect(
    'locale switch changes row versions and rebuilds the detail memo in the new language',
    eighthSidebar.versions.some((version, index) => version !== seventhSidebar.versions[index]) &&
      collectText(eighth.root).includes('会话契约') &&
      view.memoCalls[view.memoCalls.length - 1].key === 'detail' &&
      view.memoCalls[view.memoCalls.length - 1].hit === false,
    'locale versions'
  );
  const seventhContractRows = seventh.eachCalls.find(call => call.keys.some(key => String(key).startsWith('contract:')));
  const eighthContractRows = eighth.eachCalls.find(call => call.keys.some(key => String(key).startsWith('contract:')));
  const changedContractRows = seventhContractRows
    ? seventhContractRows.keys.filter(
        (key, index) =>
          seventhContractRows.versions[index] !==
          eighthContractRows.versions[eighthContractRows.keys.indexOf(key)]
      )
    : [];
  expect(
    'locale switch changes every contract row version and renders zh labels',
    changedContractRows.length === 5 &&
      collectText(eighth.root).includes('主线') &&
      collectText(eighth.root).includes('会话契约'),
    json(changedContractRows)
  );
}

/* ------------------------------------------ 5. sidebar protect/unprotect buttons */
{
  const protectSnap = {
    at: NOW,
    reachable: true,
    actions: true,
    index: { available: true },
    sessions: [
      { sid: 'ses_plain', title: 'Plain', agent: 'build', busy: false, workspace: '/data/project/alpha' },
      { sid: 'ses_plain_child', title: 'Plain child', agent: 'build', busy: false, workspace: '/data/project/alpha', parent: 'ses_plain' },
      { sid: 'ses_direct', title: 'Direct protected', agent: 'build', busy: false, workspace: '/data/project/alpha', protected: true, protectedDirect: true },
      { sid: 'ses_inh', title: 'Inherited protected', agent: 'explore', busy: false, workspace: '/data/project/alpha', protected: true }
    ],
    locks: [],
    handoffs: [],
    queue: []
  };
  const makeSlots = state => {
    const calls = { protect: [] };
    return {
      calls,
      slots: {
        protectSession: (sid, enable) => calls.protect.push({ sid, enable }),
        actionUi: () => state,
        sidebarVersion: scope =>
          json([
            String(scope),
            state.busy,
            state.armed && state.armed.sid === scope ? state.armed : null,
            state.enabled
          ])
      }
    };
  };
  const state = { busy: null, armed: null, enabled: true };
  const { slots, calls } = makeSlots(state);
  const env = makePanelEnv({ snapshot: protectSnap, slots });
  const rendered = renderEnv(env, WIDE);
  press(findByKey(findByKey(rendered.root, 'session-row:ses_plain'), 'session-tree-toggle'));
  const expanded = renderEnv(env, WIDE);
  const plainBtn = findByKey(expanded.root, 'session-protect:ses_plain');
  const directBtn = findByKey(expanded.root, 'session-protect:ses_direct');
  const inhBtn = findByKey(expanded.root, 'session-protect:ses_inh');
  expect(
    'session rows render Protect / Unprotect / disabled inherited-Unprotect small buttons',
    plainBtn?.props?.text === 'Protect' &&
      plainBtn?.props?.disabled === false &&
      directBtn?.props?.text === 'Unprotect' &&
      directBtn?.props?.disabled === false &&
      inhBtn?.props?.text === 'Unprotect' &&
      inhBtn?.props?.disabled === true &&
      inhBtn?.props?.help ===
        'Protected through a parent session or options — cannot unprotect from the sidebar',
    json({ plain: plainBtn?.props, direct: directBtn?.props, inh: inhBtn?.props })
  );
  press(plainBtn);
  const afterProtectClick = renderEnv(env, WIDE);
  expect(
    'pressing the parent row Protect button calls protectSession(sid, true) without selecting or collapsing its expanded tree',
    json(calls.protect) === json([{ sid: 'ses_plain', enable: true }]) &&
      env.state.selected === null &&
      env.state.isExpanded('tree:ses_plain') === true &&
      findByKey(afterProtectClick.root, 'session-row:ses_plain_child') !== undefined &&
      findByKey(afterProtectClick.root, 'session-row:ses_plain')?.props?.selected === false,
    json({
      calls: calls.protect,
      selected: env.state.selected,
      expanded: env.state.isExpanded('tree:ses_plain'),
      childVisible: findByKey(afterProtectClick.root, 'session-row:ses_plain_child') !== undefined
    })
  );
  press(directBtn);
  expect(
    'pressing a direct protected row Unprotect button calls protectSession(sid, false)',
    json(calls.protect.at(-1)) === json({ sid: 'ses_direct', enable: false }),
    json(calls.protect)
  );

  // Stable rows: identical poll stable; arming one row changes only that row.
  const before = renderEnv(env, WIDE);
  const beforeSidebar = sidebarOf(before.eachCalls);
  env.store.set({ data: clone(protectSnap), at: NOW + 2000 });
  const same = renderEnv(env, WIDE);
  const sameSidebar = sidebarOf(same.eachCalls);
  expect(
    'identical protect snapshot poll keeps every sidebar key/version stable',
    json(beforeSidebar.keys) === json(sameSidebar.keys) &&
      json(beforeSidebar.versions) === json(sameSidebar.versions),
    `${sameSidebar.keys.length} keys`
  );
  state.armed = { id: 'protect', sid: 'ses_plain', kind: 'session' };
  const armed = renderEnv(env, WIDE);
  const armedSidebar = sidebarOf(armed.eachCalls);
  const changedRows = beforeSidebar.keys.filter((key, index) => {
    const at = armedSidebar.keys.indexOf(key);
    return at >= 0 && armedSidebar.versions[at] !== beforeSidebar.versions[index];
  });
  expect(
    'arming Protect on one session row rebuilds only that row and shows the armed label',
    json(changedRows) === json(['session:ses_plain']) &&
      findByKey(armed.root, 'session-protect:ses_plain')?.props?.text === 'Click again: Protect' &&
      findByKey(armed.root, 'session-protect:ses_direct')?.props?.text === 'Unprotect',
    json(changedRows)
  );
  state.armed = null;

  // protectedDirect flip rebuilds only that row and toggles the button state.
  const flipped = clone(protectSnap);
  flipped.sessions.find(session => session.sid === 'ses_direct').protectedDirect = false;
  env.store.set({ data: flipped, at: NOW + 4000 });
  const directOff = renderEnv(env, WIDE);
  const directOffSidebar = sidebarOf(directOff.eachCalls);
  const changedFlip = beforeSidebar.keys.filter((key, index) => {
    const at = directOffSidebar.keys.indexOf(key);
    return at >= 0 && directOffSidebar.versions[at] !== beforeSidebar.versions[index];
  });
  expect(
    'flipping protectedDirect rebuilds only that session row and disables its Unprotect button',
    json(changedFlip) === json(['session:ses_direct']) &&
      findByKey(directOff.root, 'session-protect:ses_direct')?.props?.disabled === true,
    json(changedFlip)
  );

  // actions:false hides every row protect button (and keeps read-only rows).
  const offSnap = clone(protectSnap);
  offSnap.actions = false;
  const offEnv = makePanelEnv({ snapshot: offSnap, slots });
  const offRendered = renderEnv(offEnv, WIDE);
  expect(
    'actions:false hides all sidebar protect/unprotect buttons',
    !findByKey(offRendered.root, 'session-protect:ses_plain') &&
      !findByKey(offRendered.root, 'session-protect:ses_direct') &&
      !findByKey(offRendered.root, 'session-protect:ses_inh'),
    'actions off'
  );

  // zh labels.
  const zhState = { busy: null, armed: null, enabled: true };
  const zhSlots = makeSlots(zhState);
  const zhEnv = makePanelEnv({ snapshot: protectSnap, slots: zhSlots.slots, locale: 'zh' });
  const zhRendered = renderEnv(zhEnv, WIDE);
  expect(
    'zh locale renders 保护 / 解除保护 / inherited help from the catalog',
    findByKey(zhRendered.root, 'session-protect:ses_plain')?.props?.text === '保护' &&
      findByKey(zhRendered.root, 'session-protect:ses_direct')?.props?.text === '解除保护' &&
      findByKey(zhRendered.root, 'session-protect:ses_inh')?.props?.help ===
        '受父会话继承或 options 保护，不能在侧栏解除',
    json({
      plain: findByKey(zhRendered.root, 'session-protect:ses_plain')?.props?.text,
      direct: findByKey(zhRendered.root, 'session-protect:ses_direct')?.props?.text,
      help: findByKey(zhRendered.root, 'session-protect:ses_inh')?.props?.help
    })
  );
}

/* ------------------------------------------------------------------ summary */

const failed = checks.filter(check => !check.ok);
console.log(`\n=== ${checks.length - failed.length}/${checks.length} checks passed`);
if (failed.length) {
  for (const check of failed) console.log(`FAIL: ${check.title}`);
  process.exit(1);
}
process.exit(0);
