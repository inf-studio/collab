# Design — Desktop GUI 迁移到 2.6.x Psychoscript

## 1. 背景与约束

- OpenCode 2.6.x 的 Desktop 只加载 Psychoscript GUI 插件（`./gui-experimental` → `plugin.toml`），
  旧 Electron `.cjs` bundle 在 server 侧解析时被直接丢弃（`gui` 特征缺失，日志 WARN）。
- 2.6.4 仍正常加载 server 插件与 TUI；`collab.state` RPC 契约与 29 个工具不变。
- 新 GUI 可通过 `Server.RpcAsync("collab.state", method, input)` 复用现有 RPC，但需要
  manifest 声明 `capabilities = ["server-rpc"]`。
- 团队已定：全量迁移（关系图用 `ui.canvas` 保真）；0.11.0 只支持 ≥2.6.x；旧 GUI 保留到真机验收后删除；
  先发 `0.11.0-rc.1`（`next`）再发 `0.11.0`（`latest`）。

## 2. 包结构与边界

```
gui/
  plugin.toml            # id=collab, contract="1.22", entry="init.js", capabilities=["server-rpc"]
  init.js                # module.exports = plugin.defineWindow(setup)
  lib/store.js           # 窗口级快照 store、RPC、2s 轮询、signal
  lib/board.js           # 从 src/core/board.ts 迁出的纯派生（或构建生成，见 §4）
  lib/graph-layout.js    # 从 src/core/graph-layout.ts 迁出（纯算术）
  lib/contract-view.js / decision-view.js / counts.js / graph.js
  lib/panel.js           # Panel 渲染树（看板、详情、契约块、决策清单、孤儿行）
  lib/graph.js           # ui.canvas 渲染与 zoom/pan/select/hover
  lib/entries.js         # 命令 / 菜单 / 标题栏 / composer pill / session.header
  locales/en.json
  locales/zh.json
  tsconfig.json          # extends @opencode/plugin/gui-experimental/tsconfig.json
```

- `package.json`：
  - `exports["./gui-experimental"] = "./gui/plugin.toml"`（删除对 `dist/gui-experimental.cjs` 的导出）。
  - `files` 增加 `"gui"`。
  - `devDependencies["@opencode/plugin"]` 升到 `^2.6.4`（类型/声明用于 checkJs；运行时宿主提供）。
  - `scripts.build` 不再构建旧 GUI `.cjs`（移除 `vp build -c vite.gui.config.ts`）；
    TUI 构建（`vite.tui.config.ts`）与 server `vp pack` 不变。
  - `scripts.test` 的旧 `gui-entry.mjs`/`gui-panel.mjs` 在验收前保留（若依赖旧构建产物，可在验收前
    单独运行或保留一个仅测试用的构建步骤；删除点在 R10）。
- 新 GUI 不引入第二套打包链：`gui/` 零构建 JS（CommonJS `require`/`module.exports`）直接发布。
  不写 JSX，统一用 `ui.box/row/col/text/button/...` 构造节点，避免 JSX 运行时差异与测试加载成本；
  `gui/tsconfig.json` 以 `allowJs + checkJs` 复用 `opencode.d.ts` 做静态检查。

## 3. 数据流与生命周期

### 3.1 窗口级 store（`gui/lib/store.js`）

每个 `setup(ctx)` 创建一个 store，供 Panel / Header / Titlebar / ComposerPill 共用（与旧版一致，
一个窗口一个轮询、一拍一个 RPC）：

- 状态：`{ at, data?: Snapshot, error?, loading, sourceKey }` + 一个 `ctx.CreateSignal()` `changed`。
- 轮询：`setInterval(..., 2000)`；`start()` 前检查（已有 timer / 无 routed session / 正在飞）；
  `task.signal.addEventListener('abort', ...)` 或等价清理钩子清 timer。
- 路由变化：`Sessions.RoutedChanged.Connect(...)`（或 `Sessions.Changed`）→ 记下旧 sourceKey，
  **立即** `load()`；迟到的旧 sourceKey 响应被丢弃（避免切会话串台）。
- RPC：`const { Server, Sessions } = ctx.services`；
  `Server.RpcAsync('collab.state', 'snapshot', { workspace, session })`；`options.server` 缺省即
  路由会话所在 server（与新 API 语义一致）；按实际返回形状解包（`ServerResponse<T>` 的 `data`
  字段需 P1/P2 用真机确认）。错误 → `error = describe(err)`，保留旧 data 并标可达性。
