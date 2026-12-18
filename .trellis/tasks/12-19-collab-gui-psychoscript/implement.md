# Implement — Desktop GUI 迁移到 2.6.x Psychoscript（0.11.0）

> 顺序执行；每阶段末尾有验证与 review gate。实现期间不改 `src/index.ts`、`src/core/**` 业务逻辑、
> `src/tui.tsx`（除非发现纯复用所需的构建脚本，写入单独的 `scripts/`）。

## P0 准备（已完成）
- [x] 调研 2.6.4 日志 + `@opencode/plugin@2.6.4` 声明，记录见 `research/psychoscript-264.md`。
- [x] 决策确认：全量迁移 / `ui.canvas` 保真 / 先 `0.11.0-rc.1` / 旧 GUI 验收后删。

## P1 骨架冒烟

目标：让 2.6.4 宿主真正加载 collab 的新 GUI manifest，并看到最小 Panel。

- [x] 新增 `gui/plugin.toml`（id=collab, name, version=0.11.0-rc.1, contract=1.22,
      entry=init.js, capabilities=["server-rpc"]）。
- [x] 新增 `gui/init.js` 最小实现：`require("@opencode/plugin").defineWindow` + `ctx.AddPanel`
      （一个简单文本 + `ctx.AddCommand` 打开），不接 RPC。
- [x] `package.json`：`exports["./gui-experimental"] = "./gui/plugin.toml"`；`files` 加 `gui`；
      `devDependencies["@opencode/plugin"]` 升 `^2.6.4`；保留旧 `src/gui.tsx`/`vite.gui.config.ts`
      （验收后删）。新增 `@opencode/plugin-legacy`（2.3.0 别名）仅用于旧 GUI 构建/测试与
      tsconfig paths（`vite.gui.config.ts`、`test/gui-entry.mjs`、`test/gui-panel.mjs` 指向 legacy）。
- [x] `gui/tsconfig.json`（extends `@opencode/plugin/gui-experimental/tsconfig.json`）并确保
      `pnpm install` 后 `tsc --noEmit -p gui` 可跑。
- [x] 用 `pnpm pack` 产物或隔离 HOME 验证 2.6.4 宿主加载 GUI：
      `/api/plugin` 中 `features.gui:true`，日志无 `legacy Electron .cjs`。
      （隔离 HOME 本地目录插件 `plugins: ["/data/project/collab"]` + 独立 `opencode serve`：
      `features.gui:true`、`GET /api/plugin/gui?id=collab` 返回 `gui/plugin.toml` descriptor，
      日志无 legacy 警告；`opencode plugin add` 拒绝本地 tarball。）

P1 结果：`pnpm build` / `pnpm typecheck` / `pnpm test`（18 套全绿）/ `check-skill` 通过；
`package.json` 版本仍 0.10.0，manifest 写 `0.11.0-rc.1`，P5 统一 bump。

验证：
```bash
cd /data/project/collab
pnpm install
pnpm typecheck
node -e "const p=require('./gui/plugin.toml')" 2>/dev/null || true
```
（manifest 用 Python tomllib 或测试脚本校验。）

Gate：P1 加载失败则停在此处，先修 manifest/exports 再进 P2。

## P2 数据层 + 纯逻辑

- [x] `gui/lib/store.js`：快照 store（`ctx.CreateSignal`）、2s 单轮询、单飞、路由变化立即重载、
      sourceKey 防串台、卸载清理、`Server.RpcAsync` 解包与错误态；含 `performAction` 写 helper 备 P4 用。
- [x] 确认 `ServerResponse` 实际形状与 `RpcAsync` 入参；若 2.6.4 的 400 问题复现，只在 GUI 层
      修正入参/解包，不改 server 契约。实测隔离 serve：`POST /api/rpc/collab.state/snapshot`
      body `{"input":{...}}` → `200 {"output":{...}}`；`unwrapRpc` 双兼容 `{output}` 信封与已解包快照。
- [x] 纯逻辑复用（方案 A 构建 `gui/lib/core.js`）：`scripts/gui-core-entry.ts` +
      `scripts/build-gui-core.mjs`（vite lib CJS 单文件，零外部/node 依赖；生成物提交，构建确定性重写）；
      board / boardOrphans / contract-view / decision-view / counts / graph / graph-layout / freeze-pure；
      `test/gui-psycho.mjs` 做 parity 对比 `src/core/*.ts`。
- [x] 新测试骨架 `test/gui-psycho.mjs`（vm loader + fake plugin/ui/ctx/services + fake clock）65 项通过，
      已接入 `pnpm test`（共 19 个套件）；`tsc --noEmit -p gui` 通过（exclude 生成物 core.js）。

验证：`node test/gui-psycho.mjs`（数据层用例）+ `node test/board-shape.mjs` 等旧套件。

## P3 只读 UI + 全部入口

- [x] `gui/lib/panel.js`：看板双栏（`props.width`/窄屏）、工作区/会话分组、archived 折叠、
      spawned、孤儿行、契约徽标与详情、决策清单、状态行、只读提示；稳定行用 `view.each` + `view.Memo`
      （flat keyed 列表 + 行 version JSON；P4 图/操作行预留 `deps.slots.graph/actions`）。
- [x] 入口：Panel（autoOpen + include list）、`+` 菜单、`collab.open` 命令（`mod+shift+l`、`/collab`、
      无会话探针 toast）、标题栏 `collab N` pill、`session.header` 计数条、composer pill
      （`gui/lib/entries.js` + `interact.js`；store 加 `Sessions.Changed` 让会话稍后出现也能启动轮询）。
