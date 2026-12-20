# Journal - @长久同学^v^ (Part 1)

> AI development session journal
> Started: 2026-11-17

---


## 2026-11-21 · 0.9.x 复盘/看板/收尾（3/3）

- 复盘三份 `docs/issues/`：协议取舍、rebuild 丢 metrics、上游 #63990（64788 已作为重复关闭）。
- 看板：列表徽标（◇/◐/◑n/●，不新增行）+ 契约详情（GUI+TUI）；无契约与 0.9.6 逐字节一致。
- 收尾：`rebuild` 从 jsonl + pacing 计数重算 metrics；`sinceDays` 只裁剪投影（0 = 不限）；
  pacing 测试改为前后快照，插件运行时不再误红。
- 回归 1801 项 / 28 工具 / 版本仍 0.9.6。

### 更正（归档任务只读，记录在此）

- `11-21-collab-0p9-close/implement.md` 的 F7 写「mac 未安装」，**检查位置有误**：
  CLI 用缓存式安装，包在 `~/.cache/opencode/npm/@inf-studio/collab@0.9.6`（2026-11-20 22:02 已装），
  `~/.config/opencode/node_modules` 本来就不会有。mac 只需**重启 Desktop** 即生效。

## 2026-11-21 · 0.10.0-rc.1 发布

- 内容：看板契约（徽标+详情）、人类决策清单（`collab_decision_inbox`）、`collab_index metrics`、收尾修复。
- `publish.yml` 改为：版本带 `-` → dist-tag `next`；稳定版仍 `latest`。实测 `latest: 0.9.6` / `next: 0.10.0-rc.1`。
- CI：`44853279670` success。
- Linux：`collab:active:v0.10.0-rc.1`；实机验证 `collab_decision_inbox`（无待决策、不建目录）与
  `collab_index metrics`（11-20: 9 条/gap 210s；11-21: 20 条/gap 220s）。
- mac：配置与 `~/.cache/opencode/npm/@inf-studio/collab@0.10.0-rc.1` 均就位，**待重启 Desktop**。
- 待补：满 24h（22:03 后）的指标对比表；mac 重启后 4 条核验。

## 2026-11-22 · 0.10.0-rc.2（三计数 + 5 条遗留修复）

- 内容：`metrics` 三计数（raw/kept/delivered，全量埋点 7 个直投点）+ F3/F4/F5/emoji/mtime 五条修复。
- 口径：全量日 `raw = kept + noop`、`raw ≥ kept ≥ msg_count`；升级当天为部分计数（历史不回填）。
- CI：`45022043527` success；dist-tags `latest: 0.9.6` / `next: 0.10.0-rc.2`。
- Linux：`collab:active:v0.10.0-rc.2`；实机 rebuild 39ms，`metrics 覆盖 2026-11-20–2026-11-22（3 天）`，
  历史三天的 raw/kept 显示 `-`（旧 counters 无字段，预期）。
- mac：配置与 `~/.cache/opencode/npm/@inf-studio/collab@0.10.0-rc.2` 就位，**待重启 Desktop**。
- 待办：mac 重启后 4 条核验；正式版 0.10.0 观察后发布；每日 22:05 cron 持续采集。

## 2026-11-26 · rc.3 观察两天：恒等式成立，等满一周再发正式版

- 11-24：raw 14 / kept 14 / msg 14 / noop 0 / uncounted 0 —— `raw = kept + noop`、`kept ≥ msg` 均成立。
- 11-25：raw 13 / kept 11 / msg 11 / noop 2 / uncounted 0 —— 同样成立。
- 11-23 的「差 1 条」已可解释：`uncounted 14` = 当天全部行无标记（rc.3 当天才装），不是漏埋。
- 决定：等满一周再发 0.10.0 正式版（`latest` 仍 0.9.6）。
- 已排一次性 automation `aut_2183a274b0016kbXGIFJnK1pOs`：11-29 10:00 自动检查 11-26..11-29 的三条恒等式并给发布建议。
- 工作区有 6 个 dirty 文件（`mojo-studio` → `mojoy-studio` 改名，非本会话改动），未触碰、未提交。