- 响应发布：把新 snapshot 写入 store 后 `changed.Fire()`；`view.Memo` 的 version 用
  `changed.Version()` 或 store 版本号，保证宿主只在数据变时重建对应子树。
- 写操作：`performAction(ctx, action, target, payload)` → `Server.RpcAsync('collab.state', action, ...)`
  → toast 结果 → 触发 `load()` 刷新；所有写操作前用 `Dialog.ConfirmAsync`/`PromptAsync`。

### 3.2 渲染与稳定行

- 新 API 是声明式树：`render(view, props)` 返回 `UiNode`，宿主按 `view.Memo(key, version, build)`
  与 `view.each(items, key, version, build)` 复用子树。
- 稳定行对应旧 `createStableRows` 的语义：
  - 列表用 `view.each(list, item => key, item => versionOf(item), item => row(view, item))`；
  - key：workspace 路径 / session `sid` / spawn `sid` / lock `resource` / handoff `bid` / queue `queueId`；
  - version：该行真正读到的字段的稳定摘要（如 JSON 字符串或逐字段拼接），成员不在时旧行自然移除；
  - 单行内部再用 `view.Memo('row:'+key, versionOf(row), ...)` 局部刷新；禁止按 index 复用。
- 关系图：`ui.canvas` 画 640×360 坐标系内的 boxes/edges/labels（保持 `graph-layout.ts` 的
  `GRAPH_VIEW`、环半径、label 截断、非重叠 fallback、zoom/pan 钳制语义）；`onPointer`/`onWheel`
  写本地 zoom/pan signal 并 `changed.Fire()` 重绘；点击节点更新选中 session，悬停高亮相关边。
  交互回调遵循 `UiSurface/Canvas` 事件字段（`x/y/nx/ny/button` 等，P3 以声明为准）。
- 文案：`const t = (...args) => ctx.GetService('I18n').T(key, args)`；`locales/en.json`、
  `locales/zh.json` 覆盖旧 GUI 的所有 key（含 `panel.*`、`header.*`、`pill.*`、`row.*`、`action.*`、
  `probe.*`、`command.*`、`titlebar.*`）。

## 4. 纯逻辑复用策略

`src/core` 的纯模块（board / graph / graph-layout / contract-view / decision-view / counts /
freeze-pure）目前由旧 `src/gui.tsx` 与 TUI/server 共用。新 GUI 运行在 Psychoscript 沙箱，不能
`require` 包外的 TS/ESM，也不能假定 Node 模块解析。采用：

- **方案 A（推荐，P2 落地）**：新增一个小构建脚本（用已有 esbuild/vite-plus 能力）把上述纯模块
  打包为 `gui/lib/core.js`（CJS 单文件，零外部运行时依赖，仅编译期内联），`pnpm build` 生成并在
  publish 前保证存在；测试用同一产物做 parity 校验。若 build 不可用/体积过大，退回方案 B。
- **方案 B（保底）**：把纯模块移植为 `gui/lib/*.js`，并在测试中用相同 fixture 对拍
  `src/core/*.ts` 与 `gui/lib/*.js` 输出，防止语义漂移。

无论 A/B，`src/core` 保持为业务真源，不在 GUI 里重新发明派生规则。

## 5. 贡献点映射与入口

`init.js` 的 `setup(ctx)` 中：

1. 创建 store 与 `startPolling`/`stopPolling`，监听 `Sessions.RoutedChanged`。
2. `ctx.AddPanel({ id: 'main', title: t('panel.title'), icon: 'lock', mobile: {...}, fallback: true,
   list: (sessionId, open) => (autoOpen || open.includes('main') ? [tab] : []),
   render: (view, props) => panel(view, props, store) })`。
   - `list` 签名是 `(sessionId, open)`；`autoOpen = ctx.options?.autoOpen !== false`。
3. `ctx.AddMenuItem({ menu: 'session.panel', id: 'open', title: t('panel.open'), icon: 'lock',
   opened: sessionId => Layout.PanelState('collab:main', sessionId) === 'open',
   run: sessionId => Layout.OpenPanel('collab:main', { sessionId? }) })`（实际 options 字段按
   `OpenPanelOptions` 声明：使用 `panelId = 'main'` 或 `'collab:main'`；`Layout.OpenPanel` 默认当前
   routed session，显式传 sessionId 需按其字段核对）。