- [x] i18n：`locales/en.json`、`locales/zh.json` 覆盖旧 key（各 106 key、集合一致）；`I18n.T` 接线。
- [x] 渲染测试补齐（`test/gui-psycho-panel.mjs` 112 项：结构、稳定行、入口、i18n）。
      `pnpm test` 20 套全绿；`tsc --noEmit -p gui` 通过；隔离 2.6.4 serve `features.gui:true` 无 legacy 警告。

验证：`node test/gui-psycho.mjs`；2.6.4 本地/隔离环境冒烟看到全部入口。

## P4 交互：关系图 + 写操作

- [x] `gui/lib/graph.js`：`ui.canvas` 关系图（布局/边/标签/`+N`、zoom 0.6–2.5、pan 钳制、
      点击选中、悬停高亮、折叠 hidden 两遍边扫描、400ms 空白双击复位）；全部走 `gui/lib/core.js`
      的 `buildGraph`/`layoutGraph`/`zoomBy`/`clampPan`/`viewBoxOf`；状态跨轮询保留。
- [x] 操作行（`gui/lib/actions.js`）：escalate / freeze / unfreeze / archive 的确认
      （`Dialog.ConfirmAsync`/`PromptAsync` 真实字段；无 Dialog 两击 armed 回退）、
      `performAction` RPC 写调用、toast、成功刷新看板；`snapshot.actions === false` 隐藏。
- [x] 滚动与稳定行交互回归：轮询不重置滚动（keyed version 不变时不重建）；详情 `slots.version`
      纳入 graph/action 本地状态；面板详情顺序 header → contract → graph → actions → items。
      测试 `test/gui-psycho-p4.mjs` 71 项；全套 22 套全绿；`tsc --noEmit -p gui` 通过；
      隔离 2.6.4 serve `features.gui:true` 无 legacy 警告。

验证：`node test/gui-psycho.mjs`；真机点一遍写操作（只读/沙箱目标）。

## P5 门禁、RC 发布、真机验收、转正与清理

- [x] 独立冷上下文复核（`trellis-check`）：3 个必改项（`ui.canvas.viewBox` 二元组 + shapes 平移、`PanelState.listed` 视为打开、
  locale 纳入 actions/契约行/图 memo）已由实现修复于 `e2c7de0`，复审通过；同时补 `OpenPanelOptions.instance` 与
  `App.VisibilityChanged` 隐藏暂停轮询。
- [x] `pnpm test` 全绿（新增 GUI 测试 + 旧 18 套；旧 GUI 测试在删除前保持通过）；
      `HOME=/tmp/opencode/rel0110-home pnpm build && typecheck && test` + `node scripts/check-skill.mjs`；
      串行构建（无并发 build/test）。测试：`gui-psycho` 74 / `gui-psycho-panel` 113 / `gui-psycho-p4` 73；全量 22 套通过；
      `tsc --noEmit -p gui` 通过。
- [x] 更新 `README.md` 兼容表（`0.11.x → OpenCode ≥2.6.x`）、`docs/collab.md`（§11.11.10）、`CHANGELOG.md`（0.11.0-rc.1），
      spec `opencode-plugin-ui.md` 补 Psychoscript 条目（§2.9.10）。
- [x] bump 版本（package/constants/旧 GUI PLUGIN_VERSION）到 `0.11.0-rc.1`（与 manifest/init 一致，测试断言四者一致）；
      提交 `eabed45`；tag `v0.11.0-rc.1`；CI **50385724339 success**；确认 `next: 0.11.0-rc.1`、`latest` 仍 `0.10.0`；
      Linux 安装（`collab:active:v0.11.0-rc.1`，`features: {server:true,tui:true,gui:true}`）+ mac 安装
      （Desktop 2.6.4，新 CLI 路径 `rune-opencode.stable/cli/2.6.4-x64-72bb85f450cf/opencode-cli`，cache + 配置已装 rc.1，待重启）。
- [ ] 用户在 mac/Desktop 2.6.4 真机确认：看板/图表/入口/操作/中文文案/滚动稳定（并确认真实 Psychoscript 执行时
      `ui.canvas`/Dialog/Layout/Visibility 行为与隔离桩一致）。
- [ ] 用户确认后：删除 `src/gui.tsx`、`vite.gui.config.ts`、旧 GUI 测试（`test/gui-entry.mjs`/
      `test/gui-panel.mjs` 及不再用的 Solid 依赖清理）、`@opencode/plugin-legacy`/tsconfig paths；更新 spec/README/docs；
      bump `0.11.0`；门禁 → tag `v0.11.0` → CI → `latest` 切换 → Linux/mac 安装。
- [ ] 归档任务，写 journal（rc.1 已记录；正式版/清理后再补）。

## 回滚点

- P1/P2/P3/P4 任一阶段失败：不发布；`git restore -- <本阶段改动文件>` 或按显式文件清单回滚。
- rc.1 真机失败：修 rc.2；`latest` 保持 0.10.0。
- 删旧 GUI 的提交独立，可在不恢复功能的情况下单独 revert。

## 验证命令速查

```bash
cd /data/project/collab
pnpm install
pnpm build && pnpm typecheck && pnpm test && node scripts/check-skill.mjs
node test/gui-psycho.mjs
tsc --noEmit -p gui/tsconfig.json   # 或 pnpm exec tsc --noEmit -p gui
```