## 2026-11-26 · 0.10.0-rc.4（看板滚动修复）

- 修：轮询重建列表导致滚动跳回顶部 → `createStableRows` 按 id 复用行；孤儿行（locks/handoffs/queue）一并稳定化。
- 测试：panel 130/130（新增 18 条）；夹具加 clamp 模型，退回原 bug 时 `scrollTop` 300→0（可证伪）。
- 发布：CI `45848808604` success；dist-tags `latest: 0.9.6` / `next: 0.10.0-rc.4`。
- Linux：`collab:active:v0.10.0-rc.4`。
- mac：Desktop 已自动升级到 **2.4.2**（CLI 路径变为 `cli/2.4.2-x64/`）；rc.4 已装（cache + 配置），**待重启**。
- 11-29 10:00 的发布前检查 automation 保持不变。

## 2026-11-29 · 0.10.0 正式版

- 发布：`v0.10.0`，CI `46204607473` success；dist-tags `latest: 0.10.0`（`next` 仍指 rc.4）。
- 内容：看板契约、决策清单、metrics 三计数与标记、5 条遗留修复、稳定 keyed 列表（滚动修复）。
- 数据依据：有流量的 11-24 / 11-25 均 `uncounted = 0` 且 `raw = kept + noop`；11-26–11-28 无协作流量（真空期）。
- Linux：`collab:active:v0.10.0`；mac：已装（cache + 配置），**待重启** Desktop（2.4.2）。
- 10:00 的发布前检查保留跑一次（预期报「26–28 无数据」），跑完手动删。
- 过程小插曲：一次 `git commit --amend` 误把 CHANGELOG 的 staged hunk 带进 journal 提交；已 `reset --mixed` 复原并重做发布提交（未推送前纠正，无影响）。

### 2026-11-29 10:00 · 发布前检查 automation 已触发并删除

- 结果：11-26–11-29 **无协作流量**（metrics 无新行），三条恒等式无可验样本；有流量的 11-24 / 11-25 仍为 `uncounted 0` 且 `raw = kept + noop`。
- 该检查原为发版闸门，但 0.10.0 已于当日 00:04 发布（CI 46204607473），故不再重复发版。
- 一次性 automation `aut_2183a274…` 已跑完 1 次并删除。

## 2026-12-19 · 0.11.0-rc.1（Desktop GUI 迁移 OpenCode 2.6.x Psychoscript）

- 根因：OpenCode 2.6.x 移除旧 Electron `.cjs` GUI → `/api/plugin` 只剩 `server/tui`，日志 WARN `legacy Electron .cjs GUI bundle is no longer supported; migrate to Psychoscript plugin.toml`。
- 任务 `12-19-collab-gui-psychoscript`：`gui/plugin.toml`（contract 1.22，`capabilities=["server-rpc"]`）+ `gui/init.js` + `gui/lib/*`
  （store/panel/entries/graph/actions/interact/format/core）；`./gui-experimental` 导出改为 `./gui/plugin.toml`。
- 全量迁移：看板/契约/决策清单/孤儿行、`ui.canvas` 关系图（viewBox 按声明 `[width,height]` + shapes 平移）、四动作确认/toast/刷新、
  六入口、i18n en/zh（106 key）、稳定 keyed 行、隐藏窗口暂停轮询；server/TUI/29 工具/`collab.state` RPC 不变。
- 构建：`scripts/build-gui-core.mjs` 把 `src/core` 纯逻辑打为 `gui/lib/core.js`（CJS 单文件，生成物提交）；`@opencode/plugin` 升 2.6.4；
  旧 Solid GUI 与 `@opencode/plugin-legacy` 别名保留到 0.11.0 真机验收后删。
- 独立复核（`trellis-check`）：3 必改（viewBox 形状、`listed` 打开态、locale 进 actions/contract/graph memo）已在 `e2c7de0` 修复并复审通过；
  另补 `OpenPanelOptions.instance` 与 `App.VisibilityChanged`。