4. `ctx.AddCommand({ id: 'open', title: t('command.open'), description, keywords, group,
   section: 'navigation', bind: 'mod+shift+l', slash: { name: 'collab' },
   enabled: () => !!Sessions.Routed(), run: () => { const s = Sessions.Routed();
   if (s) Layout.OpenPanel('main', ...); else probeToast(); } })`。
5. `ctx.AddTitlebarItem({ id: 'status', show: () => ({ label: data ? `collab ${counts}` : 'collab',
   title: t('titlebar.title'), icon: 'lock' }), run: ... })`；数据变化时 `changed.Fire()` 让宿主重取。
6. `ctx.AddSlot({ id: 'header', at: 'session.header', order: 20,
   render: (view, props) => headerCounts(view, props, store) })`（`props.sessionId` 等）。
7. `ctx.AddComposerPill({ id: 'collab', order: 20, show: props => pillView(store, props.sessionId) })`。

探针 toast 使用 `ctx.app` 等新 API 字段需替换为 `App` service/`ctx.contract`；展示 `PLUGIN_VERSION`、
plugin id、panel key、app version/platform（新 API 用 `App` service/`contract` 可得字段，缺失则省略）。

## 6. 测试设计

新增 `test/gui-psycho.mjs`（暂名），不依赖真实宿主：

- **vm CommonJS loader**：读取 `gui/init.js` 及其相对 `require('./...')`，在 `vm` 中用自定义
  `require` 注入 stub `@opencode/plugin` / `@opencode/ui` / `@rpc`；模块正常 `module.exports`。
- **fake ui**：每个 `ui.*` 返回 `{ type, props, children }`；`ui.each` 返回 keyed 列表描述；
  断言渲染树结构与文案。
- **fake ctx**：记录 `AddPanel/AddCommand/AddMenuItem/AddTitlebarItem/AddComposerPill/AddSlot`；
  `CreateSignal` 返回可 `Fire/Version/Connect` 的对象；services 提供可编程 `Sessions`、`Server.RpcAsync`、
  `Layout`、`Toast`、`Dialog.ConfirmAsync/PromptAsync`、`I18n.T`、`App`。
- 用例：
  1. manifest 校验（python3 `tomllib` 解析 + 对照 `plugin.schema.json` 必填/枚举），
     `package.json` export 指向 `gui/plugin.toml`。
  2. 注册 6 类贡献且 id/菜单/键位/斜杠正确；无 routed session 时命令/标题栏触发探针 toast。
  3. 轮询：2s 一次、单飞、切 session 立即重载、旧响应丢弃、卸载清 timer。
  4. 快照 → 看板树：分组/archived/spawned/孤儿行/契约徽标/决策清单/详情字段齐全。
  5. 稳定 keyed 语义：数据刷新但成员/字段不变 → key+version 不变；单行字段变只该行 version 变；
     成员增删只增删对应 key。
  6. 操作：确认框取消不发 RPC；确认后调用正确 RPC 方法/入参、toast、触发刷新。
  7. 关系图：layout 输出与 `graph-layout.ts` 一致；zoom/pan 钳制；点节点改选中；hover 高亮。
  8. i18n：en/zh 每个被引用 key 都存在；切换语言文案变化。
- P1 真机（或本机 2.6.4 CLI）冒烟：安装最小包 → `/api/plugin` `features.gui:true`，logs 无 legacy warning。

## 7. 发布与回滚

- 版本：`0.11.0-rc.1`（`next`）→ 真机验收 → `0.11.0`（`latest`）。
- 旧 `0.10.x` 保持发布不动；`latest` 只在 0.11.0 验收后切换。
- 回滚点：
  - P1 后若不通过：不发布，保留旧代码；`git revert` 本任务提交即可。
  - rc.1 后若真机异常：`npm dist-tag` 把 `latest` 留在 `0.10.0`，修 rc.2；必要时把
    `./gui-experimental` 临时指回无非旧宿主不可用，故以 rc 线修复为主。
  - 旧 GUI 删除只在 0.11.0 真机确认后做（单独提交，便于回滚）。
