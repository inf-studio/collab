# OpenCode 2.6.4 Psychoscript GUI 插件调研记录

日期：2026-12-19。来源：本机日志、`@opencode/plugin@2.6.4` npm 包、OpenCode CLI 2.6.4 二进制字符串。

## 1. 2.6.4 现场证据

- 本机 `opencode --version` = `2.6.4`；`~/.local/share/opencode/log/opencode.log` 反复出现：
  ```
  message="legacy Electron .cjs GUI bundle is no longer supported; migrate to Psychoscript plugin.toml"
  pluginID=collab file=.../@inf-studio/collab@0.10.0/.../dist/gui-experimental.cjs
  ```
- `GET /api/plugin?location[directory]=/data/project/collab`：
  ```json
  { "id": "collab", "features": { "server": true, "tui": true }, "state": { "status": "active" } }
  ```
  → `gui` 特征缺失。server 插件（29 工具）和 TUI 仍被识别。

## 2. 新格式规则（宿主二进制 + `@opencode/plugin@2.6.4`）

取包方式：
```bash
mkdir -p /tmp/opencode/plugin264 && cd /tmp/opencode/plugin264
npm pack @opencode/plugin@2.6.4 && tar xzf opencode-plugin-2.6.4.tgz
```
包内 `gui-experimental/`：`opencode.d.ts`（contract 1.22 全量声明）、
`types/{plugin,ui}.d.ts`、`plugin.schema.json`、`tsconfig.json`。

- `package.json` 的 `exports["./gui-experimental"]` 必须直接指向 `plugin.toml`
  （README：no dual export）。宿主会拒绝 legacy-cjs，只认 basename 为 `plugin.toml` 的 manifest。
- `plugin.toml` 由 `plugin.schema.json`（title: `OpenCode plugin manifest (contract 1.22)`）约束：
  - 必填：`id`（`^[a-z][a-z0-9-]{0,63}$`）、`name`、`version`（semver）、`contract`（如 `"1.22"`）。
  - 可选：`entry`（默认 `init.js`；`.js|.jsx|.ts|.tsx`）、`app`、`os`、`channels`、
    `capabilities`（枚举含 `server-rpc`）、`description`、`authors`、`homepage`、`license`、
    `stores`、`settings_search`。
  - capabilities 注释：第三方/包插件默认拒绝，特权调用必须申报；`Server.RpcAsync` 标了
    `@capability server-rpc`。
- 入口运行在 Psychoscript（无 Node fs / DOM）：
  - `require("@opencode/plugin")` → `PluginLibrary`，`plugin.defineWindow(setup)`；
  - `require("@opencode/ui")` 或 `@rune/ui` → `ui.*` 构造 UI 节点；
  - 支持 `module.exports`、相对 `require("./...")` / `@self/*`；
  - 支持零构建 `.tsx`/`.jsx`（JSX 自动降级到 `__rune_jsx`/`__rune_frag`），也支持普通 JS。
- 文案：插件目录 `locales/<localeId>.json`（flat object）；`ctx.GetService("I18n").T(key,args)`
  支持 `{{name}}` 与 count 复数。
- 图标：插件目录 `icons/<name>.svg`（`IconName` 支持 `<plugin>:<name>` 或文件名）。

## 3. 旧 GUI → 新 API 映射（已核对声明）

| 旧（2.3 `@opencode/plugin/gui`） | 新（2.6.4 Psychoscript） |
|---|---|
| `Plugin.define({ setup(ctx) })` | `plugin.defineWindow((ctx) => { ... })` |
| `ctx.add(Panel, {...})` | `ctx.AddPanel({ id, title, icon, order, width, mobile, list?, render(view, props) })` |
| `ctx.add(MenuItem, () => ({ menu:'session.panel', ... }))` | `ctx.AddMenuItem({ menu:'session.panel', id, title, icon, opened, run })` |
| `ctx.add(Command, () => ({ id, title, bind, slash, enabled, run }))` | `ctx.AddCommand({ id, title, description, keywords, group, section, bind, slash:{name}, enabled, run })` |
| `ctx.add(TitlebarItem, () => ({ id, label, icon, run }))` | `ctx.AddTitlebarItem({ id, show: () => ({ label, title, icon }) \| null, run })` |
| `ctx.add(ComposerPill, { show, rows })` | `ctx.AddComposerPill({ id, order, show, renderMenu? })` |
| `ctx.add(Slot, { at:'session.header', render })` | `ctx.AddSlot({ id, at:'session.header', order, render(view, props) })` |
| `Style`/`CSS` 类名 | `ui.*` 节点 + 样式 props（`UiBoxProps` 等，语义 token 配色） |
| 内联 SVG 关系图 | `ui.canvas`（contract 1.22 新增：declarative shapes + pointer/scroll） |
| `createSignal/createStore/createMemo` | `ctx.CreateSignal()` → `Signal.Fire/Version`；`view.Memo(key, version, build)`；`view.each(items, key, version, build)` |
| `ctx.client` RPC | `ctx.GetService("Server").RpcAsync(rpcId, method, input, options)`（`POST /api/rpc/<id>/<method>`） |
| `ctx.sessions.current()/list()` | `ctx.GetService("Sessions").Routed()/List()` |
| `ctx.layout.open(...)` | `ctx.GetService("Layout").OpenPanel(panelId, options)` / `PanelState` |
| `ctx.toast.show` | `ctx.GetService("Toast").Show/Info/Success/Error` |
| `ctx.dialogs` 确认/输入 | `ctx.GetService("Dialog").ConfirmAsync/PromptAsync` |
| `ctx.t` / 内联 i18n | `ctx.GetService("I18n").T(key,args)` + `locales/*.json` |
| `PanelView` render props | `PanelSpec.render(view, props)`，`props = { sessionId, directory, placement, width, height, active, pane, compact, ... }` |