- 门禁：干净 HOME `rel0110-home` build/typecheck/test 全绿（22 套：gui-psycho 74 / panel 113 / p4 73 + 旧 18 套）；check-skill + gui tsc 通过。
- 发布：`v0.11.0-rc.1`（提交 `eabed45`），CI `50385724339` success；dist-tags `latest: 0.10.0` / `next: 0.11.0-rc.1`。
- Linux：`collab:active:v0.11.0-rc.1`（features server/tui/gui 全 true）。mac：Desktop 2.6.4（新 CLI `rune-opencode.stable/cli/2.6.4-x64-72bb85f450cf`），
  rc.1 已装 cache + 配置，**待重启**；待用户真机确认后发 `0.11.0` 正式版并删旧 GUI。
- 已知限制：2.6.x Session 无 pending API → 第四个「宿主排队」显示 0；`ui.canvas` 指标签 overlay 的实际像素对齐需真机确认。

## 2026-12-19 · 0.11.0-rc.2（真机复修：看板滚动 / 关系图响应式 / 宿主排队 n/a）

- 真机反馈（mac Desktop 2.6.4 截图）：① 协作面板左侧列表内容溢出覆盖底部 `更新于 … · 只读` 且滚轮滚不动；
  ② 关系图画布固定 320×180 在宽面板里很小，overlay 标签 10pt 未随 viewBox 缩放、节点里只剩 2 个字（全局 6 节点同样过小）；
  ③ 用户决策：2.6.x 无 prompt pending API 时第四数显示 `n/a`，不再伪造 0。
- 根因：`panel` 根 `scrollY` 与 `split` 行 `grow:1 + align:"start"` 组合让侧栏无受限高度（自身 `scrollY` 失效、溢出压住 footer，
  根又认为无滚动溢出）；图标签是画布点 overlay，不会随 `viewBox` 缩放，固定 10pt 塞不进 0.5× 节点框。
- 修复（提交 `aa00fda`，16 文件）：`panel.js` 根列去 `scrollY`、`split` `align:"stretch"+minH:0+grow:1+shrink:true`、
  侧栏/详情 `h:"full"+minH:0+shrink:true+scrollY`（窄屏侧栏 `w:"full"`）、footer 固定为根子元素；
  `graph.js` `canvasSizeOf(props)` 180–560pt/16:9（900→548×308、720→368×207、≥1280→560×315、mobile 400→380×214），
  标签字号 `9×min(scaleX,scaleY)`（≥4）+ pin 高度按字号，尺寸进 graph/detail memo version 并透传 `props`；
  `entries.js hostPendingCount` 无 `pending.list` → `null` → `header.na = n/a`（en/zh 各 107 key）；版本一致 bump `0.11.0-rc.2`。
- 独立复核（`trellis-check`）**PASS**；测试：`pnpm test` 22 套全绿（gui-psycho 74 / panel 123 / p4 81 + 旧 18 套），
  `pnpm typecheck`、`tsc --noEmit -p gui`、`check-skill` 通过；`gui/lib/core.js` md5 未变（`354e70045307b16823fcfb23f44547ca`）。
- 发布：tag `v0.11.0-rc.2`，CI `50390259777` success；dist-tags `latest: 0.10.0` / `next: 0.11.0-rc.2`。
- 安装：Linux `collab:active:v0.11.0-rc.2`（features 全 true）；mac 2.6.4（CLI `rune-opencode.stable/cli/2.6.4-x64-72bb85f450cf`）
  rc.2 已装 cache + 配置，**待重启 Desktop** 验收；通过后发 `0.11.0` 正式版并删旧 GUI。

## 2026-12-19 · 0.11.0-rc.3（关系图缩放/平移后空框 + 越界：clip / 复位按钮 / tooltip）

- rc.2 真机复验：看板滚动/footer、宿主排队 `n/a` 已通过；只剩关系图异常。两张用户截图显示关系图在滚轮缩放
  约 2× + 平移后，画布外的节点框/连线仍绘制在面板底色上（越界），而节点文字被宿主裁掉 → 出现「空框无字」节点。
- 根因：2.6.4 `ui.canvas` 默认不裁切 `shapes`，但 overlay 子节点（`graph-label:*`）按画布裁切；旧 SVG 自动裁切，
  迁移后丢失。滚轮缩放后只有双击空白处复位，不明显。
