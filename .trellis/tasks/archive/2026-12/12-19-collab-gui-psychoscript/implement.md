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
- [x] 0.11.0-rc.1 真机反馈复修（用户截图确认）：① 看板列表溢出覆盖 footer 且无法滚动；② 关系图固定 320×180、
      overlay 标签 10pt 未随画布缩放导致节点内只显示约 2 个字（工作区/全局 6 节点同样过小）；③ 用户决策：2.6.x 无
      pending API 时第四数诚实显示 `n/a` 而非假 0。修复提交 `aa00fda`：
      `panel.js` 根列去掉 `scrollY`（固定头尾），`split` `align:"stretch", minH:0, grow:1, shrink:true`，侧栏与详情
      `h:"full", minH:0, shrink:true, scrollY:true`（窄屏侧栏 `w:"full"`），footer 保持根的直接子元素；
      `graph.js` 新增 `canvasSizeOf(props)`（`PanelProps.width` 推导，宽屏扣 320 侧栏+12 间距、root pad 20，
      180–560 点、16:9；900→548×308、720→368×207、≥1280→560×315、移动 400→380×214），标签字号 ≈
      `9×min(scaleX,scaleY)`（下限 4）、pin 高度随字号、中心对齐 `p.x - GRAPH_BADGE_W/2`，尺寸进 graph/detail memo
      version 并经 `slots.version(session, props)` 重建；画布容器改居中 `ui.row`；
      `entries.js` 无 `pending.list` 返回 `null` → `header.na = n/a`（en/zh 各 107 key），确有列表仍显真实数字；
      版本 bump `0.11.0-rc.2`（package/toml/init/constants/旧 gui），README/CHANGELOG/docs/spec 同步。
- [x] rc.2 独立复核（`trellis-check`）**PASS**（无必改项；仅文档 key 数 106→107 已修 + 非阻塞 nit）。
      门禁：`pnpm test` 22 套全绿（`gui-psycho` 74 / `gui-psycho-panel` 123 / `gui-psycho-p4` 81 + 旧 18 套）；
      `pnpm typecheck`、`npx tsc --noEmit -p gui`、`node scripts/check-skill.mjs` 全过；`gui/lib/core.js` md5 未变
      （`354e70045307b16823fcfb23f44547ca`）；新增布局/响应式画布/标签缩放/尺寸 memo/n-a 回归测试。
- [x] 发布 `v0.11.0-rc.2`：提交 `aa00fda`，CI **50390259777 success**；dist-tags `latest: 0.10.0` / `next: 0.11.0-rc.2`；
      Linux 安装并 reload（`collab:active:v0.11.0-rc.2`，`features:{server:true,tui:true,gui:true}`）；mac 2.6.4
      CLI `plugin add` + 配置更新，cache 有 `collab@0.11.0-rc.2`（package 与 `gui/plugin.toml` 均 rc.2），待重启 Desktop。
- [x] rc.2 真机确认（mac Desktop 2.6.4）：① 看板列表可滚动、footer 不再重叠；③ 会话头第四项显示 `宿主排队 n/a`
      均通过；仅剩关系图在**滚轮缩放/拖拽平移后**的裁切问题（用户两张截图）。
- [x] rc.3 真机复修（关系图裁切/复位/tooltip）：根因是 2.6.4 `ui.canvas` 默认不裁切 `shapes`（节点框/连线会画到
      画布外），而 overlay 子节点（`graph-label:*`）会被宿主裁切 → 缩放/平移后画布外节点变成「空框无字」且图形
      越出画布边框（旧 SVG 天然裁切）。修复提交 `dc102cc`：`graph.js` canvas 加 `clip: 6`（与 `radius: 6` 一致）；
      新增 `resetView()` 清理 zoom/pan/press/drag/dragging/lastBlankClick，`zoom!==1 || pan!=={0,0}` 时在图例行
      (`graph-legend-row`，保留 `graph-legend` key) 追加 `graph-reset` 按钮（`t('graph.reset')`），空白双击复用；
      节点 label tooltip 改为完整标题（session `node.label || node.id`，workspace `node.label || panel.global`），
      截断规则 `GRAPH_LABEL_MAX` 不变；locales en/zh 各 108 key；版本 bump `0.11.0-rc.3`（5 处），
      CHANGELOG/README/docs/spec 同步；`test/gui-psycho-p4.mjs` +8 项（共 89 项）。
- [x] rc.3 独立复核（`trellis-check`）**PASS with nits**（无必改项；仅注释 rc.3→rc.2 已修）。门禁：`pnpm test` 22 套
      全绿（`gui-psycho` 74 / `gui-psycho-panel` 123 / `gui-psycho-p4` 89 + 旧 18 套）；`pnpm typecheck`、
      `npx tsc --noEmit -p gui`、`node scripts/check-skill.mjs`、`git diff --check` 全过；`gui/lib/core.js` md5 未变
      （`354e70045307b16823fcfb23f44547ca`）。
- [x] 发布 `v0.11.0-rc.3`：提交 `dc102cc`，CI **50402379936 success**；dist-tags `latest: 0.10.0` / `next: 0.11.0-rc.3`；
      Linux 安装并 reload（`collab:active:v0.11.0-rc.3`，`features:{server:true,tui:true,gui:true}`）；mac 2.6.4
      CLI `plugin add` + 配置更新，cache 有 `collab@0.11.0-rc.3`（package 与 `gui/plugin.toml` 均 rc.3），待重启 Desktop。
- [x] 用户在 mac/Desktop 2.6.4 重启后真机确认通过（用户选择「验收通过 → 发 0.11.0 正式版」）：
      关系图缩放/拖拽后图形不越界、不出现空框节点、标签与节点框裁切一致，「复位视图」可恢复 1×/居中，
      hover 完整标题；以及入口/操作/中文文案/滚动稳定。
- [x] 0.11.0 正式版清理与发布（提交 `a68b69a`，tag `v0.11.0`）：删除 `src/gui.tsx`、`vite.gui.config.ts`、
      `test/gui-entry.mjs`、`test/gui-panel.mjs`、`@opencode/plugin-legacy` devDependency 与 tsconfig paths；
      `package.json` build/test 去掉旧 GUI，锁文件同步；版本 4 处 bump `0.11.0`（package/toml/init/constants）；
      `test/snapshot-shape.mjs` 改为 Psychoscript manifest/入口 + 旧 GUI 已删除断言；README/docs/spec/CHANGELOG
      更新（`[0.11.0]` 正式版段，历史版本记录保留）；`dist/` 不再生成 `gui-experimental.cjs`，`npm pack --dry-run`
      21 个文件仅含 `dist`+`gui`+`skills`+文档。
      独立复核（`trellis-check`）**PASS with nits**（无必改；注释/套件计数/README 工具数已修）。门禁：`pnpm test`
      19 调用套件全绿（gui-psycho 74 / panel 123 / p4 89 / snapshot-shape 69 / tui-render 72 + 其余套件），
      `pnpm typecheck`、`npx tsc --noEmit -p gui`、`node scripts/check-skill.mjs`、`git diff --check` 全过；
      `gui/lib/core.js` md5 未变（`354e70045307b16823fcfb23f44547ca`）。
      发布：CI **50458090324 success**；dist-tags `latest: 0.11.0`（`next: 0.11.0-rc.3`）；Linux 安装并 reload
      （`collab:active:v0.11.0`，`features:{server:true,tui:true,gui:true}`）；mac 2.6.4 CLI `plugin add` +
      配置更新，cache 有 `collab@0.11.0`（package、`gui/plugin.toml` 与 dist 均为 0.11.0）。
- [x] 归档任务，写 journal。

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
