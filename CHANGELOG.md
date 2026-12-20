# Changelog

遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 与
[语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

## [0.11.2] - 2026-12-20

> **正式版（dist-tag `latest`）**：`0.11.2-rc.2` 真机验收通过后转正。功能包含 `0.11.2-rc.1`（侧栏归档动作 /
> 受保护预过滤 / 中文入口改名与 `+` 菜单常驻）与 `0.11.2-rc.2`（清空内置保护 + 侧栏保护/解除保护）全部内容。
> `0.11.1` 的功能与 Psychoscript 格式不变。

### Added

- **侧栏归档动作（`12-20-sidebar-archive-actions`）**：未归属交接行可展开/复制 bid，并做**记录级归档/恢复**
  （`collab.state.archive {target:bid, handoff:true}` 只写/清 `archivedAt`，不改 `state/claim/receipt` 或会话，幂等；
  开放列表隐藏后进入默认折叠的「已归档交接」段）。**一键归档已完成子会话**三入口（工作区头 / 侧栏全局 / 父会话动作行）：
  仅计入 idle、未归档、非当前路由/侧栏选中、无未决交接/锁/queue、非受保护的子会话；确认后逐条归档，失败不中断并汇总 toast，
  有成功仅刷新一次 store；`actions:false` 隐藏写按钮。
- **受保护预过滤与保护管理**：快照可选只读 `protected`（protect 名单 + `parent` 祖先链 cycle-safe 派生）与
  `protectedDirect`（仅 `collab.json` 直接列名）；GUI 候选排除 protected、会话行显示 `[protected]`、单会话归档按钮禁用 +
  防御性不发 RPC。**清空内置 `BUILTIN_PROTECT`**（原 schema 线/长驻主线不再硬编码保护），保护名单完全由
  `collab.json` 的 `protect`（+ `options.protect`）与侧栏「保护/解除保护」管理：详情动作行与每行小按钮
  （`action:protect|unprotect`、`session-protect:<sid>`），未保护→保护、直接列名→解除保护可点、继承/options→禁用并说明；
  写 `collab.json` 保留其他字段并原子写，继承/options 重叠解除返回可读 `ok:false` 不写；`actions:false` 隐藏全部保护按钮。
- **RPC / 配置 / 审计**：`collab.state` 新增 `protect`/`unprotect`（输入 `{target, session}`，ActionReceipt，白名单仍无
  path/command/shell，每次调用写审计；methods 顺序 `snapshot,escalate,freeze,unfreeze,archive,protect,unprotect`）；
  `src/config.ts` 新增 `readConfigProtect()` / `setDirectProtect(sid, enabled)`（保留未知字段、`tmp+rename` 原子写、幂等、
  缺文件可创建、坏 JSON/非对象/`protect` 非数组可读拒绝且不覆盖；配置 stamp 纳 `mtimeMs/ctimeMs/size/ino`）。
- **i18n/测试**：en/zh 各 143 key 且集合相等；`test/handoff-harness.mjs` 920（S109/S110）、`test/snapshot-shape.mjs` 100、
  `test/board-shape.mjs` 22、`test/readonly-default.mjs` 15、`test/gui-psycho-panel.mjs` 195、`test/gui-psycho-p4.mjs` 156；
  `gui/lib/core.js` 由 `pnpm build` 确定生成（md5 `212eafb364476cd91c3885a789222350`，parity 通过）。

### Changed

- **中文入口改名 + `+` 菜单常驻**：中文 `panel.open` / `command.open` 改为「协作」（与 `panel.title` 一致；英文保持
  `Open collab panel`）；`gui/init.js` 的 `session.panel` 菜单项删除 `opened` 回调，`+` 菜单在
  `closed/listed/selected/visible` 任何状态都提供「协作」，点击打开或聚焦现有面板（不关闭/不新增标签页）。
- 版本 bump `0.11.2`（`package.json` / `gui/plugin.toml` / `gui/init.js` / `src/constants.ts` 一致），发布到
  dist-tag `latest`（`next` 同步 `0.11.2`）；测试硬编码版本与探针 toast 正则同步。`0.11.2-rc.2` / `0.11.2-rc.1` 与更早历史记录保留。

## [0.11.2-rc.2] - 2026-12-20

> **预发布（dist-tag `next`）**：在 `0.11.2-rc.1` 基础上追加：清空内置保护名单 + 侧栏保护/解除保护
> （详情动作行与会话行小按钮，写 `collab.json` `protect`，新增 `collab.state.protect/unprotect` 与 `protectedDirect`
> 快照标记）。真机验收通过后转正 `0.11.2`（`latest`）。

### Added

- **侧栏保护/解除保护（Q8）**：`collab.json` 的 `protect` 数组新增 UI 管理入口——选中会话详情动作行与每个会话行
  小按钮（`action:protect`/`action:unprotect`、`session-protect:<sid>`）。未保护→「保护」，直接列在配置中
  （快照新增可选只读 `protectedDirect?: boolean`）→「解除保护」可点；仅由父会话血缘继承或 `options.protect` 提供
  →「解除保护」禁用并给 `action.protectInherited` help（点击只弹错误 toast、不发 RPC）。沿用 `Dialog.ConfirmAsync`
  确认与无 Dialog 两击 armed 回退（按 `(action, sid)` 隔离）、busy 防重入、成功 toast + `store.load()` 一次、
  失败 toast 保留服务端 detail；`actions:false` 隐藏全部保护按钮；会话行按钮不改变选中/折叠，版本变化只重建受影响行。
- **RPC / 配置写路径**：`collab.state` 新增 `protect` / `unprotect`（输入 `{target, session}`，ActionReceipt，
  白名单仍无 path/command/shell，每次调用追加一行审计；methods 顺序
  `snapshot,escalate,freeze,unfreeze,archive,protect,unprotect`）。`src/config.ts` 新增 `readConfigProtect()` /
  `setDirectProtect(sid, enabled)`：保留 `collab.json` 其他字段、`tmp+rename` 原子写、幂等，缺文件可创建，
  坏 JSON/顶层非对象/`protect` 非数组可读拒绝且不覆盖；配置 stamp 纳入 `mtimeMs/ctimeMs/size/ino`；`readConfigProtect()` 静默读取（坏配置返回 `[]`，不刷日志）。
- **快照 / board**：`SnapshotSource.protectDirect?()` 可选（缺省不派生/不写键），仅直接列名的会话输出
  `protectedDirect:true`（继承后代省略该键，旧形状不变）；RPC output schema 可选不加入 required；
  `BoardSession.protectedDirect?` 仅 true 透传；候选过滤仍只排除 `protected`。`protectAction` 核心动作校验
  `ses_…` 与宿主会话存在；`unprotect` 移除直接列名前检查剩余保护（`options.protect`/内置名单/祖先链），仍受保护则读拒绝且不写，仅直接列名时移除，未保护时幂等 `ok:true`。
- **i18n/测试**：新增 `action.protect` / `action.unprotect` / `action.protectConfirm` / `action.protectDesc` /
  `action.unprotectConfirm` / `action.unprotectDesc` / `action.protectInherited`，en/zh 各 143 key 且集合相等；
  `test/snapshot-shape.mjs` 100、`test/board-shape.mjs` 22、`test/handoff-harness.mjs` 920（S110）、
  `test/readonly-default.mjs` 15、`test/gui-psycho-panel.mjs` 195、`test/gui-psycho-p4.mjs` 156；`gui/lib/core.js`
  由 `pnpm build` 重建（md5 `212eafb364476cd91c3885a789222350`，parity 通过）。

### Changed

- **清空内置保护（Q7）**：`src/constants.ts` 的 `BUILTIN_PROTECT` 改为空数组（`scripts/collab-triage.mjs` 镜像同步）；
  保护名单完全由 `collab.json` 的 `protect` + `options.protect` 与侧栏 UI 管理，任何会话都可保护/解除保护。
  投递/授权/切换 agent/归档等硬拒绝与血缘继承语义保留（只按实际配置名单判定）；相关测试改为配置夹具并保留保护覆盖。
  `README.md` / `docs/collab.md` / `.trellis/spec/frontend/opencode-plugin-ui.md` 同步。版本 bump `0.11.2-rc.2`
  （`package.json` / `gui/plugin.toml` / `gui/init.js` / `src/constants.ts` 一致），发布到 dist-tag `next`。

## [0.11.2-rc.1] - 2026-12-20

> **预发布（dist-tag `next`）**：侧栏未归属交接可展开/复制并做记录级归档/恢复；一键归档已完成子会话（三入口，
> 受保护会话预过滤）；中文入口改名「协作」+ `+` 菜单常驻「协作」入口。真机验收通过后转正 `0.11.2`（`latest`）。

### Added

- **侧栏归档动作（`12-20-sidebar-archive-actions`）**：未归属交接行可展开/复制 bid，并做**记录级归档/恢复**
  （`collab.state.archive {target:bid, handoff:true}` 只写/清 `archivedAt`，不改 `state/claim/receipt` 或会话，幂等；
  开放列表隐藏后进入默认折叠的「已归档交接」段）。**一键归档已完成子会话**三入口（工作区头 / 侧栏全局 / 父会话动作行）：
  仅计入 idle、未归档、非当前路由/侧栏选中、无未决交接/锁/queue、非受保护的子会话；确认后逐条归档，失败不中断并汇总 toast，
  有成功仅刷新一次 store；`actions:false` 隐藏写按钮。`collab.state.methods` 顺序和白名单不变。
- **受保护预过滤**：快照可选只读 `protected`（`SnapshotSource.protect?()` 可选，protect 名单 + `parent` 祖先链
  cycle-safe 派生；无命中不写键，旧形状不变；RPC schema 可选、`BoardSession.protected?` 仅 true 透传），GUI 候选直接排除
  protected、会话行显示 `[protected]`、单会话归档按钮禁用 + 防御性不发 RPC；服务端硬拒绝保留。
- **i18n/测试**：en/zh 各 136 key 且集合相等；`test/handoff-harness.mjs` 905、`test/snapshot-shape.mjs` 75、
  `test/board-shape.mjs` 22、`test/gui-psycho-panel.mjs` 187、`test/gui-psycho-p4.mjs` 127；`gui/lib/core.js`
  由 `pnpm build` 重建（md5 `3e52e79d71f7dfbb83fab81fb863b3e9`，parity 通过）；版本 bump `0.11.2-rc.1`
  （`package.json` / `gui/plugin.toml` / `gui/init.js` / `src/constants.ts` 一致），发布到 dist-tag `next`。

### Changed

- **中文入口改名 + `+` 菜单常驻**：中文 `panel.open` / `command.open` 改为「协作」（与 `panel.title` 一致；英文保持
  `Open collab panel`）；`gui/init.js` 的 `session.panel` 菜单项删除 `opened` 回调，`+` 菜单在
  `closed/listed/selected/visible` 任何状态都提供「协作」，点击打开或聚焦现有面板（不关闭/不新增标签页）。

## [0.11.1] - 2026-12-19

> **正式版（dist-tag `latest`）**：侧栏看板按 `parent` 组织会话树（默认折叠 + 当前/选中祖先链自动展开）；
> `0.11.1-rc.1` 真机验收通过后转正。`0.11.0` 的功能与 Psychoscript 格式不变。

### Added

- **侧栏会话树（按 `parent` 嵌套）**：`src/core/board.ts` 的 `BoardSession` 透传可选 `parent?`（仅在快照带
  `parent` 时写入，无 parent 不输出该键，旧 board JSON 形状不变；`collab.state` RPC 契约不变）。
  `gui/lib/panel.js` 将每个工作区的 active 会话按 `parent` 建树：仅同组 active 的父会话建立边（父缺失 /
  已归档 / 跨工作区 / 自指回退为根），根与同级子会话按 `busy desc → sid.localeCompare` 排序，DFS pre-order
  确定性输出（自环/多节点环在真实根之后按同序补为根，不丢行不死循环；`descendants` 递归计数全部后代）。
- **默认折叠 + 折叠指示**：父行显示 `▸ N`（折叠）/ `▾ N`（展开），toggle key `session-tree-toggle` 嵌在行内
  （不侵入 title/sid 按钮），无子会话留等宽占位；每级缩进 `pl: 4 + depth × 14`。点击行仍选中，点击 toggle
  只折叠/展开。折叠状态复用 `state.expanded`（key `tree:${sid}`），跨 2s 轮询保留。
- **祖先链自动展开**：`syncTreeReveal` 在路由会话/已选中会话变化时自动展开其祖先链；空/不全的首次快照不会
  提前锁死，父会话后到时重新展开一次；用户手动收起后同一祖先链下轮询保持收起，直到下次选择/路由变化。
  归档组仍在 `已归档 N` 折叠段内平铺，`group.counts` 仍统计全部 active 会话。
- **i18n**：新增 `panel.treeToggle`（带 `{{count}}`），`gui/locales/en.json` / `zh.json` 各 109 key 且集合相等。
- **测试**：`test/board-shape.mjs` 21 项、`test/gui-psycho-panel.mjs` 154 项（默认折叠/逐级缩进/祖先自动展开/
  环保护/稳定行）；全量 19 套、`gui/lib/core.js` parity 通过（md5 `864a3af94f06780d1da3fd9f52904873`）。

### Changed

- 版本 bump `0.11.1`（`package.json` / `gui/plugin.toml` / `gui/init.js` / `src/constants.ts` 一致），
  发布到 dist-tag `latest`；测试硬编码版本与探针 toast 正则同步。`0.11.1-rc.1` 与更早历史记录保留。

## [0.11.1-rc.1] - 2026-12-19

> **预发布（dist-tag `next`）**：侧栏看板按 `parent` 组织会话树（默认折叠 + 祖先链自动展开）；
> `0.11.0` 的功能与 Psychoscript 格式不变，真机验收通过后再转正 `0.11.1`（`latest`）。

### Added

- **侧栏会话树（按 `parent` 嵌套）**：`src/core/board.ts` 的 `BoardSession` 透传可选 `parent?`（仅在快照带
  `parent` 时写入，无 parent 不输出该键，旧 board JSON 形状不变；`collab.state` RPC 契约不变）。
  `gui/lib/panel.js` 将每个工作区的 active 会话按 `parent` 建树：仅同组 active 的父会话建立边（父缺失 /
  已归档 / 跨工作区 / 自指回退为根），根与同级子会话仍按 `busy desc → sid.localeCompare` 排序，DFS pre-order
  确定性输出（自环/多节点环在真实根之后按同序补为根，不丢行不死循环；`descendants` 递归计数全部后代）。
- **默认折叠 + 折叠指示**：父行显示 `▸ N`（折叠）/ `▾ N`（展开），toggle key `session-tree-toggle` 嵌在行内
  （不侵入 title/sid 按钮，`minW:28` 不截断 3 位数），无子会话留等宽占位；每级缩进 `pl: 4 + depth × 14`。
  点击行仍选中，点击 toggle 只折叠/展开。折叠状态复用 `state.expanded`（key `tree:${sid}`），跨 2s 轮询保留。
- **祖先链自动展开**：`syncTreeReveal` 在路由会话/已选中会话变化时（签名含目标及其在 board 中解析出的祖先链）
  自动展开其祖先链；空/不全的首次快照不会提前锁死，父会话后到（root→child 拓扑变化）会重新展开一次；
  用户手动收起后同一祖先链下轮询保持收起，直到下次选择/路由变化。归档组仍在 `已归档 N` 折叠段内平铺，
  `group.counts` 仍统计全部 active 会话。
- **i18n**：新增 `panel.treeToggle`（带 `{{count}}`），`gui/locales/en.json` / `zh.json` 各 109 key 且集合相等。
- **测试**：`test/board-shape.mjs` 21 项（新增 `BoardSession.parent?` 透传/缺省形状断言）、
  `test/gui-psycho-panel.mjs` 154 项（新增 3b 段：默认折叠/逐级缩进/祖先自动展开含空快照与父后到回归/环保护/稳定行）；
  全量 19 套、`gui/lib/core.js` parity 通过（md5 `864a3af94f06780d1da3fd9f52904873`）。

### Changed

- 版本 bump `0.11.1-rc.1`（`package.json` / `gui/plugin.toml` / `gui/init.js` / `src/constants.ts` 一致），
  发布到 dist-tag `next`；`0.11.0` 正式版（`latest`）与更早历史不变。

## [0.11.0] - 2026-12-19

> **正式版（dist-tag `latest`）**：Desktop GUI 迁移到 OpenCode 2.6.x 的 **Psychoscript** 插件格式（contract 1.22），
> 并通过 rc.1 → rc.3 真机验收；同时删除旧 SolidJS GUI 过渡兼容。**本版只支持 OpenCode ≥2.6.x**；≤2.5 继续用 0.10.x。

### Added

- **Psychoscript Desktop GUI（`gui/`）**：`./gui-experimental` 导出 `gui/plugin.toml`，`capabilities=["server-rpc"]`，
  `gui/init.js` 用 `plugin.defineWindow` 装配窗口级快照 store 与六个入口：侧栏看板 Panel、命令 `collab.open`
  （`mod+shift+l` / `/collab`，无会话时探针 toast）、`session.panel` `+` 菜单项、标题栏 `collab N` pill、
  `session.header` 计数条、composer pill。
- **看板全量对齐**：双栏/窄屏单栏、工作区分组、archived 折叠、spawned 行、孤儿 locks/handoffs/queue、契约徽标与
  详情、只读人类决策清单（点行只打开对应会话）、状态行/只读与不可达提示；选中与折叠跨 2s 轮询保留。
- **`ui.canvas` 关系图**：复用 `src/core` 的 `buildGraph` / `layoutGraph` / `zoomBy` / `clampPan` / `viewBoxOf`
  （构建期打包为 `gui/lib/core.js`）；缩放（0.6–2.5）、拖拽平移、点节点联动选中、悬停高亮、`+N` 折叠；
  `viewBox` 为 `[width, height]` 二元组并把 shapes 平移到视图坐标。
- **写操作行**：escalate / freeze / unfreeze / archive 经 `Dialog.PromptAsync/ConfirmAsync` 确认（无 Dialog 时
  两击回退），`Server.RpcAsync('collab.state', method, input)` 调用、toast 结果并刷新快照；`snapshot.actions === false`
  时隐藏。
- **数据层与稳定性**：单窗口单 store、2s 单飞轮询、切 routed session/server 立即 adopt 并丢弃迟到响应、
  `App.VisibilityChanged` 隐藏暂停/恢复单 timer、`ctx.Disposing`/`task.signal` 清理；
  兼容 2.6.4 `{input}` → `{output}` RPC 信封；稳定 keyed `view.each` / `view.Memo` 行在轮询刷新时不重建。
- **i18n**：`gui/locales/en.json` / `zh.json`（各 108 key），locale 纳入所有 memo/each version。

### Fixed

- **看板滚动布局（rc.2）**：根列不再滚动（固定头尾），侧栏/详情各自有界滚动，修复列表溢出覆盖 footer。
- **响应式关系图（rc.2）**：画布尺寸由 `PanelProps.width` 推导（180–560 点、16:9），overlay 标签字号/命中框随
  `min(scaleX, scaleY)` 缩放。
- **宿主排队诚实缺失（rc.2）**：2.6.x 无 prompt pending API 时会话头第四数显示 `n/a`（不再假 0）。
- **画布裁切/复位/tooltip（rc.3）**：`ui.canvas` 声明 `clip: 6` 把 shapes/children 限制在画布圆角内（修复缩放
  平移后空节点与图形越界）；缩放/平移时显示复位按钮 `graph.reset`；节点 tooltip 显示完整标题而非 id。

### Changed

- **删除旧 SolidJS GUI**：移除 `src/gui.tsx`、`vite.gui.config.ts`、`test/gui-entry.mjs`、`test/gui-panel.mjs`、
  `@opencode/plugin-legacy` devDependency、旧 `.cjs` 构建与 `tsconfig.json` paths；`dist/gui-experimental.cjs`
  不再生成。`pnpm build` = `vp pack` → `scripts/build-gui-core.mjs` → TUI 构建。测试调用套件 21 → 19（测试文件 22 → 20）。
  `src/core/**`、server 29 工具、TUI、`collab.state` RPC 契约均未改（`gui/lib/core.js` md5 不变）。

## [0.11.0-rc.3] - 2026-12-19

> **预发布（dist-tag `next`）**：修复 0.11.0-rc.2 在 mac Desktop 2.6.4 真机验收发现的「关系图仍有异常」。

### Fixed

- **画布裁切**：2.6.4 `ui.canvas` 默认不会裁切 `shapes`，但会裁切 overlay 子节点，缩放/平移后节点框与连线
  溢出到画布外、画布外节点标签消失（只剩空框 + 折叠箭头）。`ui.canvas` 现在声明 `clip: 6`（与 `radius: 6`
  一致的圆角裁切），shapes 与 children 都被限制在画布圆角内。
- **显式复位入口**：滚轮缩放或拖拽平移后，图例行显示 `复位视图` / `Reset view` 按钮（`graph-reset`），
  点击恢复 `1×` 与居中（`pan {0,0}`，viewBox `[640,360]`）、清理进行中的按压/拖拽/双击状态并重绘；
  回到初始视图后按钮隐藏。保留空白双击复位。
- **节点 tooltip**：overlay 标签的 `help` 改为完整可读标题（会话 `title || id`，工作区 `baseName || 全局`），
  不再只显示 `ses_…` / 路径 id；节点内标签截断规则（`GRAPH_LABEL_MAX`）不变。
- 新增 `graph.reset` 文案（en/zh，各 108 key）；rc.2 的响应式画布、标签缩放、看板滚动与 `n/a` 修复全部保留。

## [0.11.0-rc.2] - 2026-12-19

> **预发布（dist-tag `next`）**：修复 0.11.0-rc.1 在 mac Desktop 2.6.4 真机验收发现的三个问题。

### Fixed

- **看板滚动/布局**：根列不再 `scrollY`（固定头尾），`split` 改为 `align:"stretch"` + `minH:0, grow:1, shrink:true`，
  侧栏与详情各自成为有界（`h:"full", minH:0`）的独立滚动列；窄屏侧栏 `w:"full"`。修复列表按内容高度撑开、
  覆盖底部 footer、根容器没有可滚动溢出的问题。
- **关系图响应式画布 + 标签缩放**：`ui.canvas` 尺寸由 `PanelProps.width` 推导（`canvasSizeOf`：窄屏/移动端用内容全宽，
  宽屏扣除 320 侧栏 + 12 间距；180–560 点、16:9），不再固定 320×180；overlay 标签字号 = `9 × min(scaleX, scaleY)`
  （下限 4），pin 框高度随字号计算，中心 x 对齐旧 SVG 的 `p.x - GRAPH_BADGE_W/2`，不再在节点里只露出两个字；
  画布尺寸纳入 graph/detail memo version（面板尺寸变化即重建）。画布容器改用居中 flex row。
- **宿主排队计数诚实缺失**：2.6.x `Session` 无 prompt pending API 时，`hostPendingCount` 返回 `null`，会话头第四数
  显示 `n/a`（新增 `header.na`，en/zh 同 key）；确有 `pending.list` 时仍显示真实数字（空列表 = 0）。

## [0.11.0-rc.1] - 2026-12-19

> **预发布（dist-tag `next`）**：Desktop GUI 迁移到 OpenCode 2.6.x 的 **Psychoscript 插件格式**。
> OpenCode 2.6.x 已移除旧 Electron `.cjs` GUI（日志 `legacy Electron .cjs GUI bundle is no longer supported;
> migrate to Psychoscript plugin.toml`；`/api/plugin` 的 `features` 缺 `gui`），所以 0.10.0 在 2.6.4 上桌面侧栏/入口消失。
> **0.11.x 只支持 OpenCode ≥2.6.x**；≤2.5 继续用 0.10.x。`latest` 仍指 0.10.0，本版只上 `next`。

### Added

- **Psychoscript GUI 包（`gui/`）**：`./gui-experimental` 导出改为 `gui/plugin.toml`（contract `1.22`，`id=collab`，
  `entry=init.js`，`capabilities=["server-rpc"]`），不再导出旧 `.cjs`。`gui/init.js` 用 `plugin.defineWindow`
  装配一个窗口级快照 store + 六个入口（Panel、命令 `collab.open`、`session.panel` `+` 菜单、标题栏 `collab N` pill、
  `session.header` 计数条、composer pill）。
- **看板全量迁移**：双栏/窄屏、工作区分组、archived 折叠、spawned、孤儿 locks/handoffs/queue、契约徽标与详情
  （主线/边界/进度/待办/漂移）、人类决策清单（只读，点行打开对应会话）、选中/折叠跨 2s 轮询保留。
- **`ui.canvas` 关系图**：`buildGraph` / `layoutGraph` / `zoomBy` / `clampPan` / `viewBoxOf` 复用 `src/core`；
  `viewBox` 按 1.22 声明传 `[width, height]`，shapes 平移到视图坐标；支持滚轮缩放（0.6–2.5）、拖拽平移、
  点节点选会话/工作区、悬停高亮、折叠（`+N`）、空白 400ms 双击复位；标签用 pinned overlay。
- **写操作行**：escalate / freeze / unfreeze / archive 经 `Dialog.PromptAsync/ConfirmAsync` 确认（无 Dialog 时
  两击 armed 回退），调用 `Server.RpcAsync('collab.state', method, input)`，toast 结果并刷新快照；
  `snapshot.actions === false` 时隐藏。
- **数据层**：`Server.RpcAsync` 单 RPC 2s 轮询、单飞、切 routed session/server 立即 adopt + 丢弃迟到响应、
  `ctx.Disposing`/`task.signal` 清理、`App.VisibilityChanged` 隐藏停轮询/恢复单 timer 重启；兼容 2.6.4 的
  `{input}` 请求 → `{output}` 响应信封与已解包快照。
- **i18n**：`gui/locales/en.json` + `zh.json`（各 106 key，覆盖旧 GUI 文案）；切换语言时动作行、契约行、关系图
  memo 按 locale version 重建。
- **构建/类型**：`scripts/gui-core-entry.ts` + `scripts/build-gui-core.mjs` 用 Vite lib 模式把 `src/core` 纯模块
  打为单文件 CJS `gui/lib/core.js`（生成物提交，`pnpm build` 确定性重建）；`gui/tsconfig.json` 继承
  `@opencode/plugin/gui-experimental/tsconfig.json`；`@opencode/plugin` devDependency 2.3.0 → 2.6.4。
- **稳定行**：`ui.each` 的 key/version 按行字段 + 本地标志 + locale 生成；轮询成员/字段不变时不重建。
- **测试**：新增 `test/gui-psycho.mjs`（73 项，含 manifest/schema/version、core parity、store/轮询/可见性）、
  `test/gui-psycho-panel.mjs`（113 项）、`test/gui-psycho-p4.mjs`（73 项）；全量 22 套。

### Changed

- 旧 SolidJS GUI（`src/gui.tsx` / `vite.gui.config.ts` / `test/gui-entry.mjs` / `test/gui-panel.mjs`）暂保留并以
  `@opencode/plugin-legacy`（2.3.0 别名）维持过渡期测试，**待 0.11.0 真机验收后删除**（届时移除 legacy 别名与
  `.cjs` 构建）。`src/core/**`、server 29 工具、TUI、`collab.state` RPC 契约均未改。
- 已知限制：OpenCode 2.6.x `Session` 不再暴露 prompt `pending` 数据，会话头/看板第四个数「宿主排队」按 0 显示
  （旧 GUI 的 `pending.sync()` 已无对应 API）；其余三个数口径不变。


## [0.10.0] - 2026-11-29

> **正式版**：`0.10.0-rc.1` → `rc.4` 一路验证后转正，`latest` 从 `0.9.6` 切到本版。
> 内容：看板契约（徽标+详情）、人类决策清单、`metrics` 三计数与计数标记、5 条遗留修复、看板稳定 keyed 列表（滚动不再复位）。
> 指标口径：全量日 `raw = kept + noop`、`raw ≥ kept ≥ msg_count`；有流量的 11-24 / 11-25 两天 `uncounted = 0`。

## [0.10.0-rc.4] - 2026-11-26

> **预发布（dist-tag `next`）**：只含一个修复——**看板轮询不再重置滚动**。
> 行按 id（workspace/sid/bid/queueId）复用，2s 轮询不会重建 DOM；孤儿行也纳入稳定化。
> 测试夹具加了最小 clamp 模型，使「全量重建」真的把 `scrollTop` 打到 0（可证伪）。

## [0.10.0-rc.3] - 2026-11-23

> **预发布（dist-tag `next`）**：在 rc.2 基础上加 **计数标记 `rawSeq` + `uncounted` 诊断**——
> 从本版起，没有标记的消息行会被按日点名，方便判断 `msg > raw` 是「漏埋」还是「混版本」。
> 注意：诊断**向前生效**，不能追溯历史差异（历史行无标记，`uncounted` 会等于 `msg`）。

> **计数标记 + 未计数诊断**（`11-23-collab-metrics-attribution`）：rc.2 第一个完整日出现
> `raw 12 · kept 12 · msg 13`（`msg > raw` 差 1），从外部无法区分「某条路径漏埋」与「其它会话仍在跑升级前的插件」。
> 现在每条被计数的 message 行带 `rawSeq`（当日 `kept` 值），`collab_index { action:"metrics" }` 每行追加
> `uncounted N`（`_r<n>` 重发除外），`N > 0` 行尾标 `⚠未计数`。工具面仍 **29**。

### Added

- **消息计数标记 `rawSeq`（0.10.0）**：`recordKept` 现在返回该日**新的 `kept` 值**，调用方把它交给
  `recordMessage` 写进 envelope —— 计数与标记**同一个生产者**，不另造序号。覆盖全部投递点：
  `dispatch` 直投（`admitOne` 在宿主接受 prompt 后先计数再写行）、窗口批量（入窗时计数，标记随
  `PacingItem.rawSeq` 落到 flush 那一行，缓冲写盘后重载不丢）、加急 / 冻结通知 / 缺陷上报 /
  `notifyRequester` / `[ack]` / 受限重发 / `deliverAsk`。`rawSeq` 缺省 = 该行**没有被计数**（不补 0）。
- **`collab_index { action:"metrics" }` 的 `uncounted N`（0.10.0）**：每行末尾追加当日 `messages` 里**没有
  `rawSeq`** 的行数（`_r<n>` 重发不计入，与 `msg_count` 同一排除规则），从**同一个投影**读（按展示的最早一天起
  一次查询，不新增列、不建文件），`N > 0` 行尾标 `⚠未计数` 并附一句说明。老行（0.10.0 之前写入）一律计入，
  **不回填**：说明列三种来源（0.10.0 之前 / 0.10.x-rc.2 已计数但无标记 → 假阳性 / 本版本漏埋），并注明本诊断**向前生效**、不能追溯历史差异。
  `msg > raw` 的差额从此可以先看 `uncounted` 归因。
- `test/metrics-dual.mjs` 63 → **73 项**：正常投递逐点断言 `marked=true` 且当日 `uncounted 0`；手工经
  `recordMessage` 写入无标记行（含一条无标记 `_r1`）→ `msg 17 → 18`、`raw/kept` 不动、当日读出
  `uncounted 1 ⚠未计数`；老计数器 + 老行的那天读 `raw - · kept - · msg 1 … · uncounted 1 ⚠未计数`。
  **强制变异**（工作树副本实测）：① 投递不写标记 → 13 条红；② `_r<n>` 也计入 `uncounted` → 3 条红。
  `test/store-rebuild.mjs` 的逐字渲染行同步为带 `uncounted` 的新格式。

## [0.10.0-rc.2] - 2026-11-22

> **预发布（dist-tag `next`）**：在 rc.1 基础上带 5 条遗留修复 + `metrics` 三计数（raw/kept/delivered）。
> `raw ≥ kept ≥ msg_count` 在全量日成立；**升级当天是部分计数**（历史不回填）。
> 正式版 `0.10.0` 按计划观察后发布，`latest` 仍指 `0.9.6`。

> **metrics 三计数**（`11-22-collab-metrics-dual`）：`metrics` 从「只记交付数」扩成
> `raw_count` / `kept_count` / `msg_count` 三个并列计数（同一管道内 `raw ≥ kept ≥ msg_count`，
> `raw = kept + noop`），工具面仍 **29**，不新增工具。行格式多两列（旧行 NULL 显示 `-`）。

### Added

- **`metrics.raw_count` / `metrics.kept_count`（0.10.x）**：投递侧在 `collab-pacing.json` 的
  `counters[day]` 新增 `raw` / `kept` 两个计数（`raw` = 每一条进入投递的，含随后被抑制、被窗口合并的；
  `kept` = 未被「无增量」抑制的条数，合并前），`aggregateDay` 把它们写进 `metrics` 表的两列（nullable），
  `collab_index { action:"metrics" }` 每行变为
  `day · raw R · kept K · msg M · noop N · late L · gap G`。这解决了「624 条基线（原始发送量）与 24h 25 条交付
  （交付量）直接相减」的口径错误：**624 是 raw 口径**，交付降幅要看 `kept → msg_count`。
  **全量埋点**：`raw` / `kept` 不只覆盖 dispatch —— 加急 `[URGENT]`、冻结通知 `[frozen]`、`notifyRequester`、
  `[ack]` 回环、受限重发 `_r<n>`、缺陷上报 note 六个直投点走**同一个** `recordKept`（`src/core/pacing.ts`），
  直投在宿主接受 prompt 后才 +1（失败投递不计数；窗口分支按「入窗口」计数，flush 失败/重试不再加减）；
  修掉了实测的 `5×escalate → msg=5, raw=1`。重发计入 `raw/kept`，`msg_count` 仍按 `isResendID`
  排除；受保护目标的 owner-queue 路径不投递、不计数。
  `rebuild` 从 `counters[day]` 重算（与写入侧同一个 `aggregateDay`），两次 rebuild checksum 不变；
  0.10.x 之前的老数据没有这两个字段 → **NULL（`-`），不回填、不猜**。**升级当天是部分计数**（`raw` / `kept`
  只从升级后开始累计；该日 `raw ≥ kept ≥ msg_count` 可能不成立，典型 `raw=1, kept=1, msg=16`），次日起才是全量日。
  `test/metrics-dual.mjs`（63 项）覆盖 10/2/8/3 的 PRD 用例、直投场景的第二组、六个直投点各 `Δraw=Δkept=1`、
  `deliverAsk`（broadcast spawn）与幂等重复广播（`Δ=0`）、直投 prompt 抛错不计数、重算一致性 / checksum、
  老数据 NULL 与渲染、升级当天形状；两条强制变异（抑制路径不 `raw +1`、重算不回读 counters）均实测必红。
  口径、升级当天与「升级后老库首读」限制见 `docs/collab.md` §11.27。

> 0.10.x 遗留小修（`11-21-collab-0p9-nits`）：五条低风险修正，工具面仍 **29**，不改任何工具的输出契约
> （仅 `metrics` 的 NULL 显示语义）。版本号留给 0.10.0 正式版。

### Fixed

- **`metrics` 计数保真（F3）**：`pacing` 的 `counters` 只留 30 天，而 `rebuild` 默认覆盖 180 天——更早的日子
  以前被写成 `noop 0 / late 0`（像是「当天没有抑制」）。现在**缺失即 NULL**，`collab_index metrics` 显示 `-`，
  `stats` 与 `docs/collab.md` 写明「NULL = 该日计数已过期」。
- **只有重发行的日期（F4）**：某日只有 `_r<n>` 重发行时，写入侧产出一行 `msg_count=0`，但 `rebuild` 分组前
  排除重发行 → 该日没有 key、行消失。现在重建的日期集合取**全部消息**，与写入侧同口径。
- **幂等断言假绿（F5）**：`test/store-rebuild.mjs` 的 checksum 相等断言在两侧都是 `undefined` 时也判绿；
  改为先断言 checksum 是字符串。
- **emoji 宽度（TUI）**：`clipCells` 只把 CJK 记 2 格，emoji 记 1 格且可能切开 ZWJ 组合。改为按
  `Intl.Segmenter` 字素簇切分、emoji/组合按 2 格计，截断不切开组合序列。
- **契约快照陈旧**：去掉 `collab-contract/<sid>.json` 的 `mtimeMs` 缓存（本机 FS 粒度 ~4 ms，同桶内二次写
  会读到旧值并持续到下次写入），每次快照直接读；100 会话额外耗时实测 ≈1.2 ms/轮询。决策清单的 2 s 缓存保留。
- **损坏契约日志节流（C2）**：去掉缓存后，一个不可解析的契约文件曾**每次快照都记一行**（2 s 轮询、GUI 与 TUI
  各一轮 = 每秒数行），相对 0.9.6 是行为回归。现在按**文件路径 + mtime** 节流：同一版本只记一条，文件被改写
  （mtime 变）后再记一条，与 `log.ts` 的「once per occurrence」一致。`README` 两处旧描述（缺失记 0 / 按 mtime
  缓存）与 `docs/collab.md` 不对称语义（写入侧只写当天、重建对历史缺失写 NULL）已同步。

## [0.10.0-rc.1] - 2026-11-21

> **预发布（dist-tag `next`）**：本版汇总「看板契约 / 人类决策清单 / metrics 读取 / 收尾修复」四批改动。
> 工具面 **28 → 29**（新增 `collab_decision_inbox`），`collab_index` 多一个只读 `metrics` 动作。
> **24h 上线指标数据待补**：0.9.6 于 2026-11-20 22:03 安装，满 24h 后回填与 11-20 基线的对比；
> 本节不写未测出的数字。

> **看板显示会话契约**（`11-21-collab-board-contract`）。契约数据一直在，界面上看不到——排钟会话 10.8 小时
> 无主线推进，看板没有任何可见信号。本批只做**呈现**：快照多一个**可选** `contract` 字段，GUI 列表徽标 +
> 右详情契约块，TUI 详情一行。工具面 **28 不增**，RPC 不新增方法，读路径不写文件。版本号留给父任务统一发布。

### Added

- **快照（R1）**：`snapshot.sessions[]` 多一个**可选** `contract`，服务端只读
  `~/.config/opencode/collab-contract/<sid>.json` 派生四面——`mission{oneLine,state,confirmed,inScope,outOfScope,handoffTo?}` /
  `progress{lit,total,next?}` / `todos{open,blocked,suspended,drifted}` / `drift{drifted,reason?,since?}`。
  **按 mtime 缓存**（与 `createConfigReader` 同一模式）：100 会话冷读 3–10 ms、命中 ≈0.5–1.6 ms/次（无契约 1.5–2.1 ms）。
  漂移的 `since` 按触发源取（`no-advance` = `lastAdvancedAt`；`mission-parked` = `parkedAt`；
  `suspended-expired` = `now − 最老过期挂起`，注入说「已挂起 4.0d」摘要就写 `drift 4.0d`；`unresolved` = `turn.driftAt`）。
- **列表徽标（R2）**：GUI 会话行第二行末尾 + TUI 行尾，1 字符 + ≤3 位数字（`>99` → `99+`），**不新增行**：
  `◇` 漂移（红）> `◐` `suspended+drifted>0`（琥珀）> `◑`+`todos.open`（蓝）> `●` 正常（灰）；无契约不显示。
  **`open` 已是全部未完成**（与注入 `[todo] N open` / `collab_todo list` 同口径），`blocked/suspended/drifted`
  是它的分解，不能再相加——`open=3, blocked=2` 显示 `◑3` + 详情 `3 open`，不是 `◑5`。
- **详情区（R3）**：GUI 右详情在会话头与图槽之间插入 `data-collab-slot="contract"` 块，固定顺序
  `主线 / 边界 / 进度 / 待办 / 漂移`，缺项隐藏、无契约整块不渲染；TUI `j/k` 详情在计数行后追加一行
  `主线 … · 2/5 · todo 3 · drift 11h`，按**终端格数**截断（CJK 记 2 格）不换行。
- 派生只有一份：`src/core/contract-view.ts`（纯函数，无 `node:` 导入，GUI/TUI 共用）；`formatAge` 抽到
  `src/core/age.ts`，`core/contract.ts` 再导出（不复制第二份）。

### Changed

- 快照读路径**不创建**契约文件（`readContract` 只读）。省略字段的两种情况要分清：**不可解析的 JSON**
  → 省略 + **一条日志**（`ignoring unreadable contract …`），不抛；**可解析但不是本版**（`v` 不认识 /
  外部 `sid` / `updatedAt === 0`）→ 同样省略，但**不记日志**（旧文件不是损坏）。
- `unresolved` 的漂移 reason 已含「未处置」，不再追加第二个标记（GUI 行曾打印「未处置 … · 未处置」）。
- **兼容（R5）**：无契约会话、旧快照、远端缺字段 → `snapshot` 与 0.9.6 **逐字节一致**
  （`test/snapshot-shape.mjs` 与 HEAD 构建出的黄金串逐字比对）。
- 回归基线 `1752 → 1788`：快照 54 → 67、TUI 60 → 66、GUI 面板 82 → 99。
- 变异实测：M1 徽标移出第二行（变第三行）→ 面板 1 条红；M2 无契约也写 `contract:{}` → 快照 3 条红（含黄金串）；
  M3 `◑` 数字改回 `open + blocked` → 面板 2 条红（`◑5` vs 详情 `3 open`）；M4 `driftSince` 去掉
  `suspended-expired` 分支 → 快照 1 条 + TUI 1 条红（TUI 打印 `drift <1m`，即原缺陷复现）；M5 `updatedAt:0`
  也记日志 / `unresolved` 再追加「未处置」→ 快照各 1 条红。

### 回滚

`git restore -- src/rpc.ts src/core/snapshot.ts src/core/board.ts src/core/contract.ts src/gui.tsx src/tui.tsx`；
删未跟踪文件 `rm src/core/contract-view.ts src/core/age.ts`（回滚后看板与 0.9.6 一致，契约文件本身不受影响）。

> **收尾：`rebuild` 重算 `metrics`**（`11-21-collab-0p9-close`）。实测缺陷：`collab_index rebuild` 之后
> `metrics` 从 1 行变 0 行 —— 在「全局单库永久保留」的策略下，历史指标不可追溯。本批让重建**重算**派生指标
> 并显示覆盖范围；顺带修掉 `test/pacing.mjs` 里「真实 `collab-pacing.json` 不存在」这条在**插件运行时必然误红**的断言。
> 工具面 **28 不增**，投递语义与四字段口径不变。

### Fixed

- **`rebuild` 重算 `metrics`（R1）**：新增 `src/core/metrics.ts` 作为**唯一聚合实现** `aggregateDay(day, times, counters)`
  —— `msg_count`（排除 `msg_…_r<n>` 重发行）/ `median_gap_ms` / `noop_count` / `late_count`。投递侧
  （`pacing.pacingMetrics`）与重建侧（`index-db.rebuild`）都调它，两套口径不可能漂移。重建结束时按同一
  `--sinceDays` 窗口（默认 180，`0` 不限）对**日志里存在的每一天** `UPSERT`；`noop/late` 取
  `collab-pacing.json` 的 `counters[day]`（缺失 / 坏文件 / 外来 `v` → 0，不伪造）。**幂等**：两次 rebuild 的
  `metrics` checksum 相同（实机 `1d5a6ed30110ec60` ×2）。
- **`sinceDays:0` 真的不限（F1，复核）**：`collab_index` 过去只在 `sinceDays > 0` 时下传，`{sinceDays:0}`
  实跑仍落回 180 天（而 schema / 文档 / 预览三处都写「0 = 不限」）。现在 `>= 0` 原样下传到 `rebuild`，
  预览文案随之切换（参数 0 写「不按时间过滤，全量重建」，默认写「保留最近 180 天」）。
- **投影窗口一致（F2，复核）**：`rebuild` 的 delta pass 过去不按 `cutoff` 过滤，窗口外的老消息可能被重新插入
  `messages`，而 `metrics` 是按 cutoff 重算的 → 出现「`messages` 有更早的行、覆盖范围却没有」。现在初始遍历 /
  delta pass / 重算三处共用同一个 `cutoff`；`stats` 的 `metrics 覆盖` 与 `messages` 的日期跨度（按指标口径）
  **必须一致**，测试断言两组（`sinceDays:3` / `sinceDays:0`）。窗口外的旧 `metrics` 行在新库里不存在是**预期**
  （投影可裁剪；JSONL 永久保留，`sinceDays:0` 随时重建全量）。
- **测试隔离（R5）**：`test/pacing.mjs` 的「不创建真实 `collab-pacing.json`」改为**前后快照**（size + mtime），
  与 0.9.0 的 B1 同一写法 —— 本机该文件本来就存在（978B），旧断言在任何健康安装上都会误红。

### Added

- **覆盖范围（R2）**：`collab_index stats` 多一行 `metrics 覆盖 <首日>–<末日>（N 天）`；无数据写
  `metrics 覆盖 无`（不推断、不补造）。`IndexStats.metricsRange = { first, last, days }` 为 additive 字段。

### Changed

- `StoreOptions.pacingFile`（harness）：重建时可注入 pacing 文件，测试不再依赖进程级 env。
- `PACING_VERSION` 移入 `constants.ts`（`pacing.ts` 继续导出），供计数器读取方校验文件版本。
- 回归基线 `1788 → 1801`：`test/store-rebuild.mjs` **43 项**（30 → 43：重算一致 / 重发行排除 / 计数器来源 / 两次 checksum /
  `sinceDays` 窗口 / 覆盖范围 / 无数据「无」/ `sinceDays:0` 全量 / `messages` 与 `metrics` 跨度一致 ×2 /
  工具层 0 下传 + 预览文案）；`test/pacing.mjs` 仍 89（该条断言换写法）。工具数仍 **28**。
- 变异实测：重算不排除 `_r\d+$` → `msg_count 5≠3` 1 条红；不读 pacing 计数 → `noop/late` 2 条红；
  `stats` 不输出覆盖范围 → 2 条红；工具层退回 `sinceDays > 0` → F1 2 条红。

### 回滚

`git restore -- src/core/index-db.ts src/core/pacing.ts src/tools/store.ts src/constants.ts src/types.ts src/index.ts test/pacing.mjs test/store-rebuild.mjs README.md docs/collab.md`；
删未跟踪文件 `rm src/core/metrics.ts`（回滚后 `rebuild` 再次清空 `metrics`，投递侧行为不变）。

> **`collab_index` 增加 `metrics` 只读动作**（`11-21-collab-index-metrics`）。日指标只能直连 `collab.db` 看
> （按仓库规矩只读查询也要逐次授权），`stats` 又只报覆盖范围不报数值——24h 对比与「空转率/间隔降没降」没有
> 低成本入口。本批**只读**暴露那张表；工具面 **28 不增**（复用 `collab_index`），数值不二次计算。

### Added

- **`collab_index { action:"metrics", limit? }`（R1）**：一天一行、按日期**倒序**
  （`2026-11-20 · msg 12 · noop 3 · late 0 · gap 20000ms`），末尾 `覆盖 <首日>–<末日>（N 天）`；
  `limit` 默认 30、只裁剪**打印行数**，覆盖范围仍按整表算（省略时补「仅显示最近 N 天（limit）」）。
  字段顺序与 `metrics` 表一致：`msg_count / noop_count / late_count / median_gap_ms`。

### Changed

- **严格只读（R2）**：走与 `stats` 同一条读路径——库不存在直接返回 `[索引不可用]`（**不创建**
  `collab.db` / `-wal` / `-shm`），不写、不 import 之外的副作用、不触发 rebuild；`storage:"json"` 同样报
  不可用。空表输出 `metrics 无数据`，不报错（R3）。
- **NULL 显示 `-`（R5）**：某列从未写过就是 `null`，渲染成 `-` 而不是 `0`（不猜、不补）。新增
  `indexMetrics()`（`src/core/index-db.ts`）与 `IndexMetrics` / `MetricsDayRow`（`src/types.ts`）。
- 回归基线 `1801 → 1808`：`test/store-rebuild.mjs` **43 → 50 项**（倒序+数值逐字 / 覆盖范围 /
  `limit:2` / 只读 size+mtime / NULL `-` / 空库 / 冷启动不建文件）；工具数仍 **28**。
- 变异实测：`ORDER BY day DESC` 改 `ASC` → 3 条红（倒序 / `limit:2` / NULL 首行）。

### 回滚

`git restore -- src/core/index-db.ts src/tools/store.ts src/types.ts test/store-rebuild.mjs README.md docs/collab.md CHANGELOG.md skills/collab/SKILL.md`
（`metrics` 动作消失，`collab_index` 回到 `rebuild | backfill | stats`，其余行为不变）。

### 人类决策清单（`11-21-collab-decision-inbox`）

> 0.9.5 有决策账本，但**只有当事人看得见**：`[decide]` 注入给提问方 / owner，`collab_decide list` 要指定 `key`。
> 人类想知道「现在有哪些事在等我 / 等某个会话拍板」，只能逐个会话看注入或逐个 thread 查——人类被降级成路由器。
> 本批只解决**看见**：一个新工具 + 看板顶部计数 + TUI 一行，**零写入、零投递**，不在看板里拍板。

#### Added

- **`collab_decision_inbox { owner?, limit? }`（R1，工具 28 → 29，只读）**：聚合 `collab-decisions/*.json` 里
  `status:"open"` 的全部条目，按等待时长（`at` 升序，**最老在上**）排序。行 =
  `<key>#<D#> · 等 <owner|人工> · <age> · [⚠冲突（TTL 剩 …）·] <question≤60>`；默认 20 行，超出给
  「还有 N 条未显示（limit=X）」；header / footer 按已扫描账本的全部 open 计数（`共 N 条 · 其中冲突 M 条`）；
  `owner` 只看等该会话（`ses_…`）的，过滤后计数按过滤集算。
- **完整扫描 + 显式上限（复核修复）**：不复用 `readAllDecisions` 的 `.sort().slice(-500)`（它保留字典序最大的
  500 个 key = 最新，520 key 时丢掉最老待办且把 `total` 报成 500）。改为直接扫目录，显式
  `DECISION_INBOX_SCAN_LIMIT`（默认 **2000**）：超过时 header 写 `已扫描 M/N 个 key`、单独一行
  `⚠账本 N 个 key，仅扫描 M 个（可能漏更老待办）`，**绝不**把扫描数冒充成「共 N 条」。
  扫描结果按**目录 mtime + 文件数**缓存 **2s**（与看板轮询同周期），2s 一拍不重复全量读。
- **冲突可见（R2）**：`origin:"conflict"` → `⚠冲突` + 24h TTL 剩余（小时一位小数，`19.8h`）；已过期不显示
  TTL，但**不隐藏**该行（账本仍叫它 open）。
- **看板（R3/R4）**：快照多一个**可选** `decisions{total,conflicts,oldestAgeMs,items[]}`（≤20 行）——
  GUI 顶部一行 `待决策 3（⚠1）`，点击展开只读列表；**行点击只 `tabs.open(ownerSid)`**，owner 非会话 →
  `人工`、不可点 + hover 提示；列表里没有 answer / supersede 按钮。TUI 在计数行后追加一行
  `待决策 N（最老 X）`（无 → 不显示，按终端格数截断不换行）。
- 派生一份：`src/core/decision-inbox.ts`（读 + 排序 + TTL）+ `src/core/decision-view.ts`（纯展示，GUI/TUI 共用），
  工具、快照块、两个窗口读同一组数字。

#### Changed

- 工具面 **28 → 29**（既有 28 个工具输出不变）；`test/{facts,decide,drift,gate,contract-inject,pacing,store-rebuild,
  handoff-harness,readonly-default}.mjs` 的工具数断言同步到 29。
- 快照 **R5 兼容**：没有 open 决策时 `decisions` 字段**整个省略**，0.9.6 的快照逐字节不变
  （`test/snapshot-shape.mjs` 的黄金串仍逐字比对）；RPC 不新增方法，只多一个可选输出字段。
- 读路径**只读**：扫描器不建目录、不写文件；账本不存在 → 「无待决策」；单文件损坏 → 跳过 + 一条日志。
- 快照的 `decisions` 在扫描被截断时多 `truncated/keys/scannedKeys`；GUI 标题与 TUI 行写 `已扫描 M/N key`。
- 回归：全套 17 个套件全绿；新增 `test/decision-inbox.mjs` **53 项**（含 520 key / 显式上限 / 缓存）
  + GUI PN15/15b **13 项**（含截断计数）+ TUI T15 **3 项**，其余套件数字不变（仅工具数断言 28 → 29）。
- 复核修复回归：520 key（最老在 `t_k0001`）→ 最老可见、`total=520`；`scanLimit:200` → 显式告警且不写「共 520 条」。
- 缓存实测（本机）：520 key 冷扫 **8.9ms**；2000 文件冷扫 **19.5ms**、命中缓存 **1.9ms**（2s 一拍）。
- hermetic：`store-rebuild` / `handoff-harness` / `graph-shape` 也 pin `COLLAB_DECISIONS_DIR` 到空临时目录。
- 变异实测（强制三条）：M1 排序改 `at` 降序 → 「最老在上」红；M2 不过滤 `status:"open"` → 「answered 不出现 / 5 行」红；
  M3 行点击改调写动作（`escalate`）→ GUI「全程 0 次写 RPC」红。

#### 回滚

`git restore -- src/rpc.ts src/core/snapshot.ts src/constants.ts src/index.ts src/tools/index.ts src/gui.tsx src/tui.tsx`；
删未跟踪文件 `rm src/core/decision-inbox.ts src/core/decision-view.ts src/tools/decision-inbox.ts`
（`src/index.ts` 必须一起恢复：它 import 了被删模块，否则编译失败；账本本身不受影响）。


## [0.9.6] - 2026-11-20

> **2min 批量投递 + 无增量不发**。消息间隔 p10 **6.6s** / p50 **20s** / p90 **90s**，最长连续 **151 条**
> （间隔 <2min）；单小时峰值 209 KB（≈10 万 tokens）。每条都带完整状态镜像（431/624，**69%**），**纯短回执 0 条**
> —— 没有一条消息是「收到，结束」。两条会话各 compaction 2 次，且都落在最忙时段。本版只改**投递时机与合并**：
> 非紧急消息进 2 分钟窗口合并为一条（`items[]`），无增量只更新状态；`escalate` / `blocked` / 受保护目标 / 交接单
> 一律直通。工具面 **28 不增**。

### Added

- **批量窗口（R1/D3）**：`src/core/pacing.ts` + `src/core/dispatch.ts` — 按 **target** 缓冲
  （`~/.config/opencode/collab-pacing.json`，`COLLAB_PACING_FILE` 覆盖），窗口从**首个 item** 起算
  `windowMs`（默认 **120000**，上限 30min），到期合并为 **一条** envelope（`items[]`）；`tmp+rename` +
  `<file>.lock` 跨进程互斥；**定时器 `unref`**，`context` 钩子每轮先 `flushDueWindows()`（休眠 / 重载 / 崩溃后补投）。
- **合并规则（R4）**：同 `thread + factId`（或同 `thread + 归一化正文`）窗口内合并为一条，**保留最后一条、位置不变**；
  不同 thread 永不合并；合并后 `sentAt` = 首个 item 原始时间，每个 item 的 `sentAt` 原样进 `items[]`；
  落库仍是**一条** `messages` 行（`msg_count` +1），每个 item 仍各写自己的 thread 行（`collab_wait` 不受影响）。
- **无增量不发（R3）**：`src/core/delta.ts` — 四类增量（新事实 / 状态变化 / 本轮证据［`collab_progress` 或 `collab_decide answer`］/ 回答未答问题），全为否则不产生
  消息；`kind=request`、结构化 `blocked`、`[handoff]` 行、`force:true` 一律算增量（不做正文关键词匹配）。
  抑制时只写 `collab-pacing.json` 的计数 + 契约 `turn.noopCount` / `turn.lastNoopAt`，`collab_status` 多一行
  「无增量抑制: N 次（最近 …）」。
- **直通（R2）**：`escalate`（`core/actions.ts` 直接投递，实测 <10s）· 结构化 `blocked` · 受保护目标 ·
  带 `bid` 的交接单（一个 `cid` 只能 ack 一单）· `force:true` · `windowMs:0`。`directKinds` 默认 **`[]`**：
  escalate 根本不经 `dispatch`，那几条是**架构直通**，写进配置是死配置（复核 C10）。
- **失败不丢（R5）**：flush 失败时整窗留在缓冲区（`attempts` / `nextAt`，**线性退避** `60s × attempts`（乘子上限 5）
  且**无限重试**，不丢 item），下一次 timer / `context` 注入重投；超 5min 的投递记 `late_count`，照常投递、不重发。
  只有 **`deliverPrompt` 抛错**才算投递失败；`recordMessage` / thread 写入 / memo / 指标刷新是**逐条 best-effort**，
  失败只记日志 —— 否则一次记账失败会把已投出的整窗重新投一遍（复核 C2）。
- **指标（R6）**：`metrics` 每日一行 `msg_count`（按 id 形状 `msg_…_r<n>` **排除重发行**）/ `noop_count` /
  `late_count` / `median_gap_ms`（当天**全机**相邻消息间隔中位数）；`metrics` 表新增 `noop_count` / `late_count`
  两列（`ensureSchema` 迁移）。

### Changed

- `PLUGIN_VERSION` / `package.json` / 桌面探针 → **0.9.6**；工具面 **28 不增**。
- `collab_send` / `collab_reply` 的确认回执在窗口命中时为 `已进入投递窗口 → …`（`position` / `flush`），
  **没有** `delivery` 字段（投递在 flush 时发生）；`collab_handoff` / `collab_escalate` 仍是立即投递 + `delivery`。
- `collab_status` 无参模式新增只读的「投递窗口 / 无增量抑制」两行；`collab_index stats` 的 `metrics` 不再标「本版不写入」。
- 既有测试套件（`facts` / `decide` / `gate` / `delivery-history` / `readonly-default` / `handoff-harness`）以
  `windowMs:0` + `suppressNoDelta:false` 运行（逐条投递口径），批量行为由新增的 `test/pacing.mjs` 覆盖。

### 回滚

`collab.json` → `"windowMs": 0` + `"suppressNoDelta": false`（恢复 0.9.5 逐条投递）；删 `collab-pacing.json`；
`git restore -- src/core/dispatch.ts src/core/pacing.ts src/core/delta.ts src/tools/{shared,send,reply,handoff,status}.ts src/config.ts src/hooks/context.ts`。

## [0.9.5] - 2026-11-20

> **决策载具 + 角色四元组**。24 条交接的 `decisions[]` **全空**、`collab_decisions` 一次没用过；两条最大的
> thread（418 / 140 条）**根本没有交接记录**，决策无处可落。同一个决策反复重开（11:09 起「决策」类措辞 19 次，
> 00:52 出现「第四次/第五次同步同一事实」）；角色边界靠自然语言重申（B 54 次决策类措辞 / 31 次边界声明，
> A 38 / 36）——双方都在声明边界 = 边界没被写下来。本版把「决策」做成可寻址的 `D1`/`D2`，把四个角色写进契约。
> 工具面 **27 → 28**（新增 `collab_decide`）；新增一个全局目录（`COLLAB_DECISIONS_DIR` 可覆盖）。

### Added

- **决策账本（R1）**：`src/core/decisions.ts` — `~/.config/opencode/collab-decisions/<key>.json`，`key` 为
  `threadID`（`t_…`）**或** `bid`（`b_…`），所以**没有交接记录的 thread 也能开决策**（418 / 140 条的两条 thread
  正是这个缺口）。`{id, question, options, owner, status, answer, by, askedBy, parties?, at, hash, origin}`；
  `D#` 单调、每个 key 独立；惰性创建、`tmp + rename`、**整段 read-modify-write 套跨进程 `<file>.lock`**
  （`tmp+rename` 只保证原子性）。
- **`collab_decide`（27 → 28）**：`open {key, question, options≥2, owner?}` · `answer {key, id, answer}` ·
  `supersede {key, id, reason}` · `list {key?}`（只读）。写动作需 `confirm:true`。
- **owner 独占关闭（R2）**：只有 `owner` 能 `answer`（提问方不得代答，可读拒绝 0 写入）；已回答不可再答
  （必须 `supersede` 后重开）。
- **提问方是当事人（复核 B1）**：`askedBy` 与 `by`（回答者）分开记。提问方拿得到 `[decide]`、能 `supersede`
  撤回自己的问题，但**不能 answer**；没有契约的 owner 会话也会收到那行 `[decide]`（不再要求它先建契约）。
- **`supersede` 白名单**：提问方 / owner / 该 thread（或交接单）的参与方（`parties`），一律记 `by` + `reason`。
- **同问去重（R3）**：`hash = sha1(NFKC + 小写 + 去空白/标点/符号)`；同 hash 的 open 已存在 → 拒绝并返回
  `已有同问决策 D3 open, wait ses_x`（不重复计数）。
- **上限 3（D9）**：同一 key 同时 open 的**手工**决策 ≤ 3；第 4 条可读拒绝并列出当前 `D#`，提示先 `answer` /
  `supersede`。**conflict 决策单独占一条配额（复核 S6）**：手工列表满了，升级也必须成功，否则 thread 会继续争论。
- **owner 缺省**：契约 `peers` 里的 `decider` → 发单方（thread 发起人 / 交接单 `from.sid`）→ 当前会话。
- **角色四元组（R5）**：`src/core/contract.ts` — `peers[].role`（`requester` / `implementer` / `decider` /
  `verifier`）读写与默认推导（交接发起方 = requester、承接方 = implementer、decider = 发起方 owner、
  verifier = requester）；`collab_accept` 领取成功与 `collab_decide open` 时写入本会话契约（best-effort）。
  注入 `[role:…]`（≤1 行）+ 两条**提示而非硬拦**：`implementer` 收到实现决策请求 → 应转 decider；
  `requester` 收到实施请求 → 该由 implementer 执行。
- **`[decide]` 注入（≤1 行）**：`D2@t_… open（等 ses_e176…，4.2h）· D3@b_… open（…）· 还有 N 条`；只列本会话
  作为提问方/owner 的 open 项；12 行总预算不变（新增 role / decide 两段各 1 行，放不下整段丢弃）。
- **conflict 自动升决策（R6）**：`tri-state` 判 `conflict` 时由 `core/decisions.ts#openConflictDecision` 开一条
  `origin:"conflict"` 的决策（`question = 基线分叉：<维度>`，`options = 以我方为准 / 以对方为准 / 重新测量`），
  **幂等**；`owner = decider ?? 收到分叉的本会话`（不再把提出分叉的对端设为裁决者，N11），并记 `parties`。
  注入 `[conflict] 已开 D2（等 …）—— 决策关闭前本 thread 只读；双方都可 supersede 解除`；
  **该 thread 或该 bid 在决策关闭前不再产生新消息**（`collab_send` / `collab_reply` / `collab_handoff` 可读拒绝，
  读走 `collab_inbox` / `collab_status`；复核 S5 补上 `b_…` 这一路），`answer` / `supersede` 后恢复。
  **逃生口（复核 B2）**：该 thread 的任一方都能 `supersede`；**24h 未回答自动作废**（`expireConflictDecisions`
  在每次注入时扫描，`by=system`，理由写明「24h 未回答」）——只读降级不可能永久。
  写盘临界区限 `waitMs: 1000`，hook 不会被账本锁拖到 30s（N12）。`tri-state.ts` 保持纯函数
  （`conflictDecision(verdict)` 只产生 question/options，文案改为「已转决策：本 thread 只读」）。
- **`decision:` 单一 resolver（父设计 §4）**：`core/decisions.ts#resolveDecision` 是**唯一**回答「算不算已决策」的
  地方——账本优先、0.7.0 的 hand-off `decisions[]` 仅作兼容输入；`open` / `superseded` 不是证据；`D#` 跨 key 重名
  时明确报**歧义**并要求写作用域 `decision:<key>#D#`（绝不静默挑一个）。`core/evidence.ts` 不再自己遍历广播记录。

### Changed

- `PLUGIN_VERSION` / `package.json` / 桌面探针 → **0.9.5**；工具面 27 → **28**。
- `INJECT_SECTION_LIMITS` 新增 `decide: 1`；`[role]` 并入 `[mission]` 首行，section 上限合计仍为 12。
- `readAllDecisions` 的有界扫描改为 `slice(-limit)`（复核 S7）：此前取的是**最老** 500 个文件，最新的一本反而被
  隐藏。`openConflictOf` 对超过 24h 的 conflict 决策直接放行（即使扫描还没落盘）。
- 既有测试套件的工具数 / 版本断言同步（27 → 28、0.9.4 → 0.9.5）。

### 验收

- `test/decide.mjs`（**79/79**）：thread 路径 open/list · bid 路径 open 且命名空间隔离 · 非 owner answer 拒绝
  （0 写入）· 已回答再 answer 拒绝 · 同问变体（大小写/空白/标点 + **NFKC 全角**）拒绝并返回既有 `D#` + owner ·
  第 4 条 open 拒绝 + supersede 释放槽位 · owner 缺省（decider → 交接发起方）· 四元组推导 + **静态** `[role:…]`
  （三句误伤样例不再产生建议）· **提问方是当事人**（owner≠asker：看得见、可 supersede、不能 answer）·
  conflict 自动开决策 + 同 thread/bid 只读（answer 后恢复）· **逃生口**（对端 supersede / 25h 自动作废）·
  **bid-key 拦截** · **手工 cap 满仍能升级** · **六段全满 12 行 / 无 dropped** · **501 条扫描保留最新 500** ·
  `[decide]` 一行且只列 open · `decision:` 单一 resolver（open/answered/superseded/跨 key 歧义/旧 `decisions[]`
  兼容/`collab_todo close` 使用它）。
- **变异（强制）**：`questionHash` 去掉 `normalizeQuestion`（直接 sha1 原文）→「同问变体被拒」与「重复 open 0 写入」
  两条必红（实测退出码 1，2 项失败）；去掉 `.normalize('NFKC')` →「全角数字同问被拒」必红（S9 用例固定）。
  还原后 79/79 绿。

## [0.9.4] - 2026-11-20

> **事实账本 + settle/invalidate**。624 条消息里 **117 条（19%）**后来被撤回或更正（环境干扰 39、工具误用 33、
> 探针假象 26、口径不同 25）；撤回没有传播——00:45 的裁定到 00:59 才被对方看见，14 分钟里 67 条消息 / 85 KB
> 都在同步一个已作废的事实。本版把「事实」做成可寻址的一等值（`F1`/`F2`…）：可 settle、可引用、可撤回、可作废，
> 消息写明等级与基线，撤回沿引用**工作区级传播**。
> 工具面 **26 → 27**（新增 `collab_fact`）；新增两个全局文件（均可 `COLLAB_*_FILE` 覆盖）。

### Added

- **事实账本（R1/D4）**：`src/core/facts.ts` — `~/.config/opencode/collab-facts.json`（`workspaces[dir]` 一本账/
  工作区，设计文档的扁平形状仍可读入）。事实 `{id, claim, grade, evidence, state, basedOn, by, at, supersededBy,
  scope}`；`seq` 单调发放（裁剪后 id 不复用）、上限 **2000**（非 active 先淘汰最旧）、`tmp + rename`、
  坏文件/坏行降级不抛错。
- **`collab_fact`（R3，26 → 27）**：`settle`（`claim`/`evidence`/`grade` 必填；同 claim 覆盖旧 active 行）·
  `retract {id, reason}`（原因必填，按日计数 + 原因分类）· `invalidate {since}`（`F#` → 该事实及**显式引用**它的
  传递派生；数字 → `basedOn.facts <= epoch` 的 active 事实；`epoch+1`；工作区级）· `list`（只读，默认 active）。
  写动作需 `confirm:true`。
- **证据等级（R2/D5）**：`measured` / `inferred` / `relayed` / `unknown`；`collab_send` / `collab_reply` 新增
  `grade` / `factIds`，缺省 `unknown`。注入：`unknown` → 消息行前 **`[未标注]`**；`relayed` / `unknown` 事实
  **不得**作为另一条事实的 `evidence`（正文 `F3` 与 `factIds` 两条路径都拒，附「补 measured」的写法）。
- **三态判定（R4/D2）**：`src/core/tri-state.ts` — 本地基线 `{repo: HEAD, env: .env sha1 前 8 位, facts: epoch}`；
  `facts` 缺失 → **`fresh` + `[基线未知]`**（不再把无标记消息当 stale）；落后 → `stale`（注入「只回增量
  ≤30% 原文，不要重述已作废事实」）；两侧各有超前 → `conflict`（**本版只标记 + 注入，不自动开决策**）。
- **注入（R3/R6，每段 ≤1 行）**：`[settled:F#]` / `[retracted:F#→F#]`（每会话只播一次，seen 集合在 push 成功后写）·
  `[未标注]` / `[基线未知]` / `[stale]` / `[conflict]`（消息行 + 每轮各 ≤1 行指令）· `[glossary]`（一行摘要）。
  四段 `[mission]/[todo]/[drift]/[progress]` 的 12 行预算不变。
- **在途失效（R5）**：`invalidate` 后扫描契约，`todos[].ref.factId` 命中的 open 行标 `staleWork: true`，
  `[todo]` 行尾 **`⚠失效`**、`collab_todo list` 显示 `依据 F#`；**不自动关闭**。`collab_todo add` 新增 `factId?`
  （ref 同时记录 `workspace`，复核后按工作区过滤）。
- **glossary（R6）**：`src/core/glossary.ts` — `~/.config/opencode/collab-glossary.json`，按 `(from,to)` 排序对
  维护 3–10 条术语；`collab_send` / `collab_reply` 新增 `glossary:{ define:{term,meaning}, conflict?:[term] }`；
  同一术语第 **2** 次冲突且无「上次冲突之后」的新定义 → **拒绝发送**（0 写入）；定义 + 冲突同一条消息给齐则放行。
- **`metrics.retract_count`**：retract、invalidate **以及 settle 覆盖（supersede）**都计入当日计数（按本地日期
  分桶），原因分类在 `list` / 回执里可查。
- **`metrics.staleDeliveries`（复核口径调整）**：每次 `stale` 投递按日计数。插件不生成回复，「回复 ≤ 原文 30%」
  是**给模型的行为约定**，不是自动闸门；可审计的一半是这个计数（供人工抽检），PRD 验收已同步改写。

### Fixed（复核必改）

- **跨进程并发写不再丢整本账**：`src/core/file-lock.ts` — 每次账本/术语表写入在 `tmp + rename` 之外再套
  `<file>.lock`（`open(…,'wx')` + `{pid, at, token}` + 60s 陈旧或死 pid 回收 + `1 + delays.length` 次尝试 / 50/200/800ms，与 `withRetry` 同约定 + 之后的事件驱动等待 `fs.watch` / 25ms 兜底 / 30s 上限），
  互斥覆盖**整个 read-modify-write**；释放只在内容可解析且 token 仍是自己时删锁（空内容 / 他人 token → 不删，
  交回 60s 陈旧回收兜底）。此前两个 OpenCode 进程（不同工作区）并发
  settle 会互相覆盖，连对方整个 workspace 条目一起抹掉且无报错（复核实测 3 轮丢 21–26 条 / 50）。
  锁等待超限时是可读拒绝（`ValidationError`，不报缺陷）。`collab-glossary.json` 同型修复。
- **锁的临界区不再包含 `git`**：`settle` 的基线快照（`git` + `.env`）移到锁外，`gitHead` 按目录缓存 5s——
  否则 4 次尝试 + 单次采样在「3 进程各 25 条」的连续写下会饿死（实测 4–6 次拒绝 / 9）；改为事件驱动等待后
  15 轮 × 3 进程压测与 8 次单测均 `refusals 0/9`。
- **`retract` 不再清空 `supersededBy`**：对已 superseded 的行执行 retract 保留原指针，`[retracted:F2→F4]`
  不再退化成 `F2`。
- **`staleWork` 不再跨工作区误标**：`F#` 在每个工作区从 `F1` 重新编号；todo 的 ref 现在记录 `{factId, workspace}`，
  `invalidate` 只标记同一工作区的行（无 workspace 的旧 ref 不动）。
- **`metrics.retracted` 计入 settle 覆盖**（design §5「retract + supersede」）：同 claim 覆盖后计数 +1。

### Changed

- `collab_send` / `collab_reply` 的投递元数据与信封新增 `grade` / `basedOn` / `factIds`（不影响工具输出契约；
  `basedOn` 由发送方工作区的 `HEAD` / `.env` / ledger epoch 组成）。
- 收端 inbox 记录保留 `grade` / `basedOn` / `factIds`，`context` 注入据此标 `[未标注]` / `[基线未知]` / `[stale]` /
  `[conflict]`（无需回读 JSONL 归档）。
- `collab_index stats` 的 `facts` 行显示 `facts=0（真源在 collab-facts.json）`：0.9.4 的账本是 JSON 真源，
  不投影到 `collab.db`。

### Tests / Docs

- 新增 `test/facts.mjs`（**103 项**，已串进 `pnpm test`）：27 个工具 · settle/list（id 连续、grade 必填、
  `unknown` 可见、同 claim 覆盖且计入 `retracted`）· relayed/unknown 引用被拒（正文 + `factIds`）· retract
  （state / reason / 当日计数 / 不可重复 / 保留 `supersededBy`）· invalidate F#（根 + 派生 superseded、epoch+1、
  幂等 no-op、`[retracted:F2→F6]` 工作区级传播）· invalidate epoch · 三态 fresh/stale/conflict/无基线（D2）·
  `[未标注]` / `[stale]`（≤30% 文案）/ `[基线未知]` / `[conflict]` 注入 · `[settled]` 每会话只播一次 ·
  在途 todo 标 `staleWork` + `⚠失效` 且不关闭 · glossary 五例（含 `collab_reply`）· 发送元数据
  `grade`/`factIds`/`basedOn`（缺省 `unknown`，信封同）· 10 条进程内并发 settle 零丢失 · 跨工作区账本 / 注入 /
  `staleWork` 隔离 · 注入预算（契约 ≤12 行、事实段 ≤3 行、整块 ≤15）。
  **强制变异**：`compareBasedOn` 恒返回 `fresh` → stale / conflict 三例必红（退出码 1）；
  `withFileLock` 置空 → 3 工作区回归必红（实测单轮 lost = 22–24，退出码 1）；恢复后
  **3 个工作区（3 进程）各 25 条 × 3 轮 `wsA/wsB/wsC = 25/25/25 lost=0`、`refusals 0/9`**。
  另断言 `attempts = delays.length + 1` 且 `[50,200,800]` 每个延迟都被真正 sleep；持锁方在退避预算**之后**释放时
  会被等待（事件驱动）而不是被拒绝；`release()` 对空内容 / 他人 token 不删除、对自己 token 删除。
- 版本断言与工具数升到 0.9.4 / 27（`contract-inject` / `drift` / `gate` / `store-rebuild` / `handoff-harness`）。
- 文档：`docs/collab.md` 工具表 + §11.25（事实账本 / 证据等级 / 三态 / **跨进程锁** / 在途失效 / glossary / 偏差）；
  README 版本表；skill `collab`（工具表 + 「事实账本」小节）；PRD / implement 的 stale 验收口径改为
  「注入文案 + `staleDeliveries` 计数」（30% 是行为约定，不是自动闸门）。

## [0.9.3] - 2026-11-20

> **漂移三选一 + 挂起唤醒**。排钟会话 13:00 主线完结后没有下一项占位，空槽被 ws 集群填满，**10.8h 零提醒**；
> 一批「等 owner 批复」从未落成挂起项；「我这条之后不再回执」自声明过 3 次、下一条照旧。
> 本版让契约自己把「停摆」说出来：连续 5 轮无主线动作 / 主线挂起 > 2h / 挂起 24h 未醒 → `[drift]`，
> 且必须用 `resume` / `block` / `done` 三选一**落账**，不回答就下一轮带 `[未处置]` 再来。
> 工具面不变（仍 **26**）；无新增配置文件。

### Added

- **漂移判定（R1/D8）**：`src/core/drift.ts` 的 `evaluate(contract, now)` → `{drifted, reasons, noAdvanceTurns,
  parkedHours, expiredSuspended, lines}`。触发条件只有四条：`noAdvanceTurns + 1 >= 5`（**当前请求也计入**，
  第 4 轮安静、第 5 轮出现）/ `mission.state='suspended'` 且 `parkedAt` 超过 **2h** / suspended（或已 drifted）
  待办的 `wakeWhen` 到期 / `turn.driftAt > 0`（上次提醒未处置）。纯函数、时钟注入，无定时器。
- **三选一落账（R2）**：`collab_mission` 新增 `resume {next}` / `block {on, reason}` / `done`：
  - `resume`：`state=active`、`noAdvanceTurns=0`、`driftAt=0`，把下一步写成/更新为一条 mainline `doing` 待办，
    **并关闭同一契约里所有 mainline `suspended`/`drifted` 行**（`evidence:"resume"`）——否则 `block → resume`
    会留下一条僵尸挂起行，24h 后每轮把 `[drift]` 重新顶出来；
  - `block`：`state=suspended`、`parkedAt=now`、建/复用一条 suspended mainline 待办
    （`wakeWhen:{kind:"manual"}`、`blockingOn=on`）；重复 block 不会撑大列表；
  - `done`：`state=done`，**必须已存在 `kind:"mainline" && status:"open"` 的 next-up 占位**，否则拒绝
    （`set {state:"done"}` 走同一校验）。
  未处置 → 下一轮 `[drift]` 继续出现并加 `[未处置]`（只有上面三个动作会清 `turn.driftAt`）。
- **挂起唤醒条件（R3/R4）**：`src/core/wake.ts` 的 `wakeWhen` 结构化：
  `{kind:"reply",ref}` / `{kind:"decision",ref}` / `{kind:"time",at}` / `{kind:"manual"}`。
  `suspend` 缺 `wakeWhen`、`time` 给过去时间、`reply`/`decision` 缺 `ref` 一律拒绝；
  0.9.1 的自由文本仍然有效（按 `manual` 处理、原文渲染，不静默改写）。
  **`manual` 仍受 24h 兜底**：它只表示没有可自动观察的触发源，不是永久免打扰。
  时间型标签改为本地时区 `到期 11-20 12:46`（原先 `等 至 11-20T12:46`：前缀重复且是 UTC）。
- **24h 兜底（D17）**：`kind:"time"` 到点即到期；其余类型超过 24h 未醒 → 待办 `status:"drifted"`
  （进 `[todo]` 显示 `挂起到期`、进 `[drift]` 原因），**绝不自动关闭**；记录了一个未来 `at` 时，
  明确的截止时间让位给 24h 兜底（未到点不判漂移）。
- **注入（R6）**：`[drift]` 段（≤2 行，仅触发时出现），顺序仍为 `mission → todo → drift → progress`；
  `[todo]` 的挂起项显示 `suspended(等 X)`，`[mission]` 的 suspended 状态显示 `suspended（N 未醒）`。
- **`drifted` 待办状态**：`TODO_STATUSES` / `contract.ts` 渲染 / `collab_todo list` / SQLite DDL 的
  `todos.status` CHECK 同步（仍不是 done：保留在 `[todo]` 与 `openTodos` 里，直到被处置）。

### Changed

- **`turn.noAdvanceTurns` 的计数口径（复核 A）**：hook 先 `stampTurn` 再 `evaluate`/渲染，计数器**含当前请求**
  （首个请求 / 上一轮刚推进过 → **1**，否则 `prev+1`），`evaluate` 直接读、不再 `+1`。0.9.1 的
  `previousStart === 0 → 0` 特例与「`advancedLastTurn → 0`」会让「推进过一次后再静默」晚一轮触发、
  文案少一轮；现在两条路径都是第 4 轮安静、第 5 轮出现 `连续 5 轮`。
- **漂移评估与状态写入都在 `context` hook 里每轮执行**（读契约 → 评估 → 渲染 → 串行写 `stampTurn` +
  `markDrifted`），到期扫描不依赖定时器，插件进程退出也不会留下「永远挂起」。
- `renderInjection` 增加可选 `maxLines`（默认 `INJECT_MAX_LINES=12`）：四段上限之和为 11，
  生产预算下截断分支不可达，测试用更小的预算真实驱动「整段丢弃」。

### Tests / Docs

- 新增 `test/drift.mjs`（68 项，已串进 `pnpm test`）：4 轮安静 / 第 5 轮 `[drift]` / 第 6 轮 `[未处置]` ·
  推进一次后再静默 5 轮仍是第 5 轮触发（复核 A）· `block → 25h → [drift] → resume` 后下一轮无 `[drift]`（复核 B）·
  `resume`（缺 `next` 拒绝）· `block`（缺 `on`/`reason` 拒绝、复用挂起行）· `done`（无 next-up 拒绝、`doing` 不算、
  `set` 同校验）· `suspend` 缺 `wakeWhen` / `time` 已过期 / `reply` 缺 `ref` 拒绝 · 未来 `time` 写入与渲染 ·
  主线挂起 2.1h 触发 · 25h 未醒 → `drifted` 且不关闭、下一轮 `[未处置]` · 未来截止不被 24h 兜底误伤 ·
  legacy 字符串 wakeWhen · `close` mainline / `progress light` 归零计数 · 截断分支被丢的是 `[progress]` ·
  工具数 26；时间型 `wakeWhen` 渲染为本地 `到期 MM-DD HH:mm`。
  **强制变异**：`DRIFT_NO_ADVANCE_TURNS` 5 → 0 → 「1–4 轮不出现 `[drift]`」必红（实测，退出码 1）。
- `test/contract-inject.mjs` / `test/gate.mjs` / `test/store-rebuild.mjs`：版本断言升到 0.9.3；
  `collab_mission` schema 断言加上三个新动作（其余 83 / 62 / 30 项不变）。
- 文档：`docs/collab.md` §11.24（漂移与挂起）、§11.22（契约字段与四段注入口径）；README 工具表 / 注入说明 /
  版本表；skill `collab`「一点十五」；`.trellis/spec/frontend/opencode-plugin-ui.md` §2.13。

## [0.9.2] - 2026-11-20

> **协作闸门：接单前模型表态**。初版靠关键词/别名匹配判越界，复核当场误伤（`排钟 Redis 缓存键设计`
> 被判 outOfScope），于是**整体删除匹配**：插件不再从文本推断边界，只逼会话在 `collab_accept` 里表态
> （`scopeCheck:{ inScope, reason? }`）并逐条审计。`openTodos ≥ 8` 从「拒收新单」改成**只提醒**。
> 工具面不变（仍 **26**）。诚实边界：拦不住 `bash` 层跨仓写，只拦协作动作。

### Added

- **接单表态（R1）**：`collab_accept` 新入参 `scopeCheck:{ inScope:boolean, reason?:string }`。
  本会话 `mission.outOfScope` 非空时**必填**：缺表态（或 `inScope` 不是布尔）→ 拒绝，文案说明
  「插件不做语义判断，只负责逼你表态并记录」并给两种可复制调用 + override 形式；`inScope:false` → 拒绝接单，
  返回 `handoffTo`（`mission.handoffTo`）+ 人类 `override{reason,approvedBy}` 用法；`inScope:true` → 正常接单。
  契约缺失或 `outOfScope` 为空 → 不需要表态，行为与 0.9.1 逐字节一致。
- **审计（R2）**：**每一次表态**往 `~/.config/opencode/collab-audit.jsonl` 追加一行
  `{at,sid,kind:"accept",bid,inScope,reason,verifiedBy:"model"|"override",approvedBy?}`
  （`override` 通过后 `verifiedBy:"override"`）。未表态的拒绝、溢出提醒、`gate:"off"`、预览都不写；
  写失败只记日志、不阻断动作；`COLLAB_AUDIT_FILE` 可覆盖（测试/沙箱）。
- **人类 override**：`{ reason, approvedBy }` 两者必填、`approvedBy` 不得以 `ses_` 开头（会话不能给自己批越界）；
  单独给 `override` 而没有 `scopeCheck` 仍算未表态。
- **溢出提醒（R5 修订）**：`openTodos ≥ 8`（`open/doing/blocked/suspended`）时，`accept` / `broadcast` /
  `handoff` 的返回**末尾**追加一行 `[溢出提醒] …`——不拒绝、不改状态、不写 audit。派活是清账手段，不能因为列表长就堵住。

### Changed

- **`collab_accept` 的执行顺序**（复核 #3/#4）：`guards → chain.refresh（只读）→ evaluate → persistRefresh →
  只读分支`。拒绝时记录**零变化**（`state`/`claim`/`asked`/`attempts` 与 `<bid>.lock` 全不动）；
  「已被领取」「spawn 自领 ACK」「已闭环 / 已过期」都不经过闸门，不会被误报成越界。
- **`collab_broadcast` / `collab_handoff` 永不拒绝、永不要求表态**（R3）：只取溢出提醒；
  接收方的边界由它自己的 `scopeCheck` 把关（接管请求文案也点明了这一点）。
- `gate` 三档语义：`enforce`（默认）按上表；`warn` 把拒绝降为提示（已作出的表态照常审计）；
  `off` 完全跳过（不要求、不拒绝、不提醒、不写 audit）。写错的值回落 `enforce`。

### Removed

- **关键词 / 别名匹配整体删除**：`DEFAULT_SCOPE_ALIASES`、`scopeAliases`、`matchScope` / `matchScopeEntries`
  与 gate 内的子串/归一化代码。`grep -rn "scopeAliases\|DEFAULT_SCOPE_ALIASES\|matchScope" src/` 为空。
- **注入里的 `[scope]` 小节**（同一个关键词匹配器）：契约注入从五段变**四段**
  （`[mission] [todo] [drift] [progress]`，每段上限不变、总上限仍 12 行）。边界只在 `[mission]` 作为声明展示。
- 本任务草稿期曾引入的记录字段 `gateWarn` 与承接方「边界提示」行在定稿前删除（该字段从未出现在任何已发布版本）。

### Tests / Docs

- `test/gate.mjs` 重写（62 项，已串进 `pnpm test`）：缺表态拒绝（两种可复制调用、记录逐字节不变、无 lock、
  不写 audit）· `inScope:false` 拒绝 + `handoffTo` + audit（model）· 合法 override 放行 + audit（override）·
  `approvedBy:"ses_…"` 拒绝 · `inScope:true` 接单 + audit · 无 `outOfScope` 不需要表态且无 audit ·
  `open=8` 时 accept/broadcast/handoff 全放行 + 提醒行 · 「已被领取」/ spawn 自领不被改写 ·
  `reply`/`send` 永不校验 · `gate:"warn"` 只提示 · `gate:"off"` 全跳过 · protected 行为不变 ·
  audit 行形状（无 `verdict` 字段，`inScope` 布尔，`verifiedBy ∈ {model,override}`）。
  **强制变异**：「缺 `scopeCheck` 拒绝」改成放行 → 该组 8 项红（实测，退出码 1）。
- `test/contract-inject.mjs` 83 项：删除 `[scope]` 用例，改为断言「四段齐全且没有 `[scope]` 行」；
  12 行上限现由四个 section 的上限之和（11 行）保证，不再有可丢弃的段落。
- 文档：`docs/collab.md` §11.22（四段注入）/ §11.23（表态 + 审计）重写；README 工具表 / 配置表 / 版本表；
  skill `collab`「一点十三 / 一点十四」重写；`.trellis/spec/frontend/opencode-plugin-ui.md` §2.13；
  任务 `prd.md` / `design.md` / `implement.md` 同步口径变更。

## [0.9.1] - 2026-11-20

> 主线开始有记忆：`collab-contract/<sid>.json` 存主线 / 里程碑 / 待办，`context` hook **每轮**重新注入五段
> （`[mission] [todo] [drift] [scope] [progress]`，≤12 行）。旧的一次性注入（展示后进 `injected[]` 注销）
> 在连续两轮用例下必红。工具面 **23 → 26**。

### Added

- **契约存储（R1）**：`~/.config/opencode/collab-contract/<sid>.json`，五面 `mission / plan / todos / peers`
  （+ `turn` 计数）。写路径 `tmp + rename`；读路径**惰性创建**（只读不落盘）；坏字段逐项归一化，未知版本视为空。
  `COLLAB_CONTRACT_DIR` 可覆盖（测试 / 沙箱）。
- **`collab_mission`（R2）**：`get / set / confirm`。主线锚按「`.trellis/.runtime/sessions/*.json` 的
  `current_task` → 工作区**恰好一个** `in_progress` 任务 → 空」解析，不猜标题、不跑 `task.py`；
  多个 `in_progress` 明确报「不猜」。`confirm` 一次后固定，`set` 覆盖必须 `reconfirm:true` + 非空 `by`
  ——**自动推断永不覆盖人工确认**（D7）。`get` 在无任务时用会话首条人类指令作建议，且不写盘。
- **`collab_progress`（R3/D20）**：`list / add / light`。里程碑只能被**可校验 evidence** 点亮：
  `commit:<sha>`（存在且是 HEAD 祖先）/ `file:<path>:<line>` / `test:<path>` / `decision:<id>`
  （读 hand-off 的 `decisions[]`；独立决策账本在 0.9.5）。无 evidence / 校验失败 → 可读拒绝、0 写入；
  点亮后 `plan.lastAdvancedAt = now`、`turn.noAdvanceTurns = 0`；同一 evidence 重复点亮不重复推进。
- **`collab_todo`（R4）**：`add / close / defer / suspend / list`。`close` 必填 evidence（四类形式先校验）；
  `suspend` 必填 `wakeWhen`；`add` 支持 `status:"doing"`（`[未收尾]` 的输入）。
- **五段注入（R5）**：`[mission] ≤3 · [todo] ≤4 · [drift] ≤2 · [scope] ≤2 · [progress] ≤2`，固定顺序累加，
  **超 12 行即停**、放不下的段落整段丢弃。**每轮重算、绝不写 `injected[]`**；`[todo]` 只列 top3 +
  `还有 N 条`；`[scope]` 用本轮最新消息匹配 `outOfScope`（`|` 分隔别名），命中才出现并给「转交 / 拒绝 / 问 owner」。
- **`[未收尾]`（R6 的实现偏差）**：插件没有 idle 钩子，改为**下一轮回溯**：上一轮结束时 `doing`、且本轮前
  未被更新（`updatedAt ≤ turn.lastAt`）的 todo 标 `[未收尾]`。`turn` 只在契约文件已存在**且**有 todo 时写，
  没有契约的会话不会被 hook 建文件。

### Changed

- `context` hook 的契约块排在最前，独立 try/catch：契约失败不影响未读消息 / 交接 / 感知行。
- 工具注册顺序追加 `collab_mission` / `collab_progress` / `collab_todo`（`/api/tool` 读顺序，23 → 26）。
  `collab_progress` / `collab_todo` 的写动作沿用插件约定：`confirm:true` 才写。
- 版本三处同步：`package.json` / `src/constants.ts` / `src/gui.tsx` 探针（`0.9.1`）。

### Fixed（0.9.1 复审：读侧静默丢行）

- **todo 读侧按总数截断**：`normalizeContract` 原先对 `todos` 做 `slice(0, 50)`，而 `add` 只数 open——第 51 行起
  「add 报成功、所有读者看不到、下一次 id 复用并覆盖」。现在读侧**保留全部 active（open/doing/blocked/suspended）**，
  只把 closed/dropped 历史裁剪到最近 `CONTRACT_TODO_KEEP_CLOSED=50`；淘汰的只可能是已关闭历史。
- **id 单调**：新增契约字段 `todoSeq`（highest ever issued，迁移时从原始行推导）。关闭历史被裁剪后也不会复用 id；
  重复 id（旧 bug 留下的文件）读时按「后写优先」去重。
- **写后自检**：`writeContract` 先归一化再落盘并**返回读者可见的同一份**；`add` 用该返回值断言新行可读，
  读侧再截断会抛 `InvariantError`，不再「成功但读不到」。
- **同毫秒推进**：`stampTurn` 的「本轮有推进」由严格 `>` 改为 `>=`，与 `[未收尾]` 的 `<=` 对称；同毫秒
  `progress light` + 请求会把 `noAdvanceTurns` 归零。

### Fixed（0.9.1 复核）

- **并发 add 重复 id**：`collab_todo add` 的 id / 上限与 `collab_progress add` 的存在性 / 上限都移进
  `updateContract()` 的串行 mutate 内——修前 `Promise.all(3 × add)` → `[T1,T1,T1]`，修后 `[T1,T2,T3]`；
  同 id 里程碑并发 add 也只留一行。
- **`turn.count` 只在有 todo 时推进**：契约文件存在即**每轮无条件**推进 `count/lastAt/startedAt`；
  mission-only / milestone-only 契约 3 次请求后 `count=3`（修前均为 0，0.9.3 漂移判定会永远从 0 起算）。
  `noAdvanceTurns` 改为独立条件（上一轮有已验证推进才归零，否则 +1；阈值判定仍属 0.9.3）。
- **`[未收尾]` 晚两轮**：新增 `turn.startedAt`（本轮请求开始），判定改为
  `status='doing' && updatedAt ≤ 本轮 startedAt`——请求中途新建的 doing 在下一轮即被标（修前两边都不满足）。
- **`ambiguous` 锚点噪声**：2+ `in_progress` 且**无契约**时不再注入（修前每次 4 行「未设置」且不含歧义信息）；
  有契约时 `[mission]` 行写明「有 N 个进行中任务，未选定」并给 `collab_mission set` 的 `taskPath`。
- **`confirm` 缺省 `by=会话 id`**：`confirm` / `reconfirm` 均强制 `by`（缺省可读拒绝），人类确认不再与模型自确认混淆。
- **测试覆盖**：50 closed + 10 open 的读侧保留 / T61-T62 可见 / 只裁关闭历史与 id 不复用（T66）/
  同毫秒 `noAdvanceTurns` 归零；并发 add、todo-less 契约的 `turn.count`、`[未收尾]` 两轮序列与关闭后不标、`defer/until/kind:"collab"`、
  三个工具的 `list`、`[scope]` 走 hook 且随消息变化、`ambiguous` 静默/显式、坏契约文件不抛、`confirm` 缺 `by` 拒绝。

### Tests

- 新增 `test/contract-inject.mjs`（**82** 项）：工具面 / 连续两轮注入 / 无 evidence 与假 commit 拒绝 /
  真 commit 点亮 + `lastAdvancedAt` / 同 evidence 不重复推进 / confirm 后 set 拒绝与 reconfirm 通过 /
  无任务 `[mission] … [未确认]` / 10 条 todo 只列 3 条 + 「还有 7 条」/ suspend 缺 `wakeWhen` 拒绝 /
  close 缺 evidence 与文件不存在拒绝 / 截断时 `[progress]` 整段丢弃 / `[未收尾]` 回溯 / 主线锚
  （指针 > 唯一任务 > 多任务不猜）/ `get` 用首条人类指令建议且不写盘。
- **变异实测**：注入改回「写 `injected[]` 后注销」→ `request 2 still carries [mission]` 等 6 项红（43/49）；
  还原后 49/49。原始输出见任务报告。
- **测试隔离**：所有导入 server 模块的套件新增 `COLLAB_CONTRACT_DIR` 固定到临时目录（0.9.0 的 B1 规则延续），
  真实 `~/.config/opencode/collab-contract/` 不会被测试读写。
- 回归：**900 + 13 + 20 + 53 + 54 + 30 + 82 + 9 + 60 + 47 + 82 = 1350**；工具数 **26**；
  全段场景（mission+todo+drift+scope+progress）实测 **12 行**（恰好塞满）；10 条 todo 场景 **8 行**（3 条明细 + 还有 7 条）。

### Notes（与 design 的偏差）

- `decision:` evidence 在 0.9.1 读 hand-off 的 `decisions[]`（`collab_decisions` 写入即已决策）；
  design §5 提到的独立决策账本要到 0.9.5，拒绝文案里已写明。
- `[drift]` 本版只预留渲染位（生产路径永远传空）；截断顺序用纯函数 `renderInjection` 注入 drift 行验证。
- `collab_todo add` 额外接受 `status:"open"|"doing"`：没有它就无法产生 `doing` 待办，`[未收尾]` 无从验证。

## [0.9.0] - 2026-11-20

> 消息终于存下来了：每条投递写一行 `Envelope`（全文），旁边维护一份**可删可重建**的 SQLite 投影；
> 看板/状态优先读投影，投影不新鲜就回落 JSON。22 个工具的输出逐字不变，只多一个 `collab_index`。

### Added

- **`collab-messages.jsonl`（R1）**：append-only 真源，一行一个 `Envelope`。`body` 存**全文**；
  单行按**编码后**（`JSON.stringify` 之后）≤1MB 分片——引号 / 换行 / CJK 的转义都算进去；
  同 `id` + `part` 连续写、读时合并；每行带 `sha256`；超过 256MB 轮转为 `…-1.jsonl` / `-2` …。
  坏行（非法 JSON / 半行 / 哈希不符）跳过并计数，绝不抛。
- **`collab.db` 投影（R2/R5）**：12 张表 + `messages_fts`（FTS5，外部内容表）；`WAL` + `busy_timeout=5000`；
  typed 列 + `*_json` 原始对象（`handoffs.record_json` / `locks.record_json` / `queue.item_json`）；
  `messages.body` 全文、**FTS 只索引前 8192 字符**（CJK ≈ 24KB）；`messages.resend_of` 标记重发行；
  CHECK 约束落地（grade / handoffs.state / threads.state /
  facts.state / todos.status / decisions.status）；旧库用 `ALTER TABLE ADD COLUMN` 增量迁移。
- **`collab_index` 工具（R3/R6）**：`stats`（只读）/ `rebuild`（tmp → checkpoint → `fsync` → 原子 rename；
  幂等；失败保留旧库；默认最近 180 天）/ `backfill`（24 handoff / 49 thread + 当前 locks / queue；
  正文不可得 → **不伪造 messages 行**，`meta.backfilled=1` 标记）。工具面 **22 → 23**。
- **读路径切换（R5）**：快照的 locks / handoffs / queue、`collab_status`、`collab_threads` 先读投影；
  需 `meta.full_sync_at` 存在且**该源自己的水位**（`synced_broadcasts/locks/queue/threads`）≥ 源文件 mtime，
  否则回落 JSON。读路径不建库：库不存在时直接回落，磁盘上不会多出 `collab.db` / `-shm`。
  `writeBroadcast` / `writeLock` / owner-queue 写穿镜像；索引 reader 与 JSON reader 逐字段相等（有变异证明）。
- **消息覆盖**：`collab_escalate` / `collab_freeze` 通知（notify）· `notifyRequester`（note）· `[ack]`（ack，
  同 cid 只写一次）· 受限重发（request，`_r<n>`）· 缺陷上报（note）六处投递补进历史。
- **降级（R4）**：`storage:"json"` **一次也不 import** sqlite；库损坏 / 驱动异常 → 进程级熔断；
  懒建库与 `rebuild` 都写 `meta.schema`（`stats.available` 与读者同一口径）；快照 `index:{available,reason?}` →
  GUI / TUI 显示 `[索引不可用]`，不隐藏任何行。
- **配置**：`storage`（默认 `"sqlite"`）/ `dbPath`（默认 `~/.config/opencode/collab.db`，支持 `~`，
  也可用 `COLLAB_DB_FILE`）。

### Changed

- 投递成功后写历史（JSONL 先、索引后）；**索引失败不阻断投递**，真源写失败则跳过索引（S2）。
- **mirror 异步**：写广播/租约/队列只入队，0ms 合并后由 `flushMirrors()` 应用——写路径不等 SQLite（S11）。
- mirror 不清零 `frozen`（S9）；`rebuild` 在事务内补 `meta.schema`（P1-1）；只读路径绝不建库（P1-2）。
- `rebuild` 持 `<dbPath>.lock`（60s 判陈旧），写方短暂等待；`openDb` 用 `stat(path).ino` 检测换库，
  rename 后自动重开——否则写入会落到被 unlink 的旧 inode（实测 40 条丢 16 条）。rename 后再做一次
  jsonl 增量回放。
- `collab_index stats` 对 `facts` / `todos` / `decisions` / `progress` / `metrics` 标注「本版不写入」，
  不再只打印 0。

### Tests

- 新增 `test/store-rebuild.mjs`（30）与 `test/delivery-history.mjs`（9）。
- **测试隔离（B1）**：所有导入 server 模块的套件都固定 `COLLAB_MESSAGES_FILE` / `COLLAB_DB_FILE` 到临时目录，
  并断言真实 `~/.config/opencode/collab-messages.jsonl` / `collab.db` 的 mtime+size 不变
  （0.9.0 首版曾把 616 条 fixture 消息写进真实目录）。
- 变异实测：`sent_at` 写 `Date.now()` → 幂等 + `sent_at` 断言红；索引 reader 丢 `priority` → R5 等价红；
  去掉 rebuild 锁等待 / inode 校验 → 并发用例 40 行掉到 24 行；rebuild 不写 `meta.schema` → P1-1 红；
  mirror 推进无关水位 → P1-3 红。
- 回归：**900 + 13 + 20 + 53 + 54 + 30 + 9 + 60 + 47 + 82 = 1268**；工具数 23。
- 回填实测：handoffs **24** / threads **50**（宿主；fixture 断言 49）。

## [0.8.2] - 2026-11-19

> 关系图能看清了：画布放大一倍，节点分层排布，标签截断，滚轮/双指可缩放、可拖拽平移。

### Added

- **关系图缩放/平移**（R1/R2）：滚轮或触控板双指缩放 **0.6×–2.5×**，以**指针位置为中心**
  （指针下的图坐标不动）；空白处按住拖拽平移，视图最多离开画布 10%，越界自动拉回；
  **双击空白**复位到 1×；双击节点不复位。缩放/平移只改 SVG 的 `viewBox`，节点几何与图数据不动，
  所以缩放后点节点选中、`▸/▾` 折叠仍然准确。拖动监听在组件卸载时摘除。

### Changed

- **画布 320×180 → 640×360**（R3），节点按「中心 1 + 内环 ≤6 + 外环其余」分层；标签统一截断到
  **8 个码点**（含 `…`），盒宽随标签伸缩（44–96），任意两节点包围盒**不相交**（布局自检，
  环排布不满足就退回网格）。同一快照两次布局字节一致，输入倒序也一致（沿用码位排序）。
- **布局与视图变换抽到 `src/core/graph-layout.ts`**：`layoutGraph` / `truncateLabel` / `viewBoxOf` /
  `zoomBy` / `clampZoom` / `clampPan`，纯函数、无窗口依赖，`__internals` 导出供确定性测试使用。
- TUI 文本树不变（R6）。

### Tests

- `test/graph-shape.mjs` 36 → 53：三档 `viewBox` 逐字、指针为中心、缩放/平移钳制、8 节点与 1…24 各计数
  包围盒不相交、两次布局一致、输入倒序一致、8 码点截断（emoji 不劈半）。
- `test/gui-panel.mjs` 68 → 82：滚轮上/下与两端钳制、拖拽越界 ±64、双击空白复位 / 双击节点不复位、
  缩放后点节点仍选中且节点几何未变、轮询保留缩放；PN11 追加「渲染出来的 8 个盒不重叠 + 标签 ≤8」。
- 变异实测：去掉布局自检（2+1 红）、去掉 `clampZoom`（1+1 红）、去掉 `clampPan`（3+1 红）。
- 回归 `899 + 12 + 20 + 53 + 54 + 60 + 47 + 82`；工具数仍 22。

## [0.8.1] - 2026-11-19

> 0.8.0 漏掉的行内交互补齐；列表行改成与宿主的会话列表一致的两行。

### Added

- **行内交互**：点**标题**在标签栏打开该会话（`tabs.open({server,id},{focus:true})`），点**会话 id** 复制完整 id 并 toast；
  两者都阻止冒泡，整行点击仍然只做选中。
- **右侧详情头**：完整 sid 可点击复制。
- **TUI**：`o` 打开选中会话（`ui.tabs.focus`），不支持标签页时给可读提示；详情首行显示**完整** sid 便于终端选中复制。

### Changed

- 会话列表行改为**两行**（与宿主会话列表同构）：第一行标题 + `[current]/[archived]/[frozen]/[urgent]`，
  第二行 agent + 短 id（小字、muted）。
- 链接不再常驻下划线：仅在 hover 时出现；整行 hover 有底色。

### Tests

- `test/gui-panel.mjs` 65 → 68：标题只跳不选中 / id 只复制不选中 / 整行只选中。
- 回归 `899 + 12 + 20 + 36 + 54 + 60 + 47 + 68`。

## [0.8.0] - 2026-11-19

> 0.8.0 的看板重构拆成三个子任务（结构 → 关系图 → 动作）。本节已收 `board2-layout`
> （主从布局）、`board2-graph`（三级关系图）、`board2-actions`（加急/冻结/解冻/归档，四个需确认的写动作）
> 与 P2 的 `sender-name`（注入头带发出方名称）；版本号由父任务在子任务齐了之后统一发。

### Added

- **看板快捷动作（0.8.0，`board2-actions`）**：GUI 右详情的关系图下方多一行四个按钮
  `加急` / `冻结` / `解冻` / `归档`。点击**先确认**（`ctx.dialogs.prompt` 问理由 / `dialogs.confirm`），
  确认后调 `collab.state.escalate|freeze|unfreeze|archive`，回执（成功或拒绝原因）用 toast 展示；
  成功后 `store.load()` **刷新一次**（不新增轮询）。
  - **RPC（additive）**：`CollabState` 增四个写方法，入参 `{ target, reason?, mode?, until?, scope?, restore?, session? }`，
    统一返回 `ActionReceipt { ok, action, target, detail }`。可读拒绝（protected / 冻结 / 校验 / 宿主拒绝写入）
    返回 `ok:false` + `detail`，不抛；只有传输失败才 reject。`snapshot` 增可选 `actions:boolean`
    （`collab.json` 的 `boardActions`，默认 true；`false` 只隐藏动作行，RPC 仍可调）。
  - **抽 core（不复制规则）**：新增 `src/core/actions.ts`（`escalateAction` / `freezeAction` / `archiveAction`），
    工具与 RPC 调**同一批函数**；`collab_escalate` / `collab_freeze` / `collab_archive` 只保留 description /
    schema / `confirm` 接线，**全部 883 条旧断言逐字不变**。
  - **门禁（服务端强制）**：加急目标 protected（含血缘）→ 看板路径**拒绝**且 **0 prompt + 0 队列项**
    （工具仍走 0.6.0 的 urgent 队列路径，二者由 `protected:"queue"|"refuse"` 区分）；只读 agent
    （`explore`/`plan`）→ `queue(forced)`；目标冻结（会话/工作区/bid）→ 先解冻；归档 `[protected*]` 拒绝且不 PATCH。
  - **审计（R5）**：每次写动作向 `~/.config/opencode/collab-audit.jsonl` **追加一行**
    `{ at, actor, action, target, ok, reason }`（成功与失败都写；失败记回执 `detail`）。只追加、不轮转；
    写失败只打日志，不回滚已发生的动作。`COLLAB_AUDIT_FILE` 可覆盖路径（测试）。
  - **无 dialogs 的降级**：老窗口 / 测试宿主没有 `ctx.dialogs` 时改为**两步点击**（第一次只上膛，
    第二次执行），加急用固定一行理由——不确认绝不写（记在 docs §11.20 的已知限制）。
  - 测试：`test/handoff-harness.mjs` 883 → **898**（S108：注册/`actions` 标志/protected 拒绝 0 prompt+0 队列/
    只读降级/冻结中加急被拒/解冻/归档↔恢复/protected 归档拒绝/审计逐条字段/`boardActions:false` 仍可调/
    snapshot 零写入）；`test/gui-panel.mjs` 47 → **61**（PN12：四按钮/prompt→confirm→RPC/成功 toast + 一次刷新/
    取消两处 0 写入/拒绝 toast 仍可交互/RPC 抛错/两步点击/`actions:false` 隐藏）。
- **入站注入头带发出方名称（0.8.0，`sender-name`）**：投递到对端会话的消息头从
  `[collab:ses_e176…2HXy][reply:t_…]` 改为 **名称在前**：
  `[<发出方会话标题>][collab:ses_e176…2HXy][reply:t_…]`，读的人不必再反查截断 id。
  - 标题截断 **20 字**（超出 `…`），`]` → `）`（否则会提前闭合名称段、破坏机读头）；只多这一段
    可读前缀——`[collab:…]` / `[kind:…]` 的位置与内容不变，`COLLAB_ENVELOPE_RE` /
    `extractInbound` / 去重 / 注入预算 / protected 规则全不受影响（正则改为容忍可选前置名称段）。
  - 标题按 sid 缓存 **10 分钟**：同一会话连续投递只查一次 `ctx.session.get`（改名最多滞后 10 分钟）；
    **只有成功读取才缓存**，宿主不可读时下次重试。
  - 取不到（宿主不可读 / 无标题 / 空串）→ 与 0.7.0 格式**逐字一致**（只去掉名称段）。覆盖
    request / reply / note / 接管请求 / 重发 / ACCEPT·DECLINE note；`[ack]` 机器噪声不带头。
  - 测试：`test/handoff-harness.mjs` 870 → 883（四类 kind、接管请求、ACCEPT note、20 字截断、
    `]`→`）`、取不到标题逐字退化、同一 sid 两轮只查一次宿主、带标题信封仍解析出 from/threadID/正文）。
- **看板主从布局（0.8.0，`board2-layout`）**：GUI 的 `collab` 面板从「单栏 + 行内展开」拆成
  **左列表（CSS grid `320px`）/ 右详情（`1fr`）**。左列表仍是 0.6.0 的三层树（工作区头 → 会话行 →
  `已归档 N` 折叠段 + `· 未归属` 兜底），点行改为**单选**（`›` + `collab-session-selected`），不再行内展开。
  - 右详情自上而下：`DetailHeader`（标题 / agent / **完整 sid** / `[archived]` / `[frozen]` / `[urgent]`）→
    `GraphSlot` → `ActionRow` → `DetailItems`（锁 / 交接 / owner 队列 / `↳` 拉起的会话，复用 `core/board.ts`
    的派生）。两个槽位渲染**空元素**（`data-collab-slot="graph"` / `"actions"`，`min-height:0`），
    供 `board2-graph` / `board2-actions` 原地挂载，不重排布局、今天不占高度。
  - 选中是 `createSignal<string | null>`（按 **sid**），组件内存：2 s 轮询换 `data` **不重置**选中
    （测试用 `data-collab-at` 计数证明期间确实换过快照）；选中的会话离开快照（活跃与已归档都找不到）才
    清空并 `toast`「该会话已不在快照中」；一次失败/没有快照不算消失。
  - 窄窗口（`matchMedia('(max-width: 640px)')`，没有 `matchMedia` 的宿主按宽屏）：单栏回落，
    `selected ? 详情 : 列表`，详情顶部「← 返回列表」；CSS 同一断点把 grid 收成一列。
- **TUI 选中行详情（0.8.0，`board2-layout`）**：树本身不变。`j`/`k` 移动光标即选中，树下方追加
  **3–5 行**详情（`详情 <sid> · <agent> · <标题>` + `N 持有 · N 排队 · N 交接 · N 队列 · N 拉起` +
  最多 3 条锁/交接/队列/`↳`，超出以 `… +N` 结尾）；`escape` 清除选中。挂载时未选中，
  所以 0.6.0 的树断言逐字不变（`enter`/`space` 与鼠标点击仍只展开/收起，**不**打开详情块）。
- **三级关系图（0.8.0，`board2-graph`）**：新增纯派生 `src/core/graph.ts`
  `buildGraph(snapshot, freezes, { level, workspace?, session?, now? }) → { nodes, edges, truncated }`，
  GUI 与 TUI **同一份**（禁止各自算；与 `core/board.ts` 一样无 `node:` 导入、无时钟、无 I/O）。
  - 三级：**L0** 未选中 = 工作区为节点、跨工作区交接为边（同一对工作区合并为一条 `count`，同区不画自环）；
    **L1** 选中工作区 = 该区会话 + 每条出区边对应的一个**对端工作区节点**（不展开对方会话；快照没有对端
    目录的边直接丢弃，不猜）；**L2** 选中会话 = 中心 ±1 跳，上限 **8** 节点，超出进 `truncated`（GUI `+N`）。
  - 边：`handoff` = `from → claimBy`；`origin` = `origin.sid → from`（0.7.0 对接人；0.8.0 起由
    `SnapshotHandoff.origin` 透传 `record.origin.sid`，与 `from` 相同则不写、缺失不画）；`spawn` =
    `from → spawned ?? claimBy`（一条 spawn 记录只画 spawn，不再追加 handoff 副本）；`subagent` = `parent → sid`。
  - 确定性（R4）：节点按 `id`、边按 `from + kind + to` **码位**排序（不用 `localeCompare`）。因此同一快照
    两次渲染字节一致，且**输入数组倒序也一致**（测试两条都断言）。
  - GUI（`src/gui.tsx` 的 `GraphSlot`）：内联 SVG、固定坐标空间 320×180、环形布局（无图库 / 无力导向）；
    点会话节点 = 选中（联动左列表与 items），点工作区节点或左侧工作区标题 = L1；节点角标 `▸/▾` 折叠
    **一跳邻居**；悬停高亮相邻边；`+N` 显示截断。折叠集合与悬停是**组件本地信号**，2 s 轮询不重置；
    `GraphSlot` 仍是带 `data-collab-slot="graph"` 的真实元素（主从布局的槽位契约不变）。
  - TUI（`src/tui.tsx`）：`collab.status` 面板树下方追加文本树，缩进 2 空格、深度上限 3；
    `─交接─▶` / `┄origin┄▶` / `┈agent┈▶` / `↳`；每行 `clip` 到面板宽度，窄终端 `…`（30 列实测不崩）。
    级别跟随 `j`/`k` 选中的会话（L2），未选中是 L0；不新增 RPC。
  - 只读（R5）：图只过滤已有快照；点击只写两个本地选中信号。没有释放 / 归档 / 解冻 / 投递。
  - 测试：新增 `test/graph-shape.mjs`（36：L0/L1/L2 节点·边·方向·类型、**经 `buildSnapshot`/`toHandoff`
    的真实 origin 边**、`+N`、两次构建与**输入倒序**一致、目录 hash 前后不变、老快照/未知会话不崩）；
    `test/snapshot-shape.mjs` 50 → 52（`origin` 透传两例：有 / 等于 `from` 不写）；
    `test/gui-panel.mjs` 34 → 47（三级别、点节点联动、折叠/展开、悬停高亮、`+N`、轮询后选中与图不变、
    四类边线型 `stroke-dasharray`）；`test/tui-render.mjs` 56 → 60（L0 `─交接─▶`、选中后 L2 `↳`、
    30 列 `…`）。变异四组实测失败：边方向画反、去掉排序、去掉 origin 透传、把 spawn 改回实线
    （详见任务 `research/impl-notes.md`）。
- **测试**：`test/gui-panel.mjs` 17 → 34（分栏结构、槽位元素、点选联动、详情内容与顺序、轮询计数证明、
  消失清空 + toast、窄屏单栏 + 返回列表）；`test/tui-render.mjs` 49 → 56（挂载无选中、`j` 后 3–5 行、
  计数与明细行、`k` 跟随、`esc` 清除）；`board2-graph` 再加 `test/graph-shape.mjs` 36、
  snapshot-shape 52 与 gui-panel 47 / tui-render 60（见上）。工具数仍 22，无写路径（快照只多一个
  可选 `handoffs[].origin` 字符串）。

## [0.7.0] - 2026-11-19

> 0.6.0 复核对 `board` 留下的三条低风险 nit 一次收掉：**冻结判定回到一份实现**、
> **孤儿行有了纯单测**、**按键分派按宿主的 `enabled()` 门控测**。不改行为、不改快照契约、不新增依赖
> （该批本身不增工具；同一发布窗口另一任务新增了 `collab_threads`，见下）。
> 同一发布窗口还收了 **协作自动感知**（`11-19-collab-awareness`）：一行双计数提示 + 承接方两行协议头，
> 以及 **交接对接人 `origin`**（`11-19-collab-origin`）：转发链不再丢链头（实测 4 跳 → 2 跳），
> 以及 **thread 聚合 + 状态降级**（`11-19-collab-threads`）：一对会话的 7 个并行 thread 一眼看清，
> 消息 thread 的 `collab_status` 不再报错（工具 20 → 21）；
> 以及 **BLOCKED 结构化**（`11-19-collab-blocked`）：真正推动进展的那一句「最小判别实验」不再埋在长正文里
> （投递正文 / 承接方注入 / `collab_status` 三处同显，工具面不变）；
> 以及 **契约决策记录**（`11-19-collab-decisions`）：契约级决定写进交接记录、只读可拉取（工具 21 → 22）。

### Added

- **协作自动感知（R1–R5，`src/core/awareness.ts`）**：`context` 注入**末尾**追加一行
  `协作：本工作区候选 N（collab_handoff） · 其它工作区候选 M（collab_broadcast，需提案）`。
  0.6.0 之后工具齐全，但「何时用哪个通道」仍靠人提醒（实测 A(issues-wt) → B(mojoy-studio) 全靠人点）。
  - N = 同 `ctx.location.directory` 的根会话（排除自己 / 子会话 / 已归档）；M = 其它工作区同口径会话数，
    一次 `session.list` 页内去重；单边为 0 省略该半句，两边都 0 不注入。
  - 抑制：`awareness:"off"`、`[protected*]`、当前会话有**自己发起的未闭环交接**（`from.sid = 自己` 且
    state 非 `done/blocked/expired`）。
  - 成本上界（R3）：每会话每 **10 分钟**最多一行（进程内 Map）；每窗口 2 页（一页带 `directory` 数 N、
    一页全局数 M，`listedAt` 让两者都只读一次）；宿主列表抛错 → **M 省略、只写 N、不抛**。
  - 只读（R4）/ 预算：不写记录、不建 thread、不投递；`maxInject` 已满（未读已占满）时本行**先让位**，
    而且只有 `event.system.push` 成功后才记 10 分钟窗口（与 §11.9.3 的 F1 规则一致）。
- **承接方协议头（R2，`protocolHeader`）**：`collab_handoff` 投递正文、peer 接管请求注入块与
  `takeoverBody`（spawn / 叫醒 / 重发）最前面的行固定为 `你是承接方（bid=… / thread=…）` +
  `collab_reply { threadID:"…", text:"[handoff] DONE <bid> <摘要>", confirm:true }`（阻塞同形，`BLOCKED`）；
  peer（无 thread）为 `[handoff] DONE|BLOCKED <bid> <摘要>`（写进 `collab_send` 的 `text`）。正文的 ①②③ 与 DECLINE 不变。
- **配置项 `awareness`**（`collab.json` / 插件 options，默认 `"line"`，`"off"` 关闭）：启动日志打印
  `awareness=…`；`DEFAULTS` 增 `awareness`，`__internals` 增 `awarenessText` / `AWARENESS_TTL_MS` /
  `AWARENESS_LIST_LIMIT`（纯渲染 + 两个界值可无宿主单测）。
- **交接对接人 `origin`（R1–R5，`11-19-collab-origin`）**：记录新增可选
  `origin?: { sid, role?, directory? }`（旧记录缺省，`normalizeOrigin` 容忍未知/畸形值）。真实链路
  A(`ses_edc3…`) → B(`ses_e0e3…`) → C(`ses_e4c0…`) 里 B→C 的 `from` 只能是 B，缺了链头的 C 遇阻塞只能
  回 B → B 转 A → A 在别的 thread 回话（**4 跳**）；现在 C 直接看得到 A 并直接把 `[handoff] BLOCKED <bid>`
  发给 A 即闭环（**2 跳**）。
  - **入参**：`collab_handoff` / `collab_broadcast` / `collab_send` 都接受 `origin`（`ses_…` 或别名）。
  - **一层继承（R4）**：未显式给时，若当前会话是某条未闭环交接的承接方（`claim.by = 本会话`），取该记录的
    `origin ?? from`；否则 = 本会话。B 转发 A 的活儿**一个字都不用填**，C 的记录里就是 A。
  - **存储**：`origin.sid === from.sid`（自己就是链头）不写、不渲染 → 单跳交接的输出与 0.6.0 逐字一致。
  - **渲染（R3）**：`protocolHeader` / `takeoverBody` / peer 接管请求块在协议头之后加一行
    `对接人（非本单发起方）：ses_A @ <dir>`（仅当 `origin ≠ from`）；`handoffActions` 的 ② 之后同一行，
    并给「跨层结论可直接发给它」的可复制 `collab_send`（同一条 `[handoff]` 行也能闭环本单——
    仅限本单发起方或对接人，第三方发送不会闭环；见下方 Fixed）；
    `receiptMode:"pull"` 只显示、不邀请 `collab_send`。
  - **展示**：`collab_status` 头部 `origin=ses_… @ <dir>`，`collab_list` 行尾 ` via ses_…`（同样仅当 `origin ≠ from`）。
  - **`collab_send`**：只在**显式** `origin` 时把同一行写在正文首行（不写记录、不继承）；无 `origin` 正文逐字不变。
  - **拒绝**：未知别名 = 可读错误（`未知对接人 "…"：既不是 ses_ 会话 id，也不在别名表里`），0 写入、0 投递。
  - **`directory` 尽力而为**：继承时沿用上一跳目录；显式 sid 时向宿主要一次会话信息（`fillOriginDirectory`，
    失败只显示 `(未知目录)`，不抛）。`origin` 本身不产生投递。
  - **「发给对接人也能闭环」是真的（复核 B，`src/tools/shared.ts` + `send.ts`）**：`collab_send` 的
    「正文 `[handoff]` + bid 归属该单 + 发送者是该单领取人」遗留回执形态，目标从 `from.sid` 扩展为
    **`from.sid 或 origin.sid`**，按 `kind=reply` 投递；接收侧才认、本单才闭环（复核前这条承诺是假的：
    发给 A 的消息到了，`state` 仍停在 `acked`）。**两处刻意拆开**：`acceptOrigin` 只参与 **kind 改写**，
    `allowProtectedReply` 仍只看 `from.sid` → `origin` 指向 `[protected*]` 时照旧拒投；第三方目标仍是
    普通 `request`，不闭环（S100 用真实投递回放同时断言正反两面）。
- **跨 thread 正文去重（target 维度）+ `force:true`（R1–R5，`11-19-collab-dedupe-target`）**：
  `collab_send` / `collab_reply` 的 60s 同文幂等不再只看 thread——同一 **target 会话**收到同一句（换 thread
  也算）只投一次，回执写明「已在 thread `t_…` 发过同文」；确需重发用新增的 `force:true`（回执标
  `dedupeOverridden`，带 `bid` 时记录标 `dedupeOverriddenAt`）。详见下方 Fixed。

- **BLOCKED 结构化（R1–R4，`11-19-collab-blocked`）**：实测一次跨仓链路里，真正推动进展的是 BLOCKED 正文里的
  **一句**「做一次最小判别实验（改房态看有无帧）」——接收方要读完长正文才提炼得出，转发一跳还要再复述一遍。
  `collab_send` / `collab_handoff` 增加**可选** `blocked: { need?, excluded?, minimalTest? }`，正文仍然自由。
  - **字段与上限（R1）**：`need` ≤10 条、`excluded` ≤20 条（每条 ≤120 字）、`minimalTest` ≤200 字；控制字符
    （含换行）剥成空格、空白折叠——三段都是单行，不能借换行伪造注入块的第二行。超条数 / 超长 / 不是对象 /
    三段全空 → **可读拒绝**（`blocked.need[0] 最长 120 字（本次 121 字）—— 未发送任何内容（不静默截断）`），
    0 投递、0 写入。
  - **存储（R2）**：记录新增 `blocked?: [{ need, excluded, minimalTest, at, by }]`，**保留最近 3 次**。写入条件 =
    有可解析 `bid`（入参或正文里的 `b_…`）**且** `confirm:true` **且**调用方是本单参与方
    （`from` / `claim.by` / `asked` / `origin`，单一实现 `canWriteBlocked`，`collab_send` 与 `collab_handoff`
    的**幂等分支**共用）；没有 bid / 预览 / 记录不存在 / 非参与方 / 同文去重命中 → 只渲染进正文，回执写明「未落库」
    （去重命中的那一条已含在同一段里，不重复占名额）。
  - **渲染（R3，三处）**：① 投递正文**之后**追加 `需要对方：① … ② …` / `已排除：…；…` / `最小判别：…`；
    ② 承接方注入（`takeoverBody`：spawn / 叫醒 / 重发）在「期望」之后、「按顺序完成」之前展示**最新一次**
    （各段 ≤3 条 + `（还有 N 条）` + 历史次数）；③ `collab_status` 多一段
    `BLOCKED（结构化，最新一次 / 历史 N 次；sid @ HH:MM:SS）` + 同样三行。
  - **兼容（R4）**：不传 `blocked` → 正文、协议头、回执**逐字不变**（`git` 外的旧记录也没有该字段，三处渲染为空）；
    纯展示字段——`state` / `claim` / `receipt` 一律不动，也不放宽任何投递许可（受保护目标照旧拒投）。
  - **测试**：S105（23 条，见 Tests）。

- **契约决策记录（`collab_decisions`，`11-19-collab-decisions`，工具 21 → 22）**：一次交付里 3 条**契约级**偏差
  （退出码 2→3、`room:order` 是纯事件型、断言只看末帧）全靠口头纠正，跨 3–4 个 thread，最后还要人工回写提案——
  决定只活在聊天记录里。现在它们写进交接记录本身，只读可拉取。
  - **存储**：记录新增可选 `decisions?: [{ id, decision, rationale?, at, by }]`；**只写这一个字段**——
    `state` / `claim` / `receipt` / `replies` 与 `blocked` 一律不动，**不投递任何消息**。
  - **校验**：`items` 1–10 条；`id` ≤40、`decision` ≤200、`rationale` ≤400 字，控制字符（含换行）剥成空格、
    空白折叠（永远单行）。超条数 / 超长 / 不是数组 / 条目不是对象 / 缺 `id` / 缺 `decision` → **可读拒绝**，0 写入。
  - **权限**：**只有本单发起方（`from.sid`）或承接方（`claim.by`）** 能写（`canWriteDecisions`）——比 `blocked`
    的四类参与方更严（`asked` / `origin` 不行），且**无身份/无参与方时 fail-closed**；其余会话可读拒绝、0 写入。
  - **覆盖与上限**：同一 `id` 再写 = **覆盖**（`at`/`by` 取本次、位置移到末尾），不追加；每单上限 **20** 条，
    写后会超 → 可读拒绝（不静默淘汰旧决策）；满 20 时覆盖已有 `id` 仍然可以。
  - **渲染**：`collab_status` 多一段 `决策 N 条`（>3 时标「最近 3 条」）+ 最近 3 条 `- id: decision`
    （rationale 截断到 80 字）；承接方注入（`takeoverBody`：spawn / 叫醒 / 重发）只加**一行**
    `本单决策 N 条（collab_status { bid:"…" } 查看）`，不展开正文；`collab_list` 行尾 ` decisions=N`（仅 N>0）。
  - **兼容**：`confirm:false` 零写入预览；没有该字段的记录三处输出与 0.7.0 之前**逐字一致**。
  - **测试**：S106（24 条，见 Tests）；`readonly-default.mjs` 工具面顺序同步（22 个 + `collab_report`）。

### Changed

- **冻结优先级单一真源（R1）**：新增 `src/core/freeze-pure.ts`（**零 `node:` 导入**）承载
  `freezeFor` / `freezeMarker` / `liveFreezeMarker` / `liveFreezes`；`src/core/freeze.ts` 改为
  导入并**再导出**同一实现（`snapshot` / `collab_list` / 各工具 / `__internals` 的导入路径不变），
  `src/core/board.ts` 直接导入纯模块，删掉 0.6.0 里那份本地副本（`until` 过期过滤 + session/workspace 优先级）。
  - 为什么必须拆：GUI bundle 把 Node 内建**外置**（`require("node:fs")` 在窗口里不存在），board 一旦
    经 `core/freeze.ts` 引入 `node:fs`，面板加载即失败；实测把 `freeze.ts` 接进 board 后
    `dist/gui-experimental.cjs` 出现 `require("node:fs"|"node:os"|"node:path"|"node:crypto")`，拆分后为 **0**。
  - `buildBoard(snapshot, freezes, now)` 的 `freezes` 语义写进注释：`readFreezes(now)` 的输出（已过滤过期）；
    board 仍用同一个纯 `liveFreezes` 兜底，所以更老的调用方也不会画出过期冻结。

### Fixed

- **「发给对接人也能闭环」原先只是承诺（0.7.0 复核 B，`11-19-collab-origin`）**：`handoffActions` 让 C
  「跨层结论可直接发给对接人 A」，但 `canReplyToProtected` 的目标判据只有 `record.from.sid`（本单是 B），
  发给 A 的消息被投递成 `kind=request`，接收侧按「显式 request 非回执」丢弃——记录停在 `acked`，
  **同一句承诺还写进了 CHANGELOG / `docs/collab.md` §11.16 / README**。修法：`canReplyToProtected` 增加
  `acceptOrigin`（目标 = `from.sid` **或** `origin.sid`，仍要求发送者是 `claim.by`），`collab_send` 只在
  「非受保护放行」那条路径上用它决定 `kind=reply` 改写；`allowProtectedReply` 保持 `Boolean(boundedReply)`
  ——**受保护投递一点没放宽**（`origin` 指向 `[protected*]` 仍拒投）。同时把 S100 的闭环用例从
  「手写 `kind:'reply'` + 不存在的 thread」改成**真实投递回放**，并补第三方目标的反向断言与 protected
  origin 的拒投断言（自证问题见复核 §7）。
- **协议头的回执命令其实闭不了环（0.7.0 复核 P2）**：第一版第二行是
  `collab_reply { threadID, confirm:true }；阻塞用 kind:"note"`——`text` 是 `collab_reply` 的必填参数（照抄直接报
  `text 不能为空`），`kind` 根本不在它的入参里，且显式 `note` 入站被当作「有意非回执」忽略；补上 `text` 只写「已完成」
  也不会闭环（记录停在 `acked`，要等 2h 的 `acked-stale` 兜底）。现在协议头给的是**可执行且能闭环**的两条命令
  （`text` 里带 `[handoff] DONE|BLOCKED <bid>`），peer 面明确写「把这一行写进 `collab_send` 的 `text`」；
  S99 增加「照协议头回执 → `done` / `blocked`」的端到端断言（原来只断言文案前缀）。
- **无 `ctx.location.directory` 时重复计数（复核 P3b）**：同一批会话被 N（全局页）与 M 各算一次
  （实测 `本工作区候选 2 · 其它工作区候选 2`）；现在无 workspace 时 `N=0`，只渲染 M。
- **文档成本口径（复核 P3a）**：文档原写「会话列表页每 10 分钟最多一份」，实际是每窗口 **2 页**
  （本工作区页 + 全局页）；`docs/collab.md` / `skills/collab/SKILL.md` 已改成与实现一致的表述，并补
  「`AWARENESS_LIST_LIMIT=200` 下 M 是下界」。
- **跨 thread 去重（R1–R5，`11-19-collab-dedupe-target`）**：0.6.0 的 60s 同文幂等只按 **thread**
  算，实测一条 BLOCKED 摘要发到同一会话的 3 个 thread（`t_mwmzdzhu_bluz` / `t_mwmzyytb_b8g1` /
  `t_mwn15sjw_pr7a`）全部放行，对方三个 thread 各回一次「等你结论」，**没有一次落在它当时使用的 thread**。
  现在多一层**进程内 target 索引**（`targetSid + '\n' + 归一化正文` → `{at, threadID, bid?}`，
  上限同 `DEDUPE_MEMO_LIMIT`）：命中即**不投递、不追加 thread 消息、不改记录**，回执写明
  「已在 thread `t_…` 发过同文，未重复投递」。
  - **`force?: boolean`**（`collab_send` / `collab_reply` 入参）：两级判定都跳过、照常投递，回执标注
    `dedupeOverridden`；带 `bid` 时在记录写 `dedupeOverriddenAt`（只读标记，`state`/`claim`/`receipt` 一律不动）。
  - **保留的行为**：同 thread 同文仍是 0.6.0 的文案与语义（除非 `force`）；不同 target / 不同正文照常；
    `dedupeWindowMs:0` 两级一起关；预览（`confirm:false`）零写入、也不查不消耗窗口。
  - **顺序**：去重查询在投递之前（命中即不投、不产生队列项），但 `protect` 拒绝仍**优先**——受保护目标
    不会因为「同一句以前发过」把 fail-closed 错误换成一条投递历史提示（S81 的全部拒投断言不变）。
  - 为什么用进程内 Map：投递本身就在服务端进程内完成，60s 窗口跨重启无意义，也不新增磁盘依赖。
- **`collab_threads` + `collab_status` 降级（R1–R4，`11-19-collab-threads`，工具 20 → 21）**：一对会话实测
  并行 **7 个 thread**（6 个是 `collab_send` / `collab_reply` 建立的消息 thread），既看不出「哪些没闭环」，
  `collab_status { threadID }` 又对消息 thread 直接报错（7 个里 6 个）。`ThreadStore` 只能按 id 读、不能枚举，
  所以补一份**轻量索引** `~/.config/opencode/collab-threads.json`
  （`{version:1, entries:{ t_…: {target, kind, from, lastAt, preview, bid?} }}`）：
  - **写点只有一个**：消息**真的投递成功**之后（`dispatch` 成功；`collab_handoff` 在记录写完后把同一 thread 标
    `handoff` + `bid`）。预览 / 护栏拒绝 / 投递失败都不写。`target`/`from` 是这两个参与者、首次写入后固定
    （回复方向相反，两边都要能列出同一 thread），`kind:"handoff"` 不退回，`lastAt`/`preview` 每次投递更新。
  - 上限 **500** 条（按 `lastAt` 淘汰最旧，只在写路径）、读时过滤 **7 天**、坏文件 / 未知 `version` 按空 + 一次日志；
    读-合并-写 + `tmp + rename`。
  - **`collab_threads { target, includeClosed? }`**：索引 join 广播记录（`kind:handoff` / `state` / `bid`）与
    thread store（`open|answered`、真实出入站正文）；每行 `t_… kind 状态 HH:MM out=… in=… bid=?`，
    默认只列未闭环、`includeClosed:true` 再列最近 **3** 条已闭环、渲染上限 **20** 条（超出「还有 N 个」），
    并给唯一一条「← 建议继续」（最新未闭环）+ 可直接复制的下一步。`target` 收 `ses_…` 或别名；不要求会话
    仍可读（thread 比会话行活得久）。
  - **`collab_status` 降级（R2）**：命中广播记录时逐字不变；否则查索引 + `threads.read(threadID)`，
    命中返回 `kind=messages` + target + 状态 + 最近 ≤5 条出入站摘要（各 ≤120 字）+ 关联交接单；
    两者都不认识才保留原文案。
  - **只读**：两个工具都不写索引 / 不改 thread / 不投递（严格宿主 + 索引内容与 `size:mtime`、广播目录前后一致）。

### Tests

- **`boardOrphans` 纯单测（R2）**：进 `__internals`；`test/board-shape.mjs` 新增孤儿锁 / 孤儿交接 /
  「队列项被调用方行认领 → 不算孤儿」+「无 `me` 时同一队列项是孤儿」/ 全部被认领 → 三类空，
  外加一条冻结优先级断言（session 自身或祖先 > workspace）。看板派生 **13 → 20 项**。
- **按键分派按宿主形状（R3）**：`test/tui-render.mjs` 不再直接 `run()`，改为读注册的 layer 工厂、
  先过 `enabled()`（面板名 + 聚焦），再分派；断言非当前面板 / 未聚焦时 0 个命令被执行且棋盘不变，
  切回后一次 `enter` 只 toggle 一次、一次 `j` 只走一行。TUI 渲染 **44 → 49 项**。
- 两组变异验证（原始输出见任务 `research/impl-notes.md`）：删 `boardOrphans` 的分支 → 对应断言失败；
  把冻结优先级改回 workspace 先于 session → 优先级断言失败；去掉 `enabled()` 的聚焦判断 → 门控断言失败。
- **自动感知 / 协议头（S99，`test/handoff-harness.mjs`）**：每个计数用例都**换掉会话页**（子会话 / 已归档
  各一条）以避免「数字恰好 >0 也算过」；断言双计数文案、仅跨工作区、两边都 0、无 workspace 不重复计数、
  未闭环交接、protected、`awareness:"off"`、宿主列表抛错降级、`maxInject` 满时让位、10 分钟内第二次不注入且
  两页各只读一次（假宿主计数，并单独断言「一窗口 2 页」）、本工作区 / peer 两种协议头，外加
  **「照协议头回执 → `done` / `blocked`」的端到端断言**与 `awarenessText` 的纯渲染口径。交接链 **735 → 756 项**。
- 两组变异验证（原始输出见 `research/impl-notes.md`）：把 `n+m>=1` 收窄成 `n>=1` → 仅跨工作区与纯函数两条失败；
  去掉 10 分钟窗口（`shownAt` 去重 + `listedAt` 复用）→ 两条缓存断言失败（`line=true reads=2`）；
  把 `protocolHeader` 改回缺 `text` 的旧文案 → 「照回执后 done」断言失败；无 workspace 分支改回两边都算 →
  重复计数断言失败。
- **对接人 `origin`（S100，`test/handoff-harness.mjs`，32 条）**：真实链路 A→B→C——第一跳不写 `origin`
  （输出与 0.6.0 一致）；B 领取 A 的单后 **B→C 不填 `origin` 也继承 A**（含 A 的目录，`（继承自 b_…）`）；
  `from` 仍是 B；C 的注入块同时出现 `发起方=B` 与 `对接人 A @ <dir>`，回执指引给出 `collab_send {target:"A"}`
  的可复制命令**并写明边界**（仅本单发起方或对接人、第三方不闭环）；C 领取后 `collab_status` 显示 `origin=`、
  `collab_list` 行尾 ` via A`；**闭环用例是真实回放**（复核 §7 修正）：C 真调
  `collab_send {target:"A", text:"[handoff] DONE b_… …"}` → 宿主收到的 prompt 按 `kind=reply` 投递
  → 回灌成 inbound → `state=done`；同一行发给**第三方** → `kind=request`、`state` 保持 `acked`（只放开两个目标）；
  `origin` 指向 `[protected*]` 时该投递仍被拒、0 条 prompt（改写不放宽护栏）；显式 `origin` 覆盖继承
  （并经宿主要到目录）；旧记录 / `origin == from` 的 `collab_status` 输出**逐字相同**、注入无对接人行；
  未知别名三个工具一致可读拒绝且 0 记录 0 投递；`collab_handoff` 正文第 4 行是对接人行（前 3 行协议头不动）、
  `collab_send` 显式 `origin` 写正文首行、无 `origin` 正文不变、自称对接人（`origin == 发送者`）被丢弃。
  交接链 **756 → 788 项**。
- 变异验证（原始输出见 `research/impl-notes.md`）：① 把继承分支短路（`if (false && holder)`）→
  7 条 origin 断言失败（783→776：`B→C inherits A` / 注入 / status / list / receipt 全红）；
  ② 去掉 `originHint` 的 `origin ≠ requester` 判定 → 旧记录（`origin == from`）的「注入无对接人行」失败（783→782）；
  ③ 去掉 `acceptOrigin` 的 origin 分支（`targetSid !== requesterSid` 即拒）→ 「回执按 kind=reply 投递」与
  「C 发给 A 即闭环」两条失败（788→786）；④ 把目标判定放宽成「任意 target」→ 第三方断言失败
  （`state=blocked` 被第三方提前闭环）、C 的正向闭环也失败，且既有 S69/S81 的受保护拒投同时变红（788→781），
  说明「改写」必须与「受保护放行」严格拆开。
- **跨 thread 去重（S101，`test/handoff-harness.mjs`，17 条）**：同一 target 的 3 个 thread 同文（<60s）只投 1 次、
  两条回执都写「已在 thread `t_s101_a` 发过同文」且未生成 thread 记录；`force:true` 三投三中且每条含
  `dedupeOverridden`；命中时 `state/claim/receipt/updatedAt` 与 prompt / thread 全部不变；`force` + `bid` 写入
  `dedupeOverriddenAt` 且三个状态字段不变；窗口边界用 `Date.now` 前跳验证（59s 仍拦、61s 放行，不真等）；
  不同 target 同文都投；预览不查不消耗窗口；同 thread 仍是 0.6.0 文案；`collab_reply` 跨 thread 同文被拦、
  `force` 放行；`dedupeWindowMs:0` 两投；两个工具描述都写明 target 维度与 `force:true`。交接链 **788 → 805 项**。
- 两组变异验证（原始输出见 `research/impl-notes.md`）：① target 索引改用当前 `threadID` 作键 → 跨 thread
  用例 8 条全红（805→797）；② 去掉 `!force` 分支 → force 三条断言失败（805→802）。
- **thread 聚合 + 状态降级（S102，`test/handoff-harness.mjs`，18 条）**：同一对会话的 1 handoff + 2 消息 thread
  被 `collab_threads { target }` 一次列出（kind `handoff`/`messages`、`bid`、出入站摘要、唯一「← 建议继续」）；
  被回执过的消息 thread 默认不列、`includeClosed:true` 才出现（`answered` + `（已闭环）` + `in=` 摘要）；
  `collab_status { threadID: 消息 thread }` → `kind=messages` + target + status + 摘要（**不再报错**），
  未知 thread 保留原错误；预览不写索引（mtime/size 不变）；坏索引按空处理（列表仍可答、降级仍从 thread store
  读）；501 条时按 `lastAt` 淘汰最旧；四个读命令零写调用且索引内容+`size:mtime`、广播目录前后一致。
  交接链 **805 → 823 项**，注册表 **20 → 21**。
- 两组变异验证（原始输出见 `research/impl-notes.md`）：① 索引 key 写成 `bid` → 消息 thread 的列出行消失
  （3 条断言红）；② 降级直接返回原错误 → `kind=messages` 两条断言红。
- **BLOCKED 结构化（S105，`test/handoff-harness.mjs`，23 条）**：`collab_handoff { blocked }` 的投递正文含三段
  且排在正文之后、记录里有一条 `{need, excluded, minimalTest, at, by}`；**不传 `blocked` 时投递正文与信封
  + 正文逐字相等**（`[collab:…][note:t_…] <text>`，零追加行）、handoff 正文后无任何追加、记录里没有该字段；
  五类非法输入（21 条 `excluded` / 121 字条目 / 201 字 `minimalTest` / 三段全空 / 不是对象）都是可读拒绝且
  0 投递 0 写入；无 bid 只上正文（回执「未关联单据 / 未落库」，广播目录不变）；同一记录连续 4 次只保留最近 3 次；
  `state` / `claim` / `receipt` 前后完全一致；非参与方不落库（记录 JSON 一字不动）；`collab_status` 给
  「最新一次 / 历史 3 次」+ 各段 ≤3 条 + `（还有 N 条）`；**真实叫醒链路**（广播 → 候选把结构化 BLOCKED 写进记录的
  `open` 单 → 候选转 busy 45min → 再广播）让下一跳的 `takeoverBody` 注入含三段且排在「按顺序完成」之前，
  且叫醒的 read-merge-write 不丢 `blocked`；`collab_handoff` **幂等分支**的两道门（`confirm:false` 预览不写、
  非参与方不写）、`collab_send` **同文去重命中**不重复追加；两个入参的 schema 都声明了三段与界值，工具面仍 **21**。
  交接链 **823 → 843 → 846 项**（复核修复 +3）。
- 变异验证（原始输出见 `research/impl-notes.md` §7 / §10）：① `blockedLines` 丢 `minimalTest` → 4 条断言红
  （843→839：投递正文 / 无 bid / status / 叫醒注入）；② 去掉 `recordBlocked` 的无 bid 早退 → 「无 bid」断言红
  （843→842）；③ 去掉 `collab_send` 的参与方判定 → 「非参与方不落库」断言红（843→842）；
  ④ 去掉 `collab_handoff` 幂等分支的 `confirm` 门 → 「预览不落库」断言红（846→845）；
  ⑤ 去掉 `collab_handoff` 的 `canWriteBlocked` 判定 → 「非参与方不写」断言红（846→845）；
  ⑥ 去掉去重命中的跳过 → 「去重命中不重复追加」断言红（846→845）。

### Docs

- `README.md` 测试计数同步（20 项看板 / 49 项 TUI）；`docs/collab.md` §11.11.6 写明看板复用
  `freeze-pure` 的判定，不再复制优先级。版本三处（`package.json` / `PLUGIN_VERSION` / GUI 常量）→ `0.6.1`。
- **thread 聚合**：`docs/collab.md` §11.2 新增 `collab_threads` 行并更新 `collab_status` 行 + §11.14 补「消息
  thread 的降级」+ 新增 §11.17（痛点 / 索引样例与写点 / 上限与容错 / 输出样例 / 只读证明 / 测试与变异 / 回滚）；
  `README.md` 工具表与结构行；`skills/collab/SKILL.md` 工具表 + 「一点八·补：消息 thread 与聚合」。版本号不变。
- **自动感知**：`docs/collab.md` §11.3 + 新增 §11.15（双计数口径 / 抑制条件 / 成本上界（每窗口 2 页）/ 协议头
  与可执行回执命令 / 验收与回滚）与 §11.4 配置说明；`README.md` 配置样例 + 配置表新增 `awareness` 行 +
  `context` hook 段落；`skills/collab/SKILL.md` 新增「一点十一、自动感知」。版本号不变（0.7.0 由父任务统一）。
- **对接人 `origin`**：`docs/collab.md` 新增 §11.16（字段与入参 / 一层继承 / 三处渲染 / **三行人工模板**
  「提案 / bid / 对接人 sid+location」/ 验收与回滚）+ §11.2 五个工具行的 `origin?`；`README.md` 工具表 +
  `context` hook 段落；`skills/collab/SKILL.md` 新增「一点十二、对接人 `origin`」。版本号不变。
- **跨 thread 去重**：`docs/collab.md` §11.9.4 重写（target 维度 / 四个判据来源 / `force:true` /
  与 `protect` 的先后 / 回滚开关）+ §11.2 `collab_send` / `collab_reply` 的 `force?` + §11.4 配置说明；
  `README.md` 正文与配置表；`skills/collab/SKILL.md` 工具表 + 去重小节。版本号不变（仍 0.6.0，0.7.0 统一发）。

## [0.6.0] - 2026-11-19

> 五件事：**排队有了生命周期**（waiter 心跳 10min + 回收，解掉「资源 free 却锁不上」的死锁）；
> **三个面的数字统一成四个**（持有 / 排队 / 待受保护 / 宿主排队）；**同文 60s 只投一次**；
> **只读状态查询**（`collab_status`）；**复用 `delivery:steer` 的加急入口**（`collab_escalate`，= 桌面「引导」）；
> 以及**协作层冻结**（`collab_freeze`，可逆可过期）。工具 **17 → 20**。
> 展示层：桌面/TUI 共用一份派生 `board.ts`，三层展开（会话 → 它的锁/交接/队列 → `↳` 拉起的会话），
> 已归档默认折叠，孤儿行不再静默丢弃。不新增依赖、快照只追加可选字段、读命令保持零写入。

### Added

- **`collab_status`（新文件 `src/tools/status.ts`，注册在 `src/tools/index.ts`）**：一单现在到哪一步。
  输入 `{ bid?, threadID?, session? }` **三选一**（`session` 也接受别名；`bid`/`threadID` 先校验格式，
  未知目标给可读错误）；都不传 = 本会话（`context.sessionID`）作为 `from.sid` **或** `claim.by` 的未闭环交接，
  最多 5 条、按 `updatedAt` 倒序，空时一句「当前没有未闭环交接」。
  - 输出每条：`state` / `priority`（读 0.6.0 可选字段，缺失即 `normal`）/ 承接（`claim.by` + `kind` + 剩余租约，
    用 `fmtTtl`）/ 投递（`admitted=` `seen=` 绝对时间、`ack=n/a（发起方受保护）`、`unacked=`）/
    该目标的 owner-queue 队列项（`{id, at, seenAt}` + `第 K/N 位`）/ 最近一次 reply 摘要（≤60 字，**不存正文**）/
    已闭环时的 `receipt` 摘要 / **下一步**一行。
  - `session` 模式：全部未闭环 + **最近一条**已闭环（不是全部历史）。`threadID` 模式：该 thread 的全部交接单。
  - **`canPush`**：对承接方（或 `asked.sid` / `delivery.to` / 该单队列项的目标）跑
    `createLineage(ctx).protectedAncestor`；受保护 → `canPush=false`，下一步改写「只能队列（该目标受保护）：
    `collab_request_owner` 或等其下一轮」，并给出队列位置。已闭环 → `下一步: 无需动作`。
  - **只读（R3）**：只用 `readBroadcast` / `allBroadcasts` / `mineFor` / `listFor` / `session.get|list`；
    不调 `writeBroadcast` / `persistRefresh` / `session.prompt|update|remove` / `releaseLock`。
    `claimed` 且租约已过 → 只显示「租约已过期 —— 下一次 refresh 才会释放并顺延」，**不改写**（顺延仍属写路径）。
    控制台注入/等待/投递一概不触发（非阻塞）。
  - 文档：`docs/collab.md` §11.2 工具表 + 新增 §11.14；`README.md` 工具表；`skills/collab`（速查表 + 一点八 + 排障）。
- **`collab_escalate`（新文件 `src/tools/escalate.ts`）**：加急一单，让它**现在就进对方当前轮**。
  输入 `{ bid?, threadID?, session?, reason, mode?, confirm }`：目标三选一（`bid` 先校验格式，`threadID`
  取该 thread 最新的未闭环单，`session` 直指会话并标记「最新一条由它承接 / 被问询」的单）；`reason` 必填
  （≤200 字，控制字符剥成空格）；`confirm:false` 是零写入预览。
  - **复用宿主的 `delivery:steer`**（桌面端「引导」按钮同一机制），`mode` 默认 `steer`；显式 `"queue"`
    才排队。只读 agent（`explore` / `plan`）目标由 `resolveMode` **强制 `queue`**，回执写 `queue(forced)`。
    回执里的 `delivery=` 取宿主返回的 `result.delivery ?? mode` —— 目标空闲时 `steer` 会降级，回执如实写
    `delivery=queue` + 一行「宿主实际采用 queue」。
  - **记录只追加四个字段** `priority:"urgent"` / `urgentAt` / `urgentReason` / `urgentBy`
    （prompt 之后 read-merge-write）；`state` / `claim` / `receipt` 原样保留。
  - **受保护目标（含血缘）**：`protectedAncestor` 命中 → **0 条 `session.prompt`**，改写一条
    `priority:"urgent"` 的 owner-queue 项（同一队列 / 上限 / 回收），回执 `canPush:false` + `第 K/N 位（未读）`；
    队列注入行标 `- [owner-queue] [urgent] …`。
  - **幂等（R5）**：同 `bid` + 同 `reason` 在 5 分钟内只刷新 `urgentAt`，不重复投递（受保护目标也不重复写
    队列项）；换措辞 = 新加急。
  - 展示：`collab_list` 未闭环行尾 `[urgent]`、我提交的队列项标 `· [urgent]`；`collab_status` 读
    `priority=urgent`；`collab.state.snapshot` 的 `handoffs[]` / `queue[]` 增可选 `priority`（TUI / GUI 只在
    已有行尾加标记，不改布局）。文档：`docs/collab.md` §11.2 + §11.14.1；`README.md`；`skills/collab`（一点九）。
- **`collab_freeze`（新文件 `src/core/freeze.ts` + `src/tools/freeze.ts`）**：**临时冻结**一个
  `session`（含其子会话，血缘）/ `workspace` / `bid`，19 → 20 个工具。协作层自己遵守，不靠人记。
  - 输入 `{ scope, target?, reason, until?, freeze?, confirm }`：`target` 除 `workspace` 外必填（`session`
    收别名；`workspace` 缺省 = 当前工作区且必须绝对路径；`bid` 必须是真实记录）；`reason` 冻结时必填
    （≤200，剥控制字符）；`until` 相对（`"30m"`/`"2h"`/`"45s"`/`"1d"`）或绝对 ISO，默认 **30 分钟**、上限
    30 天，解析不出直接报错；`confirm:false` 零写入预览；`freeze:false` 解冻（幂等 no-op）。
  - **存储** `~/.config/opencode/collab-freeze.json`（`{version:1,entries:[{scope,target,reason,by,at,until,
    notifiedAt?,notifiedFor?,delivery?}]}`）：`mergeFreezes(mutate)` 读-合并-写 + `tmp+rename` + `<file>.lock` 短锁
    （2s 陈旧可回收），两个进程并发写不丢条目；**到期在读取时失效**（`until > now`），写入时顺带清理；
    坏文件按空处理并记一次日志。
  - **判定** `frozenBy({session,bid,workspace})`：`session`（自身或 `parentID` 链上的祖先，复用
    `createLineage(...).protectedAncestor` 的有界走查）> `bid` > `workspace`。
  - **强制点**（0 写入，错误文案统一 `拒绝：…被冻结（scope=…, 到 HH:MM，原因：…）；用 collab_freeze
    {scope,target,freeze:false,confirm:true} 解冻`）：`collab_handoff`（目标 / 祖先 / 目标工作区）、
    `collab_broadcast`（工作区，读提案前 + spawn 前各一次）、`collab_accept`（该 bid / 领取方会话 / 该单
    工作区，在 `persistRefresh` 之前）、`collab_escalate`（冻结优先）。`collab_list` / `collab_status` 不受限。
  - **展示**：`collab_list` 会话行尾 `[frozen] 冻结至 HH:MM`（继承时 `（继承 ses_…）`）、未闭环交接行尾
    `[frozen]`、单独一段「冻结（临时，到期自动失效；N 条）」+ 解冻命令；`collab.state.snapshot` 的
    `sessions[]` 增可选 `frozen`、`handoffs[]` 增可选 `freeze`（TUI / GUI 只在已有行尾加 `frozen`，不改布局）。
    读命令不写文件、不写 `notifiedAt`。
  - **送达一次**：非受保护目标 → 1 条 `session.prompt {delivery:"queue"}`（不用 `steer`；`cid`/`messageId`
    存进条目 `delivery[]`）；受保护（含血缘）→ **0 条 prompt** + 一条 `priority:"urgent"` owner-queue 项
    （记 `queueId`）；投递失败只记录，不影响冻结生效。`workspace` 只通知该目录的根会话（排除自己 / 子会话 /
    已归档，≤5 个）。被冻会话在自己的 `context` 里**只提示一次**（push 成功后才写 `notifiedAt`）。
  - **语义**：冻结 ≠ 归档 ≠ 删除——不隐藏会话、不删文件、不写 permissions、不切 agent，也不放宽任何既有
    硬边界（受保护线仍 0 投递、只读 agent 仍被强制 `queue`）。
  - 文档：`docs/collab.md` §11.2 + 新增 §11.14.2；`README.md` 工具表；`skills/collab`（一点十）。

### Fixed

- **R1 僵尸 waiter 死锁（`src/core/locks.ts`）**：`LockWaiter` 原来没有 TTL、也永不被唤醒，只有**本人**
  再次 acquire/release 才出队。于是「排过一次队再没回来」的会话让一个 **free** 资源对所有人不可用
  （`未获得资源租约: …（资源空闲，但有人在排队）`，实测一晚误判 ≥3 次）。现在：
  `LockWaiter.at` 语义升级为**心跳**；新增 `reapWaiters(record, now, ttl)`，在 `acquire()` 做公平性判定
  **之前**回收心跳过期者（写 `history: { event:"leave", reason:"stale" }`），恢复后没有排队者就直接授予。
  `waiterTtlMs` 默认 **600000（10min）**，夹在 `[60000, 3600000]`（`src/constants.ts` + `src/config.ts`）。
- **R2 心跳来源（三条 + 节流）**：`touchWaiters(sid, now)` 带 **30s** 写入节流（内存 + 持久 `at` 双判据，
  重载后不会刷盘）；调用点是 ① 同 sid 再次 `collab_lock`；② 该会话的 `context` 钩子（每轮一次，
  `waiterHeartbeat:false` 可关，`src/index.ts`）；③ 写类 `collab_*` 调用（`dispatch` / `deliverAsk`，
  `src/tools/shared.ts`）。读命令（`collab_locks` / `collab_list` / 快照）**不 touch**。
- **R3 只读可见性**：`stateOf()` 追加派生字段 `waiterAgeMs[]` / `staleWaiters[]` / `stale`；
  `collab_locks` 打印 `sid#pos:mode(age)`，超 TTL 标 `[stale]`，`free` 时有过期排队者还会在头部写明
  「排队心跳过期 N 人」。读命令**不回收、不写文件**（测试断言调用前后 mtime 不变）。
- **R4 四数口径（新 `src/core/counts.ts`）**：`持有 · 排队 · 待受保护 · 宿主排队`
  （`countsOf()` + `pendingCountOf()`）。`持有` = `holders.length > 0` 的资源数——旧的 `锁 N` 是
  `locks.length`（值得显示的行数），`free` 但有一个僵尸排队者的资源会被算进去，读起来像「N 个持有者」。
  - GUI 会话头：`持有 {{held}} · 排队 {{waiting}} · 待受保护 {{protected}} · 宿主排队 {{host}}`；
    宿主排队读 `ctx.sessions.current()?.server?.data.session.pending`（首次 `sync` 一次，失败静默 0，
    不新增 RPC / 轮询）。
  - TUI 侧栏：`锁 N · 排 M · 待 K · 宿 J`；TUI 面板首行加四个数 + 一行图例。
- **R5 正文去重（`src/tools/shared.ts`）**：记录层一直只对 `cid`/ack 幂等，同一 thread 15s 内同文两次
  都会真投递。现在 `collab_send` / `collab_reply` 按 `threadID + 归一化正文`（`\s+`→空格、trim）检查：
  ① 记录最近 3 条 `replies`；② thread 自身消息（持久，尾部 20 条）；③ 进程内 memo。命中则**不投递、
  不追加 thread 消息**，回执写明「未重复投递 … 60s 内已有同文（去重窗口）」。`dedupeWindowMs` 默认
  **60000**，**`0` 关闭**（回滚开关）。
- **快照（`src/core/snapshot.ts` / `src/rpc.ts`）**：`SnapshotLock` 追加**可选** `waiterAgeMs` /
  `staleWaiters` / `stale`（schema 里均不在 `required`），老 server 的回包仍然有效。
- **三层看板（新 `src/core/board.ts`，0.6.0）**：GUI 侧栏与 TUI `collab.status` 改为渲染**同一份纯派生**
  `buildBoard(snapshot, freezes, now, me?)`：工作区 → 会话 → 明细。
  - 工作区头 `N 会话 · M 锁 · K 交接 · A 已归档`；会话行带 `badges{held,waiting,handoffs,queue}` 与
    `🔒n` / `‹m›` / `[archived]` / `[frozen]` / `[urgent]`；展开显示该会话的锁 / 交接 / owner 队列 +
    `↳` 它拉起的会话（`handoff.kind === "spawn"`，子 id = `spawned ?? claimBy`，**只一层**）。
  - 已归档会话从活跃列表分流到 `archived[]`，面板默认只显示 `已归档 N` 折叠段（交接行的 `[archived]` 仍显示）；
    `urgent` 来自交接/队列项的 `priority`，`frozen` 来自快照标记或 freeze 列表（过期不显示）；归档行不再带 `busy`。
  - 快照只追加**可选**字段：`SnapshotSession.archived?`、`SnapshotHandoff.kind?` / `spawned?`
    （schema 均不在 `required`），方法签名不变；老快照缺字段即 `false` / 空，不崩、不显示空徽标。
  - 无法归属到任何会话行的锁 / 交接 / 队列由 `boardOrphans` 兜底，GUI 与 TUI 都以 `· 未归属` 成段显示
    （头部计数过的行不会在正文消失）。
  - GUI 展开状态是 `createSignal<Set<string>>`（2 s 轮询不折叠）；TUI 同一棵树（缩进 2 空格、默认折叠、
    `j`/`k` 移动、`enter`/`space` 切换、`onMouseDown` 点击行）；键盘层在组件顶层**只注册一次**，
    面板切走再切回不会叠加。侧栏仍是四数一行。看板**零写操作**。
- **启动日志**：`waiterTtlMs / waiterHeartbeat / dedupeWindowMs` 与既有 `archiveSpawned` 一并打印。

### Changed

- `collab_lock` 工具描述补充「排队心跳 / 回收」；`collab_locks` 描述补充「年龄 / `[stale]` / 只读」；
  `collab_send` / `collab_reply` 描述补充去重窗口与 `0` 开关。
- 文档：`docs/collab.md` §11.4（三个新配置）、§11.9.4（正文去重）、§11.10.3 + 新增 §11.10.6（心跳/回收/
  `[stale]`）、§11.11（四个数与契约的可选字段）、§11.11.3；`README.md` 配置表 + 视图章节；
  `skills/collab`（计数口径 + 去重）、`skills/collab-coordination`（心跳 / `[stale]` / 死锁表）。

### Tests

- `test/handoff-harness.mjs`：新增 **S96**（17 条，`collab_status`）——claimed 的字段齐全 + 下一步；
  done / blocked / expired 显示 `receipt` + 无需动作；受保护目标 `canPush:false` + 队列项 + `第 1/1 位`；
  `threadID` / `session` 解析（session = 未闭环 + 最近一条已闭环）；无参 ≤5 条按 `updatedAt` 倒序、空时
  「当前没有未闭环交接」；过期租约只描述（mtime 不变、`state` 仍是 `claimed`）；三条可读错误；
  **只读证明**（写方法一旦调用即抛的严格宿主 + 广播 / owner-queue 目录（名/大小/mtime）与 `ctx.storage`
  前后一致，7 次查询 0 次写）；注册一次 + 描述含 read-only / non-blocking / canPush / at most 5。
  变异（已还原）：`readBroadcast` 之后加 `persistRefresh(record, refreshBroadcast(record))` →
  「过期租约只描述」与「零写」两条断言同时失败。
- `test/readonly-default.mjs`：注册表 17 → 18（`collab_status` 在 `collab_wait` 之后）。
- `test/handoff-harness.mjs`：新增 **S97**（20 条，`collab_escalate`）——默认 `steer`（断言传给
  `session.prompt` 的 `delivery`）、记录四个 urgent 字段且 `state`/`claim`/`receipt` 不变、宿主返回 `queue`
  时回执如实 `queue`、只读 agent `queue(forced)`、受保护目标 0 次 prompt + urgent 队列项 + `canPush:false` +
  队列位置、幂等（同 bid+reason 第二次 0 次 prompt）/ 换措辞再投、`session` 目标（有 / 无交接单）、
  `confirm:false` 零写入预览（mtime 不变）、`collab_list` `[urgent]` + `collab_status` `priority=urgent`、
  五条可读错误、注册一次 + 描述。`test/readonly-default.mjs`：注册表 18 → 19。
  变异（各还原）：去掉 `resolveMode` 的只读降级 → 只读断言失败；把 protected 分支改成直接 prompt →
  「0 次 prompt / 队列项」断言失败。
- `test/handoff-harness.mjs`：新增 **S95**（19 条）——free + 3 过期 waiter → 直接授予并清空；
  free + 1 活 waiter → 不插队；`collab_locks` 的 age / `[stale]` / mtime 不变；三条心跳来源（各自独立 sid）
  + 30s 节流；读命令不是心跳；同文 1 次 / 异文 2 次 / `dedupeWindowMs:0` 2 次（含 `collab_reply`）。
  既有 S87 的排队显示断言改为带年龄（契约变更，非回归）。
- `test/snapshot-shape.mjs`：`waiterAgeMs` / `staleWaiters` / `stale` 的可选字段 + `countsOf` /
  `pendingCountOf` 单测（含空快照、无 API、抛错宿主）。
- `test/tui-render.mjs`（29 → 32 条）：四数侧栏与面板（构造 1 持有 + 3 排队 + 2 待受保护 + 1 宿主排队）
  + 图例；`test/gui-panel.mjs`（5 → 7 条）：会话头四数 + `pending.sync` 只调一次；
  `test/gui-entry.mjs`：`header.counts` 改为四个占位符。
- 变异验证（各还原）：删 `reapWaiters` → 4 条失败；删去重 → 4 条失败；`held = locks.length` →
  GUI / TUI / `countsOf` 三处失败。
- `test/handoff-harness.mjs`：新增 **S98**（38 条，`collab_freeze`）——冻结会话写一条 entry（默认 30m）+
  一条 `queue` 通知（`cid`/`messageId` 入 `delivery[]`）、`collab_handoff` 可读拒绝且 0 写入（无广播文件 /
  0 prompt）、**祖先冻结 → 子会话也被拒**（`继承自祖先`）、`collab_list` 标 `[frozen] 冻结至` 且 mtime 不变、
  到期（假时钟：`until-1` 有 / `until+1` 无）+ 纯 lineage 查询（无祖先=不命中，有祖先=命中）、
  `freeze:false` 解冻后可立即交接 / 重复解冻 no-op、工作区冻结（只通知根会话 + 别的目录不显示）+
  `collab_broadcast` 与 `collab_escalate`（该目录内的会话）均拒绝且 0 写入 / 0 prompt、bid 冻结 →
  `collab_accept` / `collab_escalate` 拒绝（记录与 prompt 均未动）、
  受保护目标 0 prompt + `priority:"urgent"` 队列项、被冻会话 context **只提示一次**（第二次无、`notifiedAt`
  已写；父线冻结时父/子各一次，`notifiedFor[]` 记录）、**两个子进程并发 merge 两条都在**、`confirm:false` 零写入预览、相对 `until:"5m"`、六条可读错误、
  注册一次 + `tools.length === 20` + 描述。`test/readonly-default.mjs`：注册表 19 → 20。
  `test/snapshot-shape.mjs`（42 → 48 条）：`frozen` / `freeze` 可选字段 + 可选 schema、过期条目不显示、
  祖先继承、工作区冻结同时标会话与交接、无 `freezes` reader 的旧源不崩。
  变异（各还原，dist 打补丁后跑 S98）：① 去掉 `frozenBy` 的 lineage 走查 → 「祖先冻结」断言失败
  （子会话交接成功）；② 去掉 `readFreezes` 的 `until > now` 过滤 → 「到期」断言失败（1 live / 1 expired）。
- 三层看板：新增 `test/board-shape.mjs`（13 条，纯派生）——2 workspace / 1 归档 / 1 spawn / 1 urgent /
  1 frozen 的 `buildBoard` 结构、徽标、`↳` 关系、归档分流、证据优先级、老快照兼容；
  `test/gui-panel.mjs` 17 条（默认折叠 / 点击展开 / `已归档` / `↳` / 未归属兜底 / 2 s 轮询确实替换且不折叠）、
  `test/tui-render.mjs` 44 条（树头计数、徽标、默认无 `↳`、`enter` 展开、`j` 到已归档、鼠标点击展开、
  面板切走再切回只有 1 个键盘层）、
  `test/snapshot-shape.mjs` 50 条（`archived` / `kind` / `spawned` 可选字段与 schema）。
  变异（各还原）：① spawned 用 `claimBy` 当父 → board「↳ 关系」失败；② 已归档默认展开 →
  TUI「归档默认隐藏」与 GUI「默认折叠」两条同时失败；③ 删掉 GUI 未归属兜底 → PN7 失败；
  ④ keymap 注册放回 effect → 层数 / 单次 toggle / 单步移动三条同时失败。

## [0.5.3] - 2026-11-19

> 一件事：**GUI 的数据源从「本机 sidecar」改成「当前会话所属服务器」**。桌面端 2.3.x 的 GUI 宿主只跟踪
> 本机 sidecar（`out/main/host-*.js`：本机 URL 由 `D = () => pe()` 给出，`subscribe-credentials` 用它；
> `ie(serverId)` 只有 `id === 'sidecar'` 分支返回凭据；`plugin.list()` → `plugin.gui({id})` 取 bundle），
> 所以装在远端的插件其 GUI **永远不会被窗口加载**——可行路径是装在本机，GUI 再按会话所属服务器读远端数据。
> 仍然只读，不改桌面端、不伪造左侧栏、不请求新权限、不新增依赖。

### Fixed

- **R1 数据源跟随会话服务器（`src/gui.tsx`）**：`createSnapshotStore.load` 不再固定用 `ctx.client`，
  每次请求前解析 `ctx.sessions.current()?.server?.client ?? ctx.client`。远端会话 → 远端服务器的
  `collab.state.snapshot`（`session` 参数仍是该远端会话 id）；无 `server`（老宿主 / 测试宿主）→ 回退
  `ctx.client`。`ServerRef.client` 已由 app 鉴权，不自建 token、不新增 RPC 方法。
- **R2 轮询按「服务器+会话」重建**：`createKeyed` 的 key 从 `session.id` 改为
  `${server.id}\n${session.id}`（无 server 时 `local\n<sid>`，无会话 `local\n`）。key 变化时先清空
  `data`（`adopt()`，在 single-flight 守卫**之前**执行）再发新请求——避免用上一台服务器的数字渲染新会话；
  请求前后比对 `source.key`，**不一致的回包直接丢弃**（不落库、不写 error），`finally` 里补排一次。
  0.5.2 的 `inFlight` / 可见性显式 start/stop 不变。
- **R3 探针标明身份**：`probe.description` 追加 `server=<server.id|this computer>`
  （`server.local === true` 或无 server 视为本机）；面板顶部在远端时显示 `@<server.id>`（本机不显示）。
  标题栏 pill 的 label 仍是 `collab` / `collab N`（不把服务器名塞进窄 pill）。

### Changed

- `state.source = { server?, session? }`：记录「屏上这份数据属于哪台服务器/哪个会话」，供面板标源。
- 版本 `0.5.3`：`package.json` 与 `src/constants.ts` 的 `PLUGIN_VERSION` 同步；`dist/*` 随构建更新。
- 文档：README 新增「Desktop 如何让它出现（必须装在本机）」并重写排查结论；`docs/collab.md`
  §11.11.4（宿主只加载本机 sidecar，附源码位置描述）+ 新增 §11.11.5（数据源与迟到回包规则）；
  `skills/collab/SKILL.md` 一句。

### Tests

- `test/gui-entry.mjs`（39 → 47 条）：harness 把 `ctx.client` 与每个 `session.server.client` 做成
  **各自记录 rpc 调用**的假 client，会话可带 `ServerRef` 形状的 `server` 并可在用例中切换。新增 8 条
  断言：远端会话打到 `server.client` 且 `session` 为远端 id（`ctx.client` 零调用）、无 `server` 回退
  `ctx.client`、A→B 跨服务器切换立即用 B 的 client、旧服务器的数字在 B 的请求在飞时就已消失、
  A 的慢回包在切到 B 之后被丢弃（中途读到「无数据」而不是 A 的数字，最终是 B 的数字，两个 client 各一次）、
  toast 含 `server=this computer` 与版本。
- `test/gui-panel.mjs`（新，5 条）：**真渲染** `Panel.render` 的最小 DOM 探针（复核方提供，已收进仓库）。
  覆盖 `gui-entry.mjs` 无法断言的渲染面：远端会话面板显示 `@<server.id>`（含 title）、本机 `@sidecar` 不显示、
  无 `server` 不显示；以及 **A 服务器的迟到失败回包不会把「server 不可达」横幅画到 B 上**。
- 变异验证（原始输出见任务 `research/impl-notes.md`）：把 `server?.client` 改回 `ctx.client` → 7 条失败；
  去掉回包前的 `source.key` 比对 → 迟到回包那条失败（中途读到 `collab 9`）；去掉 `adopt()` 的清屏 →
  「切走即清」那条失败（`collab 2 → collab 2`）；**去掉 catch 分支的 key 比对 → `gui-panel` 的 PN4 失败**
  （渲染出 `@srv-a-bad` + `server unreachable` + `srv-a-bad exploded`，证明该断言真的覆盖 catch 路径）。
- 既有 `638 + 12 + 35 + 29` 全绿（现为 **638 + 12 + 35 + 29 + 47 + 5**）。

## [0.5.2] - 2026-11-18

> 两件事，都在 `src/gui.tsx`，都**只读**：① 修 R-7——切换会话的瞬间若恰有一次快照请求在飞，那次「立即
> 重载」被 `inFlight` 守卫丢掉，`queue`（按 requester 计算）会停在**旧会话**的数字直到下一个 tick（最长
> 2 s）；② 给 Desktop 一个「我加载了」的常驻证据——用户的 Desktop 连远端服务器 `vhost-remote` 时，
> Settings → 扩展 → 插件里 `collab` 一行**没有 GUI 开关**、界面里也没有 collab，而**远端服务器是否加载
> GUI 尚未确认**（包内有 `dist/gui-experimental.cjs`、server `features.gui=true`、裸调
> `/api/plugin/gui` 只是 401——401 是鉴权，不是「没加载」）。本版不做远端兼容层，也不改桌面客户端。

### Fixed

- **R-7 会话切换时的迟到快照（`src/gui.tsx` `createSnapshotStore.load`）**：请求开始时记下
  `wanted = ctx.sessions.current()?.id ?? ''`，`finally` 里在 `inFlight = false` 之后判断
  `!disposed && !pageHidden() && currentSessionID() !== wanted` → `void load()` 补排一次。
  `inFlight` **保留**（仍是一 tick 一请求，不会打爆 server）；补排只有一层（新请求重新记 `wanted`，
  再变才再补），未切换时**零**额外请求，隐藏窗口与 dispose 之后都不补排。提案
  `docs/issues/bugs-gui-poll-inflight-stale-session.md`。
- 行为差异：以前「慢 RPC（250 ms）+ 请求在飞时切会话」要等到下一个 tick（约 2 s）才拿到新会话的
  `queue`；现在旧包落库后**立即**再发一次，且 `session` 就是新会话。
- **可见性改成事件驱动（复核发现，0.5.1 既有行为与文档不符）**：原来 `pageHidden()` 在轮询 key 里读
  `document.hidden`，但它**不是响应式的**——窗口隐藏后定时器照跑（文档写「隐藏暂停」），而**隐藏状态下挂载的
  窗口永远不会开始轮询**。现在 `startPolling` / `stopPolling` 显式成对，监听 `visibilitychange`：
  隐藏即停、可见即以当前会话恢复；`createKeyed` 只管会话切换。三条断言做过变异验证（去掉监听 → 3 条失败）。

### Added

- **R2 标题栏 pill 探针（`ctx.add(TitlebarItem)`，`id:"status"`）**：常驻、零配置（不需要改
  `opencode.json`）。无快照时 label 就是 `collab`（**不显示 `0`**），有快照时 `collab N`
  （N = 租约 + 未闭环交接 + 本会话队列，与面板／计数条读**同一个** `sharedStore`，不新增 RPC 流、
  不新增轮询）。**有路由会话** → `ctx.layout.open("collab:main", session)`；**没有会话** →
  `ctx.toast.show({ variant:"success" })`，标题「Collab GUI 已加载」，描述含插件版本、`id`、
  面板 key、`ctx.app.version` 与 `ctx.app.platform`。看到 toast = 这个窗口确实加载了 GUI；
  看不到 = 没加载——这是给远端部署用的一手证据。
- **R3 命令兜底**：`collab.open` 的 `enabled` 语义不变（无会话仍不可用），`run` 在拿不到会话时调用
  **同一个** `probeToast()`（与 pill 共用一处实现，避免两条文案漂移）。
- i18n（en + zh）新增 `titlebar.title` / `probe.title` / `probe.description`。

### 只读（R4）

新增代码只调用 `ctx.layout.open` / `ctx.toast.show`；没有 rpc 写方法、没有归档、没有锁操作，
`src/rpc.ts` 契约不变。GUI bundle 不 import `src/constants.ts`（它读 `node:os`/`node:path`），
版本在 `src/gui.tsx` 里以 `PLUGIN_VERSION` 常量重述一次，由 `test/gui-entry.mjs` 断言
`package.json` / `src/constants.ts` / toast 三处一致。

### 测试

- `test/gui-entry.mjs` **21 → 39 项**：harness 补 `toast.show`（只记录）、`app`（`2.5.0` / `desktop`）、
  可选 `delayMs`（可控慢回包）与「重新执行工厂」的能力（宿主的 pill 是响应式的）。新增：pill 的
  `id`/`icon`/`title`；无快照 `collab`（不含 `0`）；有快照 `collab 6`（2 锁 + 1 交接 + 3 队列）；
  有会话点击 → `layout.open("collab:main", ses_probe)` 且 0 次 toast；无会话点击 → 1 条 toast、
  0 次 open、标题含「已加载」、描述含版本 / id / panel / app(platform)；命令与 pill 的 toast
  **逐字段相同**；三处版本号一致。
- R-7 三例：250 ms 慢 RPC + 80 ms 处切会话 → `1 → 2` 次请求且第二次 `session==="ses_other"`；
  未切换（等 600 ms，跨过一整次慢回包）→ 仍 1 次；隐藏期间切会话 → 不补排。
- 可见性四例：隐藏后跨 >1 tick **零请求**；隐藏期间切会话零请求；可见后**立即**以当前会话恢复；
  **隐藏时挂载**的窗口 0 请求、可见后启动。dispose 两例：停表（不再有请求、不被可见性事件唤醒）+
  `visibilitychange` 监听摘除（`createRoot` + `dispose` 模拟宿主停用插件；没有 `realpathSync` 的单实例
  映射时这两条根本跑不到 `onCleanup`）。
- **变异验证**（两次，均先改 `src/gui.tsx` 再只重建 GUI 产物）：把补排改成永不执行 →
  `R7 switching while a request is in flight…` 唯一失败（`1 → 1`）；把 `probeToast()` 改成直接
  `return` → 5 条 probe 断言失败（命令兜底、pill toast、toast 内容、版本一致、两处共用文案），
  其余全绿。
- 既有 `638 + 12 + 35 + 29` 全绿（现为 **638 + 12 + 35 + 29 + 39**）；`node scripts/check-skill.mjs` 通过。

### 文档

- README「状态视图」：入口表补标题栏 pill，位置表新增 pill 一行；「三步排查」改为
  **「Desktop 看不到 collab？四步排查」**（① 插件行有无 GUI 开关 ② 命令面板搜 collab ③ 标题栏 pill
  是否出现 ④ 无会话点 pill/命令是否弹「已加载」toast），并写明**远端服务器是否加载 GUI 尚未确认**，
  不断言平台缺陷。版本兼容表与 `pnpm test` 计数同步。
- `docs/collab.md` §11.11：GUI UI 表补 pill、刷新行补 R-7 语义；§11.11.2 改为四步并说明 401 不代表
  没加载；新增 **§11.11.4「Desktop 排查（0.5.2）」**——已确认 / 尚未确认分开写，附判定表。
- `skills/collab/SKILL.md`：一句「pill 是什么、看到/看不到分别说明什么」。

## [0.5.1] - 2026-11-18

> 现象（0.5.0）：侧栏方案仍有两次「存在但看不见」。**Desktop** 只注册了 `Panel` + `MenuItem` +
> 条件出现的 `ComposerPill`，**没有 `Command`** —— 命令面板搜不到、没有快捷键，右侧面板区没打开时
> 用户完全看不到任何 collab 痕迹；GUI SDK 也没有「左侧应用侧栏」槽位，不能伪造。**TUI** 的
> `sidebar.content` 只是一行静态 `<text>`，没有点击/展开（宿主 MCP 那种折叠是宿主自己画的）。
> owner 决策：Desktop 走「命令 + 会话头计数条」，TUI 走「点击展开 + 点行跳面板」；**全部只读**。

### Added

- **R1 Desktop 命令 `collab.open`（`src/gui.tsx`）**：`id:"open"`、`bind:"mod+shift+l"`（与 TUI 的
  `ctrl+shift+l` 同义）、`slash:{name:"collab"}`、`section:"navigation"`、`keywords` 含中英文
  （`collab lease lock handoff queue 协作 租约 交接 队列`）；`enabled` 跟随当前路由到的会话；
  `run` 只做 `ctx.layout.open("collab:main", session)`。宿主发布为 `collab.open`，命令面板与
  Settings → Shortcuts 都可见，`bind` 可被用户改。**不新增任何写路径。**
- **R2 Desktop 会话头计数条**：`ctx.add(Slot, { at:"session.header", order:20 })` → `锁 N · 交接 M · 队列 K`，
  数据来自面板**同一个** `sharedStore`（同一次 2 s 轮询，**不新增 RPC 流**）；点击打开同一个面板；
  **无快照时不渲染**（不显示 `0`），`store.state.error` 时显示 `collab: n/a` 且仍可点击（面板里有横幅与原因）。
  样式进既有 `Style`（`.collab-counts`：muted / 12px / 无边框按钮重置 / `cursor:pointer`，不撑高标题行）。
  i18n 新增 `command.open` / `command.description` / `command.group` / `header.counts` / `header.title` /
  `header.unreachable`（en + zh）。同时 GUI 的轮询 key 改为含**路由会话 id**、快照请求带 `session: <路由会话>`：`queue` 是「本人提交给
  受保护会话的请求」，不传 `session` 时契约规定返回空数组——否则 `队列` 永远是个假 0（仍是同一次调用，
  不是第二条流；`sessions` / `locks` / `handoffs` 不受影响）。
- **R3 TUI 侧栏折叠（`src/tui.tsx`）**：摘要行默认一行（`▸`）；**点击摘要行**就地展开（`▾`）最多 4 行明细
  （锁 → 交接 → 队列，超出的以 `+N` 结尾，`wrapMode:"none"` 保证一行一条）；**点击明细行** →
  `ctx.ui.panel.open("collab.status")`（返回 `false` 时沿用既有 toast「先打开一个会话，再看 collab 状态」）；
  再点摘要行折叠。展开行全部由 `store.state.data` 派生（复用 `leaseTone` / `fmtAge` / `shortSid`），
  **展开/折叠都不调用 `load()`**，侧栏仍是挂载时一次 load。无数据时展开显示
  `collab: n/a · 点击打开面板`，空快照显示 `无协作活动 · 点击打开面板`。
- **R4 兜底**：鼠标不可用（宿主未开鼠标）时 `/collab` 与 `ctrl+shift+l` 照旧可用；宿主把
  `sidebar.content` 固定成一行高度时展开内容被**裁剪**而不崩溃——文档写明（`docs/collab.md` §11.11.3）。
- **R5 只读**：本版不新增任何写动作——命令、计数条、展开行、明细行都只做「打开面板」；快照契约
  （`src/rpc.ts`）**无新增字段**。

### 测试

- `test/gui-entry.mjs`（新，21 项）：**直接 require 构建产物** `dist/gui-experimental.cjs`（需
  `node --conditions=browser`，并给一个只有 `addEventListener` 的 `document` 垫片——bundle 在加载期
  注册 Solid 的事件委托；另需把 `@opencode/plugin/gui` 的裸 specifier 映射到文件，因为该包只声明
  `import` 条件）——`Panel`/`MenuItem`/`ComposerPill` 未回退；`Command` 的 id/bind/slash/section/group/
  enabled，`run` 的 `layout.open("collab:main", session)`（无会话时 `enabled:false` + no-op + 不抛）；
  `Slot.at === "session.header"` 且带 render；两个 locale 的 6 个新键与 `header.counts` 三参数插值；
  「严格 context」证明 setup 只读 `add/t/layout/sessions/client`（无写 API、注册时零 RPC）；
  打开会话后仍只有 **1 次**轮询且带 `session`（`queue` 不是默认 0）；切换路由会话会**立即**重载
  （轮询 key 含会话 id，不会拿上一会话的 queue 停 2 s——该断言做过变异验证：把 key 改回布尔即失败）。
- `test/tui-render.mjs` **17 → 29 项**：用 `setup.mockMouse.click(x, y)` 发**真实鼠标序列**
  （渲染器自己命中测试，不是手动调 `onMouseDown`）——折叠 1 行含 `▸`；点击后 `▾` + 4 行明细的**顺序**
  （🔒 → → → ⇢）；点明细行 `panel.open("collab.status")`；再点折叠回 1 行；展开/折叠前后 `calls` 计数不变；
  6 个租约 → 4 行 + `+2`；空快照 → `无协作活动 · 点击打开面板`；`panel.open` 返回 `false` → 既有 toast
  且折叠仍可用；无快照展开 → `collab: n/a · 点击打开面板`（不是「无协作活动」）。
- 既有 638 + 12 + 35 全绿（现为 **638 + 12 + 35 + 29 + 21**）。

### 文档

- README「状态视图」：入口表补 Desktop 命令 / `mod+shift+l` / 会话头计数条与 TUI 点击展开；新增降级说明；
  排查第 3 步补命令与计数条；版本兼容表加 `0.5.1` 行；开发段的回归计数更新。
- `docs/collab.md`：§11.11 GUI/TUI 表格重写，新增 **§11.11.3「入口（0.5.1）」**（槽位选择的理由、
  两条降级路径与宿主裁剪风险）。
- `skills/collab/SKILL.md`：状态视图一段补一句入口（含点击展开）。
- 版本 `0.5.0` → `0.5.1`（`package.json` + `PLUGIN_VERSION`）。

## [0.5.0] - 2026-11-18

> 现象：`collab_broadcast` 在没人可接时拉起的 bootstrap 会话（`claim.kind="spawn"`）只为一单而存在，
> 那单闭环后仍一直占着会话列表与侧栏。owner 的决定是**归档**而不是删除：
> `PATCH /api/session/{id} { archived:true }` 从列表隐藏，会话与消息全部保留，`archived:false` 原样恢复。
> 本版新增自动归档判定 + `collab_archive` 手动工具；工具语义（handoff / lease / protected）不变，
> 归档路径**不调用** `DELETE /api/session/{id}`（`selftest` 清理与 spawn 落点回滚仍用 `session.remove`）。

### Added

- **R1–R3 自动归档（`src/core/archive.ts`）**：`shouldArchive(record, now, gate)` 按八条顺序判定——
  ① 目标是本插件拉起的会话（`claim.kind="spawn"` → `claim.by`；spawn 租约过期后才被领取、
  `claim.kind` 已改写成 `accept` 的 → `expiredClaim.by`）；② 终态 `done|blocked|expired`；③ 终态已过
  `archiveGraceMs`（**默认 10 分钟**，范围 1min–1h，越界夹取）；④ 目标 `session.get` 可读且 **idle**；
  ⑤ 非 `[protected*]`（按血缘）；⑥ 该 sid 不被任何**未决**交接引用（`from.sid` 或 `claim.by`）；
  ⑦ 没有未读 owner-queue 项；⑧ 记录还没有 `archivedAt`（幂等）。
  `archiveSession` 优先 `ctx.session.update({archived})`，宿主无 `update` 时走
  `COLLAB_SERVER_URL` 的 `PATCH /api/session/{id}`（带 `COLLAB_SERVER_TOKEN`）；**失败只 log，不抛、不改状态**。
  成功后才写 `archivedAt`（`mergeArchive`：读-合并-写，不覆盖并发字段）。触发点是 `chain.refresh()` ——
  发起方的 `context` 刷新，无 cron、无轮询；`collab_list` / 侧栏快照只读，**不触发**归档。
- **R4 `collab_archive { bid?, session?, restore?, confirm }`**：`bid` → 该单**拉起的** spawn 会话（`claim.by`，spawn 租约过期后才被领取的取 `expiredClaim.by`；非 spawn 单直接报错），`session` 可直指任意会话；
  `restore:true` → `archived:false` 并清 `archivedAt`；`confirm:false` 只预览（目标 / 标题 / 当前状态 / 动作）；
  `[protected*]` 拒绝；手动路径**跳过**自动判定的门（人说了算），但同样幂等（已归档不重复 PATCH）。
- **R5 配置**：`archiveSpawned`（默认 `true`；`false` 只关自动路径）、`archiveGraceMs`（默认 `600000`）。
- **R6 可见性**：`collab_list` 的会话 `state` 列显示 `archived` 并标 `[archived]`（记录行尾同样标）；
  `collab.state.snapshot` 的 `handoffs[]` 增可选 `archived?: boolean`（只读，不改变布局）。

### 文档

- `docs/collab.md`：§11.2 工具表 **十七个** + `collab_archive` 行；§11.4 配置示例 +
  `archiveSpawned` / `archiveGraceMs`；**新增 §11.13「协作结束后自动归档 spawn 会话」**（归档 ≠ 删除、
  `/api/session?archived` 可查、恢复命令、回滚开关）；§12.2 记录字段补 `archivedAt`；§12.5 新增第 17 条。
- README：能力表 + 配置表 + 回归清单（S94）；`skills/collab` 速查表 + §一点七。

### 回归

- `test/handoff-harness.mjs` **608 → 638 项**：新增 S94 —— 终态 + 11min + idle + 无引用 → 归档一次并写
  `archivedAt`（`state`/`receipt` 不变）；非 spawn / 非终态 / 防抖未满（30s）/ busy / protected /
  有未决引用 / 有未读队列 七类均不归档；`update` 抛错不抛且不写；二次刷新不重复 PATCH；
  `restore:true` 还原并清 `archivedAt`、未归档时恢复是 no-op；`[protected*]` 手动拒绝；
  `archiveSpawned:false` 只关自动路径；宿主无 `update` 时 HTTP `PATCH` 带 token；
  `collab_list` 的 `[archived]`；工具描述写明「archive is not delete」；
  spawn 租约过期后才被领取的孤儿（`expiredClaim`）仍会被归档、`collab_archive { bid }` 解析它而非接手人、
  非 spawn 单按 `bid` 归档是**可读拒绝**并提示改用 `session`。
- `test/snapshot-shape.mjs` **33 → 35 项**：归档行带 `archived:true` 且仍在列表里；schema 声明可选 `archived`。
- `test/readonly-default.mjs`：工具注册表 16 → 17（含 `collab_archive`）。
- 既有 608 + 12 + 33 + 17 全绿（现为 638 + 12 + 35 + 17）。

## [0.4.2] - 2026-11-18

> 现象：Desktop（远程连 Linux server）看不到 `collab` 侧栏；TUI 完全没有状态视图。
> 远端 `GET /api/plugin/gui?id=collab` 实测能返回 `dist/gui-experimental.cjs`，所以 server 侧能力齐备——
> 问题在 GUI 的**首启判定死锁**：首次进入会话时 `layout.state` 是 `undefined`，
> `undefined !== 'closed'` 为真 → 「+」菜单认为面板已打开、不再列入，而 `list` 只在打开时返回标签
> → **没有标签、没有入口**，面板永远打不开。本版只改视图层（+ 快照多一个只读 `queue` 字段），
> 工具语义、存储结构、权限模型全部不变。

### Fixed

- **R1 GUI 入口判定**：`opened` 由 `layout.state(...) !== 'closed'` 改为 `=== 'open'`
  （`undefined` / `closed` 都算未打开），「+」菜单重新提供「打开协作面板」。
- **R2 GUI 默认可见**：`list` 在 `options.autoOpen !== false`（默认 `true`）时恒返回 `collab` 标签，
  首次进入会话就能看到；`autoOpen:false` 回到「只从 + 菜单打开」的旧行为。
- **R3 GUI 不可达占位**：默认展示 + RPC 被 reject 时显示「server 不可达：<原因>」并保留上一份快照
  （既有行为，本版补回归）。

### Added

- **R4–R7 TUI 状态视图（`./tui` → `dist/tui.js`）**：`Plugin.define({ id:'collab.tui' })`。
  `/collab`（快捷键 `ctrl+shift+l`，命令面板同样可见）打开 `session.panel` 里的 `collab.status` 面板：
  资源租约（resource / mode / holders / 剩余 TTL / waiters）、未闭环交接（bid / state / age / from）、
  受保护目标队列（queueId / target / age / status），窄终端每项拆两行；`sidebar.content` 追加一行
  `锁 N · 交接 M · 队列 K`。
  - 数据只走 `collab.state.snapshot`（TUI `ctx.client` 可连远端 server），与 `collab_locks` / `collab_list`
    同一读取层；2s 轮询**只在本插件的面板是打开的那个时**运行（切走/关闭即停），一句 `onCleanup` 清定时器。
  - RPC 不可用：有旧快照 → 横幅 + 旧数据；一份都没有 → 横幅 + 「仅显示本地会话列表」+ 宿主会话列表，
    不白屏、不崩。
  - **只读**：面板没有任何写路径（无加锁/释放/撤回按钮）。
  - 打包：`exports["./tui"] = "./dist/tui.js"`，`peerDependencies` 增
    `@opentui/core >=0.6.6`、`@opentui/solid >=0.6.6`、`solid-js >=1.9.0`（均 optional）；
    `vite.tui.config.ts` 用 `generate:'universal'` + `moduleName:'@opentui/solid'`，把
    `@opencode/*` / `@opentui/*` / `solid-js` 全部 external。
- **RPC `queue` 字段（快照的只读扩展）**：`collab.state.snapshot({ workspace?, session? })` 新增
  `queue: [{ queueId, target, ageMs, summary, issuePath?, bid?, seen }]`，来源 `mineFor(session)`——
  就是 `collab_list` 里「我提交给受保护会话的请求」那一块。不传 `session` 返回空数组（不扫全表）。
  旧客户端忽略该字段；旧 server 不返回时客户端按空数组处理。

### 文档

- README：侧栏章节改为「状态视图（Desktop 侧栏 / TUI）」——GUI 仅图形客户端、TUI 用 `/collab`、
  远端 GUI 由 `GET /api/plugin/gui?id=<plugin>` 提供；新增「看不到侧栏 / 面板？三步排查」。
- `docs/collab.md` §11.11 重写：契约加 `queue`、GUI/TUI 两张 UI 表、两个产物的构建规则、
  §11.11.1「GUI 首启看不到侧栏（0.4.2 修复）」、§11.11.2 排查三步（插件列表 → 开关 → 入口）。

### 回归

- `test/snapshot-shape.mjs` **18 → 33 项**：`{ session }` 只列本人排队项（撤回/别人的不出现、`seen` 标记、
  最旧优先）、无 queue reader 的 source 返回空数组、input 的 `session`、schema 的 `queue` 与行字段、
  `dist/tui.js` 存在且只 import 宿主模块、TUI 无写路径、`exports["./tui"]` 与 peers、
  GUI 首启判定（源码 + 产物）。
- 新增 `test/tui-render.mjs` **17 项**：`@opentui/solid` 的无头 `testRender` + 假宿主 context
  （`node --conditions=browser`，否则 solid-js 解析到 SSR 构建、effect 是 no-op）——
  `/collab` 注册、三块表格内容、不可达时的横幅 + 宿主会话列表、切到别的插件面板**不轮询**、
  轮询开启/停止/恢复、侧栏摘要一行、不可达摘要 `collab: n/a`。
- `pnpm test` 现在 = **608 + 12 + 33 + 17**。

## [0.4.1] - 2026-11-18

> 来源：std-ui 承接方对 0.2.0 的实测（`t_mwls3zbk_9ac9`）——同一提案既可用 `collab_followup`
> （登记追加）也可用 `collab_request_owner`（队列），两者在受保护会话的 `context` 注入里**各占一行**，
> 指向同一份提案 → 重复轰炸。只改**渲染层**与工具说明：队列/followUps 的存储结构、权限模型、
> handoff/lease 语义都不变。

### Fixed

- **R1 受保护注入按提案去重**：`chain.injectionFor` 先把 §11.9.3 的追加提示与 §11.12 的
  `[owner-queue]` 行合并为候选（每条带 `at` / `bid` / `issuePath` / 行文本 / 待标记键），
  再按**提案键集合**去重——每个候选登记它带的全部键（`path:<规范化路径>`、`bid:<bid>`，可同时有），
  **任一键相同即同一提案**且传递生效（A 与 B 同路径、B 与 C 同 bid → A/B/C 一组）；组内
  **保留 `at` 最新的一条**（同一毫秒内 `followUp` 优先）；两个键都没有的条目不参与合并。
  去重后按 `at` 升序取前 **3** 行——两类提示**合计** ≤3（旧口径为追加 ≤1 + 队列 ≤3，共可到 4 行）。
- **R2 去重项不标记**：`keys` / `ownerQueue` 只包含**实际渲染**的条目，`context` hook 仍然只在
  `event.system.push` 成功后写 `seenAt` / followUp key；被去重掉的条目保持待读，下一次请求仍会提示
  （不是静默丢弃）。

### Changed

- **R3 工具说明**：`collab_request_owner` 补「broadcast 的候选池**排除** `[protected*]`，因此触达受保护
  会话只有本工具排队、或它自己 pull 提案/提示两条路」，并说明同一提案只渲染一行；`collab_followup`
  补「同一提案若已用 `collab_request_owner` 提交，不必再登记 followUp（渲染层按提案去重，只显示最新一条）」。

### 文档

- `docs/collab.md`：新增 §11.12.1「两类提示的去重规则」（去重键 / 保留哪条 / ≤3 合计 / 只标记渲染项 /
  仅渲染层），§11.9.3 与 §11.12 的提示口径同步；`skills/collab` 补一句「已排队就不必再登记 followUp」。

### 回归

- `test/handoff-harness.mjs` 新增 **S93（26 项）**：同提案「队列较新」→ 1 行取队列、被去重的 followUp
  不 stamp 且下一轮渲染；同提案「追加较新」→ 1 行取追加、队列项不 stamp 且下一轮渲染；4 个不同提案 →
  首轮 3 行（最旧优先）、次轮 1 行；两条队列项指向同一提案 → 1 行（取新）+ 旧的下一轮仍提示；
  **只带 `bid` 的队列项**（`collab_request_owner { bid }`）与同 bid 的追加 → 1 行取新；同 bid 的一条带路径
  一条不带 → 1 行；`path` 链 + `bid` 链的传递分组（A–B 同路径、B–C 同 bid）→ 1 行且按新到旧逐轮放出；
  两个工具的描述含去重/broadcast 排除 protected 的说明。`pnpm test` 现在 = **608 + 12 + 18**。

## [0.4.0] - 2026-11-18

> 缺陷 `d_6180f4ab4fb4368a`（muke-pos-app CLI 线，0.3.1）的三条成立项：D1 受保护目标没有合规
> 送达路径、D3 `expected` 缺只读排查、D4 同工作区还能调 `collab_broadcast`。D2（预览落盘）经核实
> **不成立**，未改。`BUILTIN_PROTECT` 与血缘判定**完全不变**：新增的队列是 **pull**，不是投递。

### Added

- **D1 `collab_request_owner`（受保护目标请求队列）**：唯一合规的「给 owner 送请求」路径。
  只允许「非受保护 → `[protected]` / `[protected-child]`」（受保护会话不能投、也不做 protected →
  protected 转发；普通目标一律拒绝并提示改用 `collab_handoff`）。写入
  `~/.config/opencode/collab-owner-queue/<targetSid>/<queueId>.json`
  （`{id,target,from,at,summary,issuePath,bid,revokedAt,seenAt}`，`q_<base36ts>_<rand4>`，
  `tmp + rename`，每目标上限 **50 条未读**、满则拒新而不驱逐；已读项不计入上限并在 7 天后回收）。`summary` 去控制字符 / 合并空白 / ≤500；
  `issuePath` 只做**语法**校验（相对、`docs/issues/<name>.md`、无 `..`/绝对路径，不读 fs）。
  `confirm:false` 只预览、**零写入**；写入本身 **0 条 prompt**、不建 bid/thread、不改任何协作状态。
  `COLLAB_OWNER_QUEUE_DIR` 可覆盖目录（harness 用）。
- **D1 只读提示**：受保护会话（含 `[protected-child]`）在自己的 `context` 注入里看到未读队列项，
  每次 **≤3 行**、按 `at` 升序、每条只提示一次：
  `- [owner-queue] <from 短 id> @ <HH:MM>：<summary 截断 120>（<issuePath 或 ->）`。
  不含任何指令、不要求回复、不产生投递。`seenAt` 在 `event.system.push` **成功之后**才写
  （沿用 0.3.1 的 F1 规则：注入抛错 → 不标记，下一轮重试）。
- **D1 发起方视图**：`collab_list` 追加「我提交给受保护会话的请求：N 条待处理」+ ≤3 行明细
  （`queueId` → 目标短 id / 时间 / 摘要）+ `…还有 N 条`；`collab_request_owner { id, revoke:true, confirm:true }`
  可撤回（**仅发起方**，可省略 `target`；`confirm:false` 只预览）。
- **D3 `expected:"research"`**：`normalizeExpected` 接受三值（`implement` / `review` / `research`）；
  接管文案（`takeoverBody` / `handoffActions`，push 与 pull 两版）在 `research` 时改成
  「只读排查，不要改代码；结论写进最后一条回复并用回执发出」；匹配分对 `research` 不再偏向
  `explore`（`build` 同样合法）。

### Changed

- **D4 同工作区 `collab_broadcast` 拒绝**：`realpath(workspace) === realpath(ctx.location.directory)` 时
  抛可读错误并提示 `collab_handoff { text }`（预览同样拒绝），**不写任何记录**。比较用 `realpath`，
  所以 `./ws` / `ws/` / 指向同目录的软链都算同一个工作区。
- **D3 能力不匹配可见**：承接方是只读 agent（`explore` / `plan`）而 `expected:"implement"` 时，
  `collab_broadcast`（预览 / spawn / 结果）与 `collab_handoff`（预览 / 结果）都会追加
  「承接方为只读 agent，implement 期望可能无法完成；建议 `expected:"research"` 或先 `collab_promote`」。

### Fixed

- 受保护会话的注入面补上了「外界真的有话要说」的合法形态：此前只有「闭环后追加」一种 pull，
  合规的跨线排查请求只能退化为「广播拉起 explore → BLOCKED」。现在多了一类只读队列提示，
  其它交接类注入仍然不可见。

### 回归

- `test/handoff-harness.mjs` 新增 **S90–S92（56 项）**：预览零写入、写入 0 prompt / 0 bid / 0 thread、
  summary 清洗与 500 上限、`issuePath` 语法校验、方向拒绝（受保护发起方 / 非保护目标 / 目标为
  `[protected-child]` 合法）、队列满 50 条未读拒新（已读项不占名额、7 天后回收）、`[protected]` 与 `[protected-child]` 各 1 行只读提示且只提示
  一次、注入抛错不 stamp（下一轮重试）、每次 ≤3 行、仅发起方可 revoke（含 id-only 形式）、
  `collab_list` 待处理视图、`research` 枚举/文案/接管行、`explore`+`implement` 的能力不匹配提示、
  同工作区广播按 `realpath`（含软链写法）拒绝且零写入。S30 同步改为断言 D4 的拒绝。
  `pnpm test` 现在 = **582 + 12 + 18**。

### 文档

- `docs/collab.md`：新增 §11.12「受保护目标请求队列」；§11.2 工具表（十六个）+ `expected` 三值 +
  能力不匹配；§11.4 / §11.4.1 的白名单说明；§12.3 的 research 文案与同仓拒绝；§12.5 新增限制 15/16。
- `skills/collab`：新增 §一点六（受保护目标只能排队）、工具表行、排障两行；`skills/collab-coordination`
  补一句「广播只用于跨工作区 / 受保护目标走队列」。README：工具表、版本兼容表、回归说明、`pnpm test` 数字。

## [0.3.1] - 2026-11-18

> 复核补丁：std-ui 承接方对 0.2.0 的只读复核（H1–H5 5/5 落实）提出 3 条 followUps 硬化。
> 只改「闭环后追加」这条 pull 通道的**投递时机**与**失败可见性**，不放宽任何越界/软链拒绝，
> 不改 `followUps` 结构字段、不改 handoff / lease 语义。

### Fixed

- **F1 提示先标记、后投递 → 注入成功才标记**：`chain.followUpHints` 改为**纯查询**
  （返回 `{ lines, keys }`，不再自己 `markFollowUpSeen`）；`context` hook 在
  `event.system.push(...)` **成功之后**才标记 keys。注入抛错（宿主异常 / 块没接住）→ 不标记，
  下一次请求自然重试。旧行为是「先标记后投递」，等于一次没有投递确认的 at-most-once，
  提示会永久丢失。
- **F2 无效路径静默丢弃 → 不标记 + 汇总可见**：路径校验失败的 entry 不再进入 keys（不 stamp），
  因此提案被归档/移动、或 `docs/issues` 变成软链后不再「一次性静默丢弃」；`collab_list` 汇总
  「N 条 followUp 因路径无效未渲染」（同一会话按无效条目集合去重，集合变化才再提示一次，
  条目只显示 `bid` + 时间、不回显路径文本）；`collab_followup` 的返回也会提示本单已有的无效条数。
  另外，写入时只含空白/控制字符的 `issuePath` 现在**直接报错**，不再静默回退到记录自带的提案。
- **F3 `./docs/issues/x.md` 被拒 → 先规范化**：`validateIssuePath` 改为先拆段、丢空段与 `.`、
  合并重复 `/`，再判定边界；只拒 `..` 与绝对路径。软链仍拒（`lstat` + `realpath` 前缀校验不变）。
- 无效路径的 entry 不再占用「每会话每轮 ≤1 行」的提示位——同一单的有效追加照常渲染。

### Added

- 回归 S89（`test/handoff-harness.mjs`，20 项）：注入抛错不标记（下轮仍提示）、
  无效路径不标记 + `collab_list` 只提示一次 + 修好路径后恢复提示、`./docs/issues/x.md`
  可渲染并归一化存储、`../x` / 绝对路径 / 软链仍拒。`pnpm test` 现在 = 526 + 12 + 18。

### Changed

- 文档：`docs/collab.md` §11.9.3（标记时机 / 无效路径 / 路径规范化）与 §12.5 #13；
  `collab_followup` 的工具描述与表格行同步。

## [0.3.0] - 2026-11-18

> 只读侧边栏：同工作区并行会话不再靠 `ps` 或反复 `collab_locks` 猜「窗口在谁手里」。
> OpenCode Desktop 侧栏直接看到「谁持有资源 / 谁在排队 / 哪些交接没闭环」，
> composer 上还有一枚本会话的「锁 N · 等待 M」。
> **没有新增写入能力**：面板只显示，取锁/释放仍走 `collab_lock` / `collab_unlock`。

### Added

- **R1 出口 `./gui-experimental`**：`dist/gui-experimental.cjs`（单文件 CJS，13 KB）。
  `vite.gui.config.ts` 用宿主 `@opencode/plugin/gui/vite` 的 `gui()` preset：编译 Solid JSX、
  内联动态 `import()`、把宿主提供的模块（`effect` / `@opencode/plugin/gui` / `@opencode/plugin/rpc` /
  `solid-js` / `solid-js/store` / `solid-js/web`）留作 external。`pnpm build` = `vp pack` + `vp build -c vite.gui.config.ts`。
- **R1 RPC 契约** `src/rpc.ts`：`collab.state.snapshot({ workspace? })` → `{ at, reachable, sessions[], locks[], handoffs[] }`。
  server 侧在 `setup` 里 `ctx.rpc.register(...)`；契约用 `satisfies Rpc.PortableDefinition` 的纯 JSON Schema
  字面量声明（`import type` 即擦除），所以 `dist/index.js` 仍是**零运行时依赖**。
- **R2 侧栏面板** `Panel { id:"collab", region:"side", width:"narrow" }`：按工作区分组列出会话
  （title / agent / busy / 当前会话）、持有租约（模式 + 剩余 TTL + `[我]`）、FIFO 排队、未闭环交接
  （`bid` / state / age / title）。租约是全局的，按「第一个已列会话的持有者/排队者」归组，否则落「全局」。
  侧栏 **+** 菜单加了一条「打开协作面板」launcher，关掉后可以找回。
- **R3 composer pill**：当前会话「锁 N · 等待 M」；`success` 只持有、`warning` 排第 1 位、
  `danger` 排在更后面。展开是逐条租约（只显示，不带任何操作）。
- **R4 实时性**：有会话挂载时每 2 s 拉一次快照（面板在屏幕上时），面板与 pill 共用一个 store / 一个轮询；
  RPC reject（server 停 / 插件禁用 / 版本不匹配）→ 顶部「server 不可达：<原因>」并**保留上一份快照**，
  不空白、不崩。
- **R5 只读**：`buildSnapshot` 只调 `stateOf()` / `allBroadcasts()`，不写文件、不回收租约、不叫醒排队者；
  面板与 pill 没有任何加锁/释放入口。
- **R6 兼容**：`ctx.rpc` 缺失（老宿主）只跳过侧栏注册（日志 `rpc skipped`），工具与 context hook 照常；
  GUI 构建失败不影响 `dist/index.js`；Settings → Extensions → Plugins 可单独关闭 GUI。
- 测试：`test/snapshot-shape.mjs`（18 项）——过期租约在视图里是 `free` 且不落盘、空记录不出现、
  已决交接不算未闭环、`{ workspace }` 过滤、契约字段齐全、GUI 产物只 require 宿主模块。
  `pnpm test` 现在 = 506 + 12 + 18。

### Changed

- devDependencies 增 `vite`（指向 `@voidzero-dev/vite-plus-core`，与 `vite-plus` 的别名对齐）、
  `vite-plugin-solid`、`solid-js`；新增 `vite.gui.config.ts`。
- `tsconfig.json` 增 `jsx: preserve` / `jsxImportSource: solid-js`，`include` 收 `src/**/*.tsx` 与
  `vite.gui.config.ts`（`pnpm typecheck` 现在也检查 GUI）。
- 新增 `pnpm-workspace.yaml`（`allowBuilds: esbuild: true`）：pnpm 12 把构建脚本白名单放到这里，
  否则 `pnpm install` 以 `ERR_PNPM_IGNORED_BUILDS` 退出。只是安装期声明，不影响产物。

### Notes

- GUI API 在宿主侧标注 **experimental**：`@opencode/plugin` 的 `./gui` / `./gui/vite` 形状可能变，
  本包按 `2.3.x` 实现（README 有版本区间表）。
- 面板只在 Desktop 出现；TUI / Web 用 `collab_locks` / `collab_list` 文本视图。

## [0.2.0] - 2026-11-18

> 复核修复：等待队列满（50）不再驱逐队首，改为拒绝新申请；`expiresAt` 缺失/≤0 的损坏记录会被回收（`reason:"invalid"`）。

> 数据驱动：同工作区并行会话为**共享资源**（pytest 窗口 / 同一文件 / 全量构建）反复协商——
> 排钟专题占窗口 10+ 分钟，加载未实施 issues 的会话两次请求未获释放，最后只能 `ps` 猜。
> 0.2.0 把这件事变成可判定的**资源租约**：机器判互斥、TTL 自动回收、FIFO 排队，且不投递、不打断。

### Added

- **R1 两种模式**：`exclusive`（默认）与任何模式互斥；`shared` 之间可共存（只读共享）。
- **R2 原子申请**：全局目录 `~/.config/opencode/collab-locks/<sha256(resource)[0..16]>__<slug>.json`
  （`COLLAB_LOCK_DIR` 可覆盖）+ `open(<file>.lock, "wx")` 短锁（2s 超时、崩溃遗留清理）包住
  「读 → 判定 → `tmp+rename` 写」；并发申请同一 exclusive 资源只有一个 winner，其余立即拿到
  「持有者 + 剩余 TTL」。
- **R3 租约与排队**：`ttlMs` 默认 15min、夹在 `[10s, 2h]`；`expiresAt` 过期在下次访问时回收并写
  `history: expire`；同一会话重复申请**幂等**（返回既有租约，不重复计数、不延长 TTL）；
  `wait:true` 按 FIFO 入队并返回排位，重复 `wait` 保留原申请时间。
- **R4 状态机**：`free → held → queued → expired`，与 handoff（`open/claimed/acked/done/blocked/expired`）
  **完全分离**，只共享只读视图 `stateOf()`（`{resource, kind, mode, holders, ttlMs, expiresIn, waiters, mine}`）。
- **R5 可见性**：新工具 `collab_locks { resource? }`（只读，不改状态/不回收/不叫醒排队者）；
  `collab_list` 追加本会话「持有 / 排队中（第 N 位）」。
- **R6 资源规范化**：`test-window` / `窗口` / `测试窗口` / `窗口:测试` → `named:test-window`；
  `build` / `全量构建` → `named:build`；`file:` 与裸相对路径归并为 `file:<相对路径>`。
  `file:` 拒绝绝对路径、`..`/`.`、软链，`realpath` 必须仍在 workspace 内；尚未创建的文件允许
  （最近存在祖先须在 workspace 内）。
- 新工具 `collab_lock { resource, mode?, ttlMs?, reason?, wait?, confirm }` 与
  `collab_unlock { resource, confirm }`；两者 `confirm:true` 才写，否则只预览当前持有与将写入字段。

### Security

- `[protected*]` 会话**可持有**租约，冲突输出标 `[protected]` 且注明「不可抢占」；
  `collab_unlock` 只有持有者能调，**不提供 force**——抢占是人工决定。
- `reason` 去控制字符、单行、≤200 字；`mode` 只接受 `exclusive|shared`；资源名 ≤300 字。
- 锁是纯本地状态：**不投递任何消息**、不打断会话、不替代 git 操作；它只服务自愿协调。

### Changed

- 工具面 12 → 15（`registerTools` 末尾追加 `collab_lock` / `collab_unlock` / `collab_locks`）；
  `PLUGIN_VERSION` / `package.json` → `0.2.0`。
- `skills/collab-coordination` 的「消息协商」升级为 `collab_lock` 机器判定（保留 `collab_send` 降级路径）。
- `docs/collab.md` 新增 §11.10「资源租约」；README 工具表/测试计数同步。

### Tests

- harness 456 → 498（S86 并发/模式矩阵/幂等；S87 TTL 回收、只读列表、FIFO 排队、`collab_list` 可见性；
  S88 别名归并、`file:` 边界、TTL 夹取、`reason` 清洗、protected 持有不可抢占、零投递）。
- `test/readonly-default.mjs` 12 项，工具面断言更新为 14 个 `collab_*` + `collab_report`。

## [0.1.7] - 2026-11-18

### Added

- `skills/collab-coordination/SKILL.md`：同工作区共享资源（测试窗口 / 同一文件 / 全量构建）的「查看占用 → 申请 → 等待或让行 → 释放 → 超时升级」规程，含死锁避免与 `collab_*` 不可用时的降级路径。
  来源：排钟专题与「加载全部未实施 issues」两个会话为 pytest 窗口反复协商的实证。

## [0.1.6] - 2026-11-18

> 数据驱动：本机 50 会话、5 忙；常驻会话 900h+，单轮可达数十分钟，单会话 token 峰值 5774 万。
> 「对方这一轮跑完 = 送达」太晚也不可靠，盲目重投又会把同一件事排两次队。因此送达拆成两级、
> 重发严格受限、闭环后的补充结论改成**拉取**。

### Added

- **R1 两级送达确认（ack）**：接管请求/回执的投递写 `record.delivery`
  （`cid` / `to` / `messageId` / `admittedAt`）；收方插件第一次把这条消息注入 `context` 或
  被 `collab_inbox` 读到时，回一条 `[ack] <cid> seen`（`kind:note` + `queue`，旁路、失败不影响收方流程、
  同一 `cid` 只回一次）；发方事件流解析后写 `delivery.seenAt`。`[ack]` 自身不再产生 ack（防环），
  `collab_inbox` 把它标 `system-ack`，`context` 注入不展示。伪造的 `[ack]`（不是 `delivery.to` 那个会话）
  会被忽略。
- **R3 可见性**：`collab_list` / `collab_wait` 每条交接显示
  `admitted=<age> seen=<age> queue-age=<age> resend=<n> unacked=<yes|->`；`unacked` 的单在
  `collab_list` 里单独一行「未确认送达 … → 可人工补投」。
- **R5 闭环后追加（pull）**：新工具
  `collab_followup { bid, issuePath?, confirm }` —— 只有该单 `claim.by` 可调、只有 `done`/`blocked` 可调，
  只往 `record.followUps[]` 追加结构 `{ bid, issuePath, at, by }`（**不存正文**，每单 ≤3 条），
  **不投递、不改 state/receipt、不重开 bid**。结论本身写进提案文件
  （`## 闭环后追加（<date>）`）；发起方（含受保护线）在自己的 `context` 注入里看到**一行只读提示**
  「`- b_xxx 已闭环，提案 <path> 有追加结论（<ts>），请读取文件`」——只含路径与时间，不含正文/指令。

### Fixed

- **ack 竞态会丢掉 `seenAt`（复核 F1）**：`ackSeen` 在 `await session.prompt(…)` 之后用**进入循环前**的
  记录快照整条写回；若发方的 `applyAck` 在这段 await 期间写入 `delivery.seenAt`，会被这次写回覆盖
  （`ackSentAt/ackSentBy` 在、`seenAt` 丢）→ 2h 后多余重发 → 再 2h 变 `unacked`。
  现在所有「await 之后写 `delivery`」的地方（`ackSeen` / `resendOnce` / `resendIfDue` / `deliverAsk`）
  统一走新增的 `mergeDelivery(bid, patch)`：**先重读**当前记录、只合并本次字段
  （`state`/`receipt`/`followUps`/`claim` 与其它并发写入保持原样；被 7 天保留策略删除的记录不复活）。

### Changed

- **重发受限（R2）**：只由**发方**自己的 `context` 注入评估；条件为
  `admission 失败` 或 `2h 内没有 seen` 且 **目标当时 idle**，且 `resends < 1`；同 `cid` 幂等
  （收方按 `cid` 去重，重发不会变成第二条消息）。**busy 目标永不重发**（它已握着消息）。
  预算用满、窗口又过、仍无 ack → `unacked`。
- **受保护发起方（R4）**：往 protect 线投递本就受限，`seen` 不可能回来 → 记录标
  `delivery.ackUnavailable`，不重试、不报错，回执继续走 pull / 提案文件。
- **受保护会话的注入窄化为白名单**：`injectionFor` 原先对 protect 线直接返回空，现在**只多返回**
  上面那条只读 follow-up 提示（条件：`record.from.sid === 自己` 且存在未提示的追加）；不是放开注入，
  是单独函数产出、单独分支返回，任何消息正文/回执指令都进不去。
- `collab_followup` 的 `issuePath` 校验与 `collab_broadcast` 一致：必须 realpath 落在该记录 workspace 的
  `docs/issues/<name>.md`，拒绝 `..`、绝对路径、软链、非 `.md`；控制字符/换行剔除、上限 200 字。
  校验失败 → 写入口拒绝，渲染时**整行不渲染**（不做降级拼接）。去重粒度是 `(sid, bid, at)`，
  所以同一单的第二条追加会在下一次注入里再提示一次；每次注入 ≤1 行。
- 旧记录（≤0.1.5，无 `delivery`）视为「已 admitted、无 ack 能力」，**永不重发**；旧收方不认 `[ack]`
  只意味着发方收不到 `seen`，不影响投递。

### Regression

- `test/handoff-harness.mjs` 新增 **S83**（ack：本地交接写 admission、收方注入 → `[ack] <cid> seen`
  （note+queue，独立 cid）、发方写 `seenAt`、同一 cid 只 ack 一次、旁观者伪造 ack 无效、
  `collab_list` 与 `collab_wait` 的 admitted/seen/queue-age 行、busy 目标不误判不重发、
  受保护发起方 `ackUnavailable` 且零投递、**ack 在 prompt await 期间落地时不被写回覆盖**
  （复核 F1：`seenAt` 与 `ackSentAt` 并存、之后不重发））、**S84**（重发：idle 目标 2h 无 seen →
  恰好 1 次同 cid 投递、预算用尽不再投、同 cid 只落一条 inbox、admission 失败立即重试 1 次、
  问询已顺延的单不会重投给旧目标、`unacked` 在 `collab_list` 单独一行可人工补投）、
  **S85**（闭环后追加：预览不写、非 claim.by/旁观者/未闭环拒绝、只追加结构化字段、
  state 与 receipt 不变、受保护发起方看到一次性只读提示、两条追加各提示一次、
  非法路径（`..`/绝对/越界/缺失/软链/非 md/自由文本）全部拒绝或整行不渲染、每单第 4 条拒绝、
  以及 `kind:reply`/`note` 仍无法 push 进受保护发起方）。
- S72 的 `staleClass` 边界用例改为显式传入时钟（原来 1ms 抖动会导致偶发失败）。
- 合计 **456 项 harness + 12 项只读默认**；`build` / `typecheck` / `check:skill` 通过。

## [0.1.5] - 2026-11-18

> **0.1.4 在 OpenCode CLI 2.3.x 上无法安装**（`No matching version found for @opencode/util@2.3.2`），
> 请直接使用 0.1.5；若已升级到 0.1.4 导致 `collab_*` 工具消失，把配置改回 `0.1.3` 并 `opencode reload` 即可恢复。

### Fixed

- `@opencode/plugin` 仅用于 `import type`，从 `dependencies` 移到 `devDependencies`：
  发布包不再在安装期解析 `@opencode/*` 运行依赖。

## [0.1.4] - 2026-11-18

> **升级顺序（重要）**：显式 `kind:"note"/"request"` 不再由正文触发状态迁移（R7）。混版本期间，
> 仍跑 ≤0.1.3 的会话其行为与 0.1.4 不一致；请把所有常驻会话升级到 0.1.4（见 docs/collab.md 「版本与重载」）。

### Fixed

- **遗留单永远无法闭环**（缺陷上报 `d_e4e7ae824f551d0f`，实例 `b_bdae848832cd51fb`）：
  0.1.1 及更早的接管请求让承接方发
  `collab_send {target:"<requester>", text:"[handoff] DONE <bid> <摘要>"}`，**不带 `kind`** →
  默认 `request` → 0.1.2 的限界 reply 白名单不适用 → 被 protect 护栏拒绝，3 次回执全部失败，
  而受保护发起方也不会自动触发 pull 提取。现在：
  - **R1 兼容遗留回执**：`canReplyToProtected` 在 `requestedKind = "request"` 时也放行，但必须
    ① 正文含 `[handoff]` 且其中的 `bid`（或入参 `bid`）等于该记录、② `record.from.sid === target`、
    ③ `record.claim.by === sender`、④ 记录未 `done`/`blocked`/`expired`；放行后仍按 `kind=reply`
    投递并强制 `queue`。`note`、显式 `kind:"request"`、`mode:"steer"` 一律 fail-closed。
  - **R2 可操作报错**：被 protect 拒绝、且命中「三条件 + 正文含 `[handoff] <bid>`」时，错误文案追加
    `提示：这是遗留回执，请加 kind:"reply" 重发（或让对端升级到 0.1.4+）：` 与可直接复制的
    `collab_send {… kind:"reply" …}` 命令。
- **正文嗅探误判面（R5–R7，安全评审核对后补）**：接管请求本身就含
  `[handoff] DONE <bid> <摘要>`，而准入与状态迁移共用一条宽松正则，引用模板即可关单。
  - **R5 行首锚定**：`HANDOFF_RECEIPT_RE` 改为 `/^[ \t]*\[handoff\][ \t]+(DONE|BLOCKED)[ \t]+(\S+)[ \t]*([^\n]*)/im`
    —— 正文中段的引用/讨论不再算回执，单独成行才算。
  - **R6 push 侧回声守卫**：`parseReceiptLine` 复用 pull 侧守卫——目标或摘要槽出现 `<bid>` /
    `<摘要>` / 任意 `<…>` 占位符不算；`DONE` 行自身含否定语（`未完成` / `无法完成` / `不会发` /
    `还没` / `not done yet` …）或计划语（`完成后我会` …）不算；只判命中行，不跨行拼接。
    （否定/计划守卫只作用于 `DONE`：`BLOCKED` 行本身就是否定答案，理由里的「无法完成」仍照常关单。）
  - **R7 显式意图优先**：入站消息**显式**声明 `kind=note|request` 时不再由正文触发状态迁移
    （`applyReceipt` 现在拿到入站 kind，只有 `kind` 缺省（legacy）或 `reply` 才允许）；
    `extractInbound` 记录 `kindExplicit`。出站限界白名单同样只在 `kind` 缺省或 `reply` 时生效。
  - **R8 可追溯**：记录 `receipt.source = "kind" | "body"`，triage 可区分「按 kind 回执」与
    「按正文识别的遗留回执」。

### Changed

- `collab_send` 描述补充遗留回执说明；放行时额外提示「遗留回执（0.1.1 及更早的命令不带 kind）
  已按 kind=reply 放行」。
- 既有回执用例（S28 / S30c / S36）的入站 `kind` 由 `note` 改为 `reply`：按 R7，`note` 不再迁移状态。

### Regression

- `test/handoff-harness.mjs` 新增 S81（13 项：无 kind 回执投递 + `state=done` 闭环 +
  `receipt.source=body` + note/显式 request/steer/普通 request/仅 bid/旁观者/错目标/错 bid/done 全拒 +
  报错含 `kind:"reply"` 命令）与 S82（17 项：中段引用、占位符、否定语、计划语不判定；`BLOCKED` 理由
  含「无法完成」仍关单；显式 note/request 不迁移；缺省 kind 与 `reply` 才迁移；行首正例；
  `receipt.source` 两种来源）。
  合计 **405 项 harness + 12 项只读默认**；`build` / `typecheck` / `check:skill` 通过。

## [0.1.3] - 2026-11-18

### Added

- **缺陷自上报（本次起支持）**：任何 `collab_*` 工具抛出**非参数校验类**异常（未捕获异常 / 内部不变量 /
  护栏与指令冲突 / 投递 5xx / 提取失败）时，插件把现场写到
  `~/.config/opencode/collab-reports/<signature>/<ts>.json` + 同名 `.md`（issue 草稿），
  并在配置了 `report.to` 时额外投一条 `note`（`queue`）给维护方会话。参数校验错误与正常业务拒绝
  （空 `text`、非法 `bid`、未知目标、`protect` 拦截、租约过期、等待超时）**不上报**。
- **证据白名单 + 脱敏（R2/R7）**：版本、工具、分类、错误名与消息（≤2KB）、stack 前 5 帧、短 id、
  工作区、记录状态快照、时间戳；**不含**正文全文、文件内容、token（`text` / `token` 输入与长 token
  形状的串替换为 `[redacted]`）。`COLLAB_REPORT_DIR` 可覆盖目录。
- **去重限流（R4）**：`signature = hash(version + tool + errorName + 归一化 message)`，
  同签名每 1 小时最多 1 条；`index.json` 以 `tmp + rename` 写入。
- **配置**：`collab.json` 新增 `report: { to?: "<alias|ses_…>", enabled?: boolean }`；
  目标命中 `protect`（含血缘）或未配置时只落盘。
- **`collab_report { note?, bid?, threadID?, confirm }`**：手工补一条现场（`confirm:false` 只预览），
  同签名 1 小时内幂等；不改变任何协作状态。
- **挂起监控（R6）**：`collab_list` 与 `context` 注入各输出一次
  `open-stale`（open >1h）/ `claimed-lapsed`（超租约）/ `acked-stale`（acked >2h），
  按 `(session, class, bid)` 去重（存储键 `collab/stale-seen/<sid>`，跨命令/重启共享）。
- **维护方消费端（R9）**：`scripts/collab-triage.mjs`（零依赖）——扫报告目录、按 signature 归并、
  生成/刷新 `docs/issues/bugs-collab-<sig>.md`、`triagedAt` 回写索引；`--dry-run` / `--since` /
  `--notify <alias|sid>`（经 `POST /api/session/{sid}/prompt`，需 `COLLAB_SERVER_URL`）；
  幂等 + `.triage.lock` 文件锁；cron 示例见 README（由 owner 决定是否安装）。
- **可发现性（R8）**：非校验类错误文案末尾追加 `collab_report` 入口；`collab_list` 末行固定入口；
  插件 `setup` 日志打印 `reportDir=` 与 `report.to` 是否配置；README / SKILL / `docs/collab.md` §11.8
  各有「遇到异常怎么办」；维护方会看到「未处理缺陷上报 N 条」（每会话一次）。

### Fixed（独立复核修复轮 F1–F4）

- **F1 `collab_wait` 漏报**：空闲等待的 `catch` 曾把宿主的任何失败都包成 `ValidationError`，
  于是「等待期宿主 5xx」（最像「卡住」的场景）既不落盘也无入口。现在只有**超时**保留为
  `ValidationError`（业务结果，不报）；`HTTP 5xx` → `delivery-5xx`，其它宿主异常 → `uncaught`，
  都照常上报，文案仍是可读的 `collab_wait 失败：…`。
- **F2 回执/ACCEPT 通知投递失败漏报**：`chain.notifyRequester` 的 `catch` 只返回
  `{delivered:false, reason}`；现在额外回传原始 `error`，`collab_accept` 的两个调用点用
  `reporter.reportNow({tool:'collab_accept', defect:'delivery-5xx', input:{bid}})` 旁路上报。
  返回给调用方的文案（`未通知发起方：…`）不变；受保护发起方/缺 sid 属预期，不上报。
- **F3 triage 缺目录误报并发**：报告目录不存在时 `open('wx')` 是 `ENOENT`（不是 `EEXIST`），
  旧逻辑打印「另一个 triage 正在运行」并空转。现在先 `mkdirSync(dir,{recursive:true})`，
  `ENOENT` 视为「目录缺失」重试一次；只有真正的 `EEXIST` 才算并发。
- **F4 上报 note 的 `fromSessionID` 不可回投**：投递 metadata 里的 `fromSessionID` 由短 id
  改为**完整 `ses_…`**（证据文件仍只存短 id，R2 不变），维护方可直接 `collab_send` 回投上报方。

### Changed

- 工具层所有「参数校验 / 正常业务拒绝」的抛出改为 `ValidationError`（旁路判定依据），
  错误文案不变；投递失败改抛 `DeliveryError`（文案前缀 `投递失败：`），分类为 `delivery-5xx`。
- `collab_list` 末尾新增固定上报入口行与（有积压时）未处理上报计数行。

### Regression

- `test/handoff-harness.mjs` 新增 S72–S80 共 65 项：异常→落盘一次 / 字段白名单 / 正文与 token 脱敏 /
  1h 限流 / 参数校验与护栏拒绝不上报 / `report.to` 收到一条 note / protected 只落盘 /
  `report.enabled:false` / `collab_report` 预览与幂等 / 三类挂起与跨命令去重 /
  triage 的 `--dry-run`、幂等、`--since`、`--notify`（含 protected 拒绝）。
  合计 **375 项 harness + 12 项只读默认**；`build` / `typecheck` / `check:skill` 通过。
- Harness 与只读默认用例现在都通过 `COLLAB_REPORT_DIR` / `COLLAB_CONFIG` 指向临时目录，
  不再读写真实 `~/.config/opencode/collab-*`。

## [0.1.2] - 2026-11-18

### Fixed

- **受保护发起方的回执死锁**（`docs/issues/bugs-protected-requester-receipt-undeliverable.md`，
  std-ui 提出，复核结论「部分成立」）：`scope=peer` 广播的发起方在 `protect` 名单内时，
  接管请求/`collab_accept` 仍要求承接方 `collab_send` 回执，而 `deliver()` 的血缘护栏对
  **所有** `kind` 拒绝投递到受保护目标——通知要求做一件被自己禁止的事，闭环只剩租约到期后的
  启发式提取。现在：
  - 广播创建时若发起方命中 `protectedAncestor`，记录写 `receiptMode:"pull"`；接管请求、
    `collab_accept`、`collab_broadcast` 结果与租约提醒改为「在本会话最后一条回复里写
    `[handoff] DONE|BLOCKED <bid> <摘要>`」，由发起方在租约到期后只读提取（`accept` 领取
    同样适用，不再只限 `spawn` 领取）。
  - **限界 reply**：`collab_send` / `collab_reply` 投递到受保护目标时，只有三条同时满足才放行
    ——`kind=reply`、目标是该 `bid` 的发起方（`record.from.sid`）、发送者是该单领取人
    （`record.claim.by`）；`bid` 取入参或正文里的 `b_…`。放行时强制 `queue` 并追加说明；
    `request` / `note` / `steer` 与其他来源仍 fail-closed，`BUILTIN_PROTECT` 名单不变。
  - 新增 `receiptMode` 字段（只增不改）；旧记录缺省视为 `push`，行为与文案不变。
  - **自动提取扩面（R7）**：租约到期后的只读提取不再限定 `claim.kind = spawn`，`accept` / `handoff`
    领取的单同样在**发起方**那次刷新里从承接方最后一条回答收口（仍只读最后一条、仍只有发起方能触发、
    受保护承接方不读）；结论词表补「回执被硬拒 / 无法投递 / 改回写提案 / 已自愈 / 无需改动」→ `blocked`，
    `done` 判定不变。此前这类单没有推送回执就只能一直挂着。
  - **`acked` 静默收口（R8）**：`acked` 没有租约路径，回执丢失时会永远停在 `acked`。现在静默超过
    `ACKED_EXTRACT_MS`（2h）后，发起方的刷新按同一套规则只读提取（仍只读最后一条、仍只有发起方能触发、
    受保护承接方不读）；判不出结论时**状态不变**（不降级、不 `attempts++`），只写 `staleNoticedAt`，
    每个窗口最多读一次。`collab_list` 对这类单额外标「静默=Nh 可自动提取」。
  - 回归：`test/handoff-harness.mjs` 新增 S69 共 23 项（pull 文案 / 字段落盘 / pull 提取闭环 /
    reply 白名单正反例 / 提醒文案）、S70 共 6 项（accept/handoff 收口 / 无结论走原顺延 /
    受保护承接方不读不闭环 / 旁观者不闭环）与 S71 共 6 项（acked 2h+ 收口 / 无结论保持不变且
    每窗口只读一次 / 1h 不读 / 旁观者不读 / protected 不读）。
  - 复核收尾：限界 reply 对**已闭环**（`done`/`blocked`/`expired`）的单不再放行；`acked` 提取要求
    `claim.at > 0`（缺失时 `since=0` 会把很久以前的回答当结论）；回归 +3 项（共 310）。

## [0.1.1] - 2026-11-17

- 包可见性改为 public（`publishConfig.access`）
- 新增 `skills/collab/SKILL.md`（随包分发）与 CI frontmatter 校验

## [0.1.0] - 2026-11-17

首个版本：`@inf-studio/collab` 由仓库内单文件插件 `.opencode/plugins/collab.js`
迁移为独立 TS 包。工具签名、文案、状态机、存储键与 `bid` 算法保持不变。

### Added

- 十个原生工具：`collab_list` / `collab_inbox` / `collab_wait` / `collab_send` /
  `collab_reply` / `collab_handoff` / `collab_broadcast` / `collab_accept` /
  `collab_grant` / `collab_promote`。
- `context` hook：未读消息与未闭环交接各注入一次（去重，≤ `maxInject` 条）。
- 跨工作区交接链路：确定性打分（0–100 + `why`）、原子领取（`<bid>.lock`）、
  5 分钟问询租约与顺延、`DECLINE <bid>`、租约到期的只读自动闭环。
- 会话级权限补丁（`collab_grant`）与 agent 切换（`collab_promote`），共用一份
  `collab-grants/<sid>.json` 台账（两半互不覆盖，`revoke` / `revert` 各清一半）。
- 模块结构：`src/core`（storage / claim / score / verdict / lineage / grants）、
  `src/tools`、`src/hooks`、`src/config.ts`、`src/index.ts`。
- `test/handoff-harness.mjs`（279 项：单文件版的 274 项 + S68）、
  `test/readonly-default.mjs`（12 项只读默认/护栏）与
  `scripts/parity-single-file.mjs`（16 项双轨对比：十个工具的契约 + 五个预览输出逐字一致；
  单文件版退役后自动跳过）。

### Changed

- 插件 `options` 新增 `allowWrite`（默认 `false`）：新装包默认**只读**，不修改任何
  会话的 permissions / agent；消息、回执、收发、打分全部可用。单文件版无此开关
  （其行为等价于 `allowWrite:true`）。

### Fixed

- `collab_grant` 预览在台账**只有 promote 半段**（有 `agentBefore`、无 permissions
  快照）时崩溃：`TypeError: … reading 'join'`。现在按「无授权记录」报告，并说明
  确认授权时会补写 grant 半段、两半共存（回归用例 S68）。

### Notes

- 运行时零第三方依赖；`@opencode/plugin` 由宿主提供，`@opencode/client` 仅 `import type`。
- 存储格式与单文件版一致（`collab/*` 键、`~/.config/opencode/collab-broadcast/`、
  `collab-grants/`），切换加载方式无需迁移数据。