- 修复（提交 `dc102cc`，14 文件）：`graph.js` canvas 加 `clip: 6`；`resetView()` 统一清 zoom/pan/press/drag/
  lastBlankClick/dragging，图例行加 `graph-reset` 按钮（`graph.reset`，缩放/平移时显示，复位后消失），空白双击复用；
  节点 tooltip 改完整标题；locales en/zh 各 108 key；版本 5 处 bump `0.11.0-rc.3`；CHANGELOG/README/docs/spec 同步；
  `test/gui-psycho-p4.mjs` +8 项（共 89 项）。
- 独立复核（`trellis-check`）**PASS with nits**；门禁：`pnpm test` 22 套全绿（gui-psycho 74 / panel 123 / p4 89 +
  旧 18 套），`pnpm typecheck`、`tsc --noEmit -p gui`、`check-skill`、`git diff --check` 通过；`core.js` md5 未变。
- 发布：tag `v0.11.0-rc.3`，CI `50402379936` success；dist-tags `latest: 0.10.0` / `next: 0.11.0-rc.3`。
- 安装：Linux `collab:active:v0.11.0-rc.3`（features 全 true）；mac 2.6.4 rc.3 已装 cache + 配置，**待重启 Desktop**
  复验；通过后发 `0.11.0` 正式版并删旧 GUI。

## 2026-12-19 · 0.11.0 正式版（删除旧 GUI 过渡兼容）

- 真机验收 rc.3 通过（用户确认）→ 发 0.11.0 正式版并删除旧 SolidJS GUI。
- 清理（提交 `a68b69a`，19 文件）：删除 `src/gui.tsx`、`vite.gui.config.ts`、`test/gui-entry.mjs`、
  `test/gui-panel.mjs`；`package.json` 版本 `0.11.0`、build 去 `vite.gui.config.ts`、test 去旧两套、
  devDependencies 去 `@opencode/plugin-legacy`；`pnpm-lock.yaml` 同步；`tsconfig.json` 去 `@opencode/plugin/gui*`
  paths 与 vite.gui include；`gui/plugin.toml`、`gui/init.js`、`src/constants.ts` 版本 `0.11.0`；
  `test/snapshot-shape.mjs` 改断言 Psychoscript manifest/入口 + 旧 GUI 产物/源码/测试/依赖已删除；
  README/docs/collab.md/spec/CHANGELOG 同步（`CHANGELOG [0.11.0] - 2026-12-19`，历史版本保留）；`dist/` 不再生成
  `gui-experimental.cjs`，`npm pack --dry-run` 21 文件仅含 dist(3)+gui+skills+文档。
- 独立复核（`trellis-check`）**PASS with nits**（无必改；snapshot-shape 头注释、套件数 21→19 / 文件 22→20、
  README 工具数二十二→二十九已修）。门禁：`pnpm test` 19 调用套件全绿（gui-psycho 74 / panel 123 / p4 89 /
  snapshot-shape 69 / tui-render 72 + 其余套件），`pnpm typecheck`、`tsc --noEmit -p gui`、`check-skill`、
  `git diff --check` 全过；`gui/lib/core.js` md5 未变（`354e70045307b16823fcfb23f44547ca`）。
- 发布：tag `v0.11.0`，CI `50458090324` success；dist-tags `latest: 0.11.0` / `next: 0.11.0-rc.3`。
- 安装：Linux `collab:active:v0.11.0`（features 全 true）；mac 2.6.4 CLI 安装并改配置，cache 有
  `collab@0.11.0`（package/toml/dist 均 0.11.0）。任务归档。

## 2026-12-19 · 侧栏会话树（`12-19-sidebar-session-tree`，未发布）