### 关键签名摘录

```ts
interface PluginLibrary {
  readonly contract: string;
  defineWindow<TOptions>(setup: (ctx: WindowContext<TOptions>) => void): PluginHalf;
}
interface WindowContext {
  readonly id: string; readonly contract: string;
  readonly options: Readonly<TOptions>;
  readonly services: WindowServices;
  GetService(name: "Server"): ServerService;
  // ... Sessions/Layout/Toast/Dialog/I18n/App/...
  CreateSignal<T extends unknown[] = any[]>(): ScriptSignal<T>;
  AddCommand(spec: CommandSpec): Contribution;
  AddPanel(spec: PanelSpec): Contribution;
  AddMenuItem(spec: MenuItemSpec): Contribution;
  AddTitlebarItem(spec: TitlebarItemSpec): Contribution;
  AddComposerPill(spec: ComposerPillSpec): Contribution;
  AddSlot<K extends SlotName>(spec: SlotSpec<K>): Contribution;
}
interface ScriptSignal<T> { Fire(...args: T): void; Version(): number; Connect(cb): Connection; }
interface View {
  readonly dark: boolean;
  Memo(key: string, version: MemoVersion, build: () => UiNode | null | undefined): UiNode | null;
  Handler(callback: UiHandler): UiHandler;
}
interface ServerService {
  RequestAsync<T>(method: HttpMethod, path: string, body?: any, options?: ServerRequestOptions): Promise<ServerResponse<T>>;
  Resource<T>(path: string, version: MemoVersion, ...): Resource<T>;
  // @capability server-rpc
  RpcAsync<T, TInput>(rpcId: string, method: string, input?: TInput, options?: ServerRequestOptions): Promise<ServerResponse<T>>;
}
interface UiLibrary {
  box/row/col/frame/spacer/divider/text/rich/icon/image/...;
  button/iconButton/field/select/segmented/tabs/collapsible/badge/pill/...;
  canvas(props: UiCanvasProps, children?): UiNode;  // since 1.22
  each<T>(items, key, version, build): UiNode[];
  h: typeof __rune_jsx;
}
```

- `ServerService` 注释：面板在哪个服务器的 tab 里就与该服务器的 server 通信（自动按路由会话的
  server，不再需要旧 `sourceFor` 的 client 切换逻辑）。
- `ctx.CreateSignal().Fire()` 会「加 version 并让窗口重绘」；`Contribution.Refresh()` 可要求宿主重新
  调用 `show/list/render`。
- `TitlebarItemSpec.show` 在 `Contribution.Refresh()` 或插件 signal 触发后重新求值。
- 声明里还有 `ui.virtualList`、`ui.table`、`ui.tree`、`ui.splitPane` 等可用；`ui.canvas` 支持
  declarative shapes（lines/polylines/polygons/rounded rects/circles/arcs/SVG paths）+ 指针/滚轮。

## 4. 旧 GUI 模块依赖（迁移时需要搬到 `gui/` 或用捆绑）

`src/gui.tsx`（2366 行）import 的纯逻辑：
- `src/core/board.ts`（buildBoard / boardOrphans）
- `src/core/stable-rows.ts`（Solid 专用，新 API 改用 `view.each`/`view.Memo`）
- `src/core/contract-view.ts`、`decision-view.ts`
- `src/core/graph.ts`、`graph-layout.ts`
- `src/core/counts.ts`
- `src/rpc.ts` 的 `CollabState` 契约与 `Snapshot*` 类型

## 5. 待验证风险

- 旧日志出现 `POST /api/rpc/collab.state/snapshot` 返回 400 的记录（12-16/17）；新 GUI 用
  `RpcAsync` 时 P1/P2 要先在 2.6.4 验证入参/响应格式（server 契约不动，只在 GUI 层适配）。
- Psychoscript 相对 `require` 与 `locales/` 的实际解析、`Server.RpcAsync` 的
  `ServerResponse<T>` 解包形状（`{ data }` 或 `{ result }`）需要 P1 真机/桩验证。
- 本地未发布包如何装进 2.6.4 做 P1 冒烟（`opencode plugin add` 只接受 registry/git spec，
  可能需要临时本地包装进隔离 HOME，或先升 dev 版本测试宿主加载；P1 时确认）。