- 用户截图反馈侧边看板按工作区平铺，子会话应挂主会话下；建任务并规划（Q1 默认折叠+可折叠、Q2 自动展开当前/选中祖先链），`task.py start` 后实现。
- 实现：`src/core/board.ts` `BoardSession.parent?` 可选透传（无 parent 不写键，旧 JSON 形状不变），重建 `gui/lib/core.js`
  （md5 `864a3af94f06780d1da3fd9f52904873`）；`gui/lib/panel.js` `buildSessionTree`（同工作区 active 按 parent、缺失/归档/跨区/自环回退根、
  busy desc + sid 排序、DFS pre-order、环保护、后代总数）、`syncTreeReveal`（签名含 routed/selected 及各自解析祖先链：空快照/父后到
  不提前锁死、同链手动收起保持）、默认折叠树行 `▸ N`/`▾ N` + `session-tree-toggle` + `pl: 4+depth×14`、稳定行 version 纳入树字段；
  en/zh 各新增 `panel.treeToggle`（各 109 key）；README/docs/spec 同步（docs §11.11.12 未发布小节）。
- 复核：首轮 FAIL（必改 2：syncTreeReveal 提前 stamp 导致空快照/父后到不自动展开；docs 误改 rc.1/rc.3 历史计数）→ 修复并补回归
  （`gui-psycho-panel` 148 → 154；含空 sessions 首帧、root→child 拓扑变化、手动收起保持、三节点环）→ 复审 **PASS with nits**
  （docs 小节归属/重复措辞已顺手修）。
- 门禁：`pnpm test` 19 套全绿（gui-psycho 74 / panel 154 / p4 89 / board-shape 21 / tui-render 72 + 其余）；`pnpm typecheck`、
  `tsc --noEmit -p gui`、`check-skill`、`git diff --check` 全过；`core.js` parity 通过。
- 状态：实现已提交（见下一条 commit），**未 bump 版本/未发布**；待用户决定发布节奏（建议 `0.11.1`）与真机验收。

## 2026-12-19 · 0.11.1-rc.1 预发布（侧栏会话树）

- 用户选择先发 `0.11.1-rc.1` 到 `next` 真机验收。发布准备提交 `4890342` / tag `v0.11.1-rc.1`：
  版本四处 bump；`CHANGELOG [0.11.1-rc.1]` + README/docs §11.11.12/spec 同步；`test/gui-psycho-panel.mjs` 版本字面量同步；
  发布准备复核 `trellis-check` **PASS**；门禁 19 套全绿（gui-psycho-panel 154）、typecheck/tsc/check-skill/diff-check 通过；
  `gui/lib/core.js` md5 `864a3af94f06780d1da3fd9f52904873` 未变。
- 发布：CI **50467341694 success**；dist-tags `latest: 0.11.0` / `next: 0.11.1-rc.1`；Linux 安装并 reload
  `collab:active:v0.11.1-rc.1`（features 全 true）；mac 2.6.4 CLI 安装 + 配置更新，cache 有 `collab@0.11.1-rc.1`，
  待重启 Desktop 真机验收；通过后发 `0.11.1` 正式版并归档任务。

## 2026-12-19 · 0.11.1 正式版（侧栏会话树）

- rc.1 真机验收通过，发布准备提交 `2c12fd3` / tag `v0.11.1`；复核 `trellis-check` **PASS**；门禁 19 套全绿
  （gui-psycho 74 / gui-psycho-panel 154 / gui-psycho-p4 89 / board-shape 21 / tui-render 72 + 其余），
  typecheck/tsc -p gui/check-skill/diff-check 通过，`gui/lib/core.js` md5 `864a3af94f06780d1da3fd9f52904873`。
- 发布：CI **50469749561 success**；dist-tags `latest: 0.11.1` / `next: 0.11.1`（已把 next 从 rc.1 同步到正式版）。
- 安装：Linux `collab:active:v0.11.1`（features 全 true）；mac 2.6.4 CLI 安装 + 配置更新，cache 有
  `collab@0.11.1`（package/toml 均 0.11.1），重启 Desktop 生效。任务归档。

## 2026-12-20 · 0.11.2-rc.1 预发布（侧栏归档 + 未归属交接 + 受保护预过滤 + 入口改名/常驻）

- 需求：用户截图提出 ① 一键归档已完成子会话；② 未归属交接行可点击/可操作/可归档；后续追加 ③ 受保护会话预过滤；④ 中文入口改「协作」；⑤「+」菜单常驻「协作」入口。
- 决策（question 逐条确认）：Q1 未归属交接可展开/复制 + 记录级归档（`archivedAt`，可恢复）；Q2 已完成=idle/非归档/非当前/无 handoff/locks/queue；Q3 三入口（父详情/工作区/全局）；Q4 批量预过滤 protected + 单会话禁用；Q5 中文「协作」；Q6 `+` 菜单常驻。
- 实现提交 `a5cee2e`：`collab.state.archive` 可选 `handoff:bool` 记录级分支（只 `mergeArchive`，methods 顺序/白名单不变）；snapshot `protected` 祖先链派生（source 可选，无命中不写键）；GUI 侧栏 orphan 展开/复制/归档/恢复 + 已归档折叠段；三入口批量归档（确认/两击回退/部分失败汇总/成功仅 refresh 一次/排除 routed+selected+protected）；en/zh 各 136 key；core.js md5 `3e52e79d71f7dfbb83fab81fb863b3e9`。
- 复核：首轮 FAIL（1 必改：无 Dialog armed 的 handoff scope key 前缀不一致导致行 version 不刷新；1 口径：候选未排除侧栏 selected）→ 修复并补真实 `init.js` 集成测试 + selected 排除（panel 187 / p4 127）→ 复审 PASS；门禁 19 套全绿、typecheck/gui tsc/check-skill/diff-check 通过。
- 发布准备复核 PASS；提交 `e7199e8` / tag `v0.11.2-rc.1`，CI **50515764820 success**；dist-tags `latest: 0.11.1` / `next: 0.11.2-rc.1`；Linux 安装并 reload `collab:active:v0.11.2-rc.1`（features 全 true）；mac 2.6.4 CLI 安装 + 配置更新（cache `collab@0.11.2-rc.1`，plugin.toml rc.1），待重启 Desktop 真机验收；通过后发 `0.11.2` 正式版并归档任务。

## 2026-12-20 · 0.11.2-rc.2 预发布（移除内置保护 + 侧栏保护/解除保护）

- 用户追加：移除两项内置保护（`BUILTIN_PROTECT=[]`）；侧栏详情动作行 + 每行小按钮新增保护/解除保护（写 `collab.json` `protect`，新增 RPC `protect`/`unprotect`、快照 `protectedDirect`、审计；继承/options 来源禁用并说明）。
- 实现提交 `ab063d6`；首轮复核 FAIL（unprotect direct+options/祖先重叠未拒绝；README/SKILL/docs 计数与旧内置硬名单表述；缺真实 init 无 Dialog protect 两击集成/弱断言）→ 修复并补测 → 冷上下文复审 PASS；门禁 19 套全绿（handoff 920 / snapshot 100 / readonly 15 / panel 195 / p4 156），core.js md5 `212eafb364476cd91c3885a789222350`。
- 发布准备复核 PASS；提交 `5568160` / tag `v0.11.2-rc.2`，CI **50565833633 success**；dist-tags `latest: 0.11.1` / `next: 0.11.2-rc.2`；Linux 安装并 reload `collab:active:v0.11.2-rc.2`（features 全 true）；mac 2.6.4 CLI 安装 + 配置（cache `collab@0.11.2-rc.2`，本机无 collab.json protect 配置），待重启 Desktop 真机验收；通过后发 `0.11.2` 正式版并归档任务。

## 2026-12-20 · 0.11.2 正式版（侧栏归档/交接操作 + 移除内置保护/侧栏保护）

- rc.2 真机验收通过（用户回复 ok），发布准备复核 PASS；提交 `44d1136` / tag `v0.11.2`；CI **50568849727 success**；dist-tags `latest: 0.11.2` / `next: 0.11.2`（next 已从 rc.2 同步）。
- 门禁 19 套全绿（920/15/100/195/156 等）、typecheck/gui tsc/check-skill/diff-check 通过；core.js md5 `212eafb364476cd91c3885a789222350`；en/zh 143 key。
- 安装：Linux `collab:active:v0.11.2`（features 全 true）；mac Desktop 已升 2.6.5 CLI，cache `collab@0.11.2`（plugin.toml 0.11.2），配置保留 `allowWrite:true`，重启 Desktop 生效。任务归档。
