# Design — 侧栏一键归档已完成子会话 + 未归属交接可操作/归档

## 1. 边界

- **核心写路径复用 `archiveAction`**（`src/core/actions.ts`）：不新增可改交接生命周期的写操作；只扩展现有 `collab.state.archive` 的可选输入 `handoff?: boolean`，走 `mergeArchive(bid, archivedAt)` 记录级归档/恢复，不触碰 host session，不改 `state/claim/receipt/title`。
- **RPC 名称保持不变**：`CollabState.methods` 仍为 `snapshot,escalate,freeze,unfreeze,archive`（`test/snapshot-shape.mjs` 断言）；仅在 `archive.input` 增加可选 `handoff: bool` 字段（仍无 path/command/shell）。
- **GUI**：`gui/lib/panel.js` 负责候选计算与行渲染；`gui/lib/actions.js` 负责所有写操作的确认/两击回退/busy/toast/刷新；`gui/lib/interact.js` 补通用复制文本（或 `copyBid`）复用现有 `System.CopyText` 与 toast；`gui/init.js` 把 side 入口所需动作回调/版本接到 `panelDeps.slots`。
- **不改**关系图/TUI/server 工具/snapshot RPC 必填字段；不删除会话或广播记录；不新增定时器/轮询（成功后仍只调用现有 `store.load()`）。

## 1.5 受保护标记（只读派生，预过滤）

- `SnapshotSource` 增加可选 `protect?(): string[]`（缺省 = 不派生 protected，旧测试/旧服务端形状不变）；`src/index.ts` 的 snapshotter source 传 `protect: () => readConfig().protect`（config 已合并 `BUILTIN_PROTECT` + 用户 protect）。
- `buildSnapshot` 复用已有 listed parent map（同 frozen 的算法）对每个 session 沿 `parent` 祖先链（cycle-safe、`MAX_LINEAGE_DEPTH`）检查是否命中 `protectedIDs`；命中则 `toSession` 输出 `protected: true`（无命中不写该键，保持旧 JSON 形状）。不额外调用 host session.get，不写任何文件。
- `src/rpc.ts` `SnapshotSession` 接口增加 `protected?: boolean`；output schema sessions items `properties.protected: bool`（optional，不加入 required）。
- GUI：`sessionBadges` 在 `session.protected` 时显示 `[protected]`（help `panel.badgeProtected`，颜色 danger/subtle）；候选过滤条件加 `!session.protected`；`actions.js buildRow` 对 `session.protected` 的 `archive` 按钮设置 `disabled: true` + help `action.protected`（RPC `run('archive',...)` 也防御性拒绝发送，即使被直接调用），其余 escalate/freeze/unfreeze 不变；服务端 `archiveAction` 硬拒绝保留（最后防线，不绕过 BUILTIN_PROTECT）。
- 测试：`test/snapshot-shape.mjs` 增加 protect 名单派生 protected（含后代继承、邻接非保护、无 protect source 时形状不变、schema optional）；`test/board-shape.mjs` 断言 `BoardSession.protected?` 透传且无 protected 不写键；`test/gui-psycho-panel.mjs` 候选排除 protected、badge；`test/gui-psycho-p4.mjs` protected session 归档按钮 disabled 且不发 RPC。

## 2. 记录级归档（未归属交接）

### 2.1 Core / RPC

- `ArchiveInput` 增加 `handoff?: boolean`（默认 false）：
  - `handoff === true` 时：要求 `bid` 合法（`isValidBid`）且 `readBroadcast(bid)` 存在；否则 `throw invalid(...)`（RPC 层转 `ActionReceipt.ok=false` + detail，不崩）。
  - 归档：`mergeArchive(bid, Date.now())`；恢复（`restore:true`）：`mergeArchive(bid, null)`；若记录在 await/竞争中消失，返回可读失败/幂等说明。
  - 幂等：已带 `archivedAt` 再归档 / 已无 `archivedAt` 再恢复不重复写或返回幂等 detail；仍返回 `ActionResult { action: restore?'restore':'archive', target: bid, ok, detail, content }`。
  - 不调用 `ctx.session.get` / `archiveSession` / 受保护会话检查（不触碰任何会话）；不改 `state/claim/receipt/archived` 语义；`content` 明确「仅归档交接记录，不改 state/claim/receipt，不改会话」。
- `src/rpc.ts`：`CollabState.methods.archive.input` 加 `handoff: bool`（optional；`obj(...)` required 不含它）。
- `src/index.ts`：`runAction('archive', input)` 传 `handoff: input?.handoff === true` 给 `archiveAction`；`target` 已支持 `b_…`（`isBid` 分支转 `bid`）；audit 仍按现有 `appendAudit` 记录 action='archive' target=bid（成功/失败都记录）。
- `test/snapshot-shape.mjs`：更新 archive 输入白名单断言可包含 `handoff`（保持禁止 path/command/shell）；如有 core action 测试（`test/gate.mjs`/handoff-harness），追加记录级归档/恢复只改 `archivedAt`、不改 state/claim/receipt、缺 bid/不存在拒绝、idempotent、RPC receipt 断言。

### 2.2 GUI 行与状态（`panel.js` / `actions.js`）

- `sidebarRows`：把 `orphans.handoffs` 按 `Boolean(handoff.archived)` 拆为：
  - **开放未归属**：维持标题 `panel.orphanHandoffs(count)`（只计 `!archived`），行 key 保持 `orphan-handoff:${bid}`（稳定行），version 纳入 `expanded` 状态、动作状态（busy/armed/actionsEnabled/locale）和既有 `handoffVersionParts`。
  - **已归档未归属**：仅当有 `archived` 项时出现折叠段 `orphan:archived-handoffs-toggle`（状态 key `orphan-archived-handoffs`，默认折叠，复用 `state.expanded`），标题新 key `panel.orphanArchivedHandoffs`（如 `Archived hand-offs ({{count}}) · unclaimed` / `已归档交接（{{count}}）· 未归属`）；展开后行 key `orphan-archived-handoff:${bid}`。
  - 归档成功/恢复成功后 `store.load()` 刷新，记录 `archived` 标志变化使行在开放/已归档段间移动、计数更新；2 s 轮询无变化 key/version 稳定。
- 行组件（新 `orphanHandoffRow` 或扩展 `handoffRow` 支持交互）：
  - 外层 `ui.box` `role:'button'` `onPress` 切换 `state.expanded` key `orphan-handoff:${bid}`（展开详情）或 `orphan-handoff:${bid}` 共用；`help` 保持 bid；折叠摘要保留 bid/state/flags/age/title（保持既有文本断言可用），新增 `▸/▾` 指示。
  - 展开后显示补充行：`from` / `claimBy` / `workspace`（缺失显示 `-`，i18n 可复用字段标签或简单文本）与按钮：
    - 复制 bid：`interact.copyText(...)`（或扩展 copySid 支持 toast 文案参数；新增 i18n `row.copyBidHint` / `row.copiedBid`）；
    - 开放行：`归档` 按钮 key `orphan-handoff-archive:${bid}`；已归档行：`恢复` 按钮 key `orphan-handoff-restore:${bid}`；`actions:false` 时隐藏写按钮（保留复制/展开）。
- 写操作（`actions.js` 扩展 createActionState）：
  - 新增 `runHandoffArchive(bid, restore)`：复用 `prepare` 的 Dialog.ConfirmAsync/无 Dialog 两击 armed 回退（arm key 以 `(id:'archiveHandoff'|'restoreHandoff', target:bid)` 区分，切换选择/目标不串台）；`busy` 期间禁用重入；调用 `storeModule.performAction(ctx, 'archive', { target: bid, handoff: true, restore, session: actor? })`；toast 成功/失败含 detail；成功 `store.load()`；emit 刷新行。
  - 新增 `handoffVersion()`/`sideVersion()` 之类版本指纹，纳入 `armed/busy/actionsEnabled/locale`，`init.js` 把它接进 panel 行 version（或在 `panelDeps.slots` 暴露 `sidebarVersion`），确保按下/armed/busy/完成后按钮文字与 disabled 状态更新，而不让无关行重建。

## 2.5 受保护预过滤与单会话禁用

- （见 §1.5）protected 会话不进入任何批量候选（父详情/工作区/全局），不进入确认名单，不调用 archive RPC；单会话详情动作行对 protected 的 archive 按钮 disabled 且有说明，`actions:false` 逻辑不变；保留 `archiveAction` 服务端硬拒绝作为绕过防线。
- 实现需将 `protected` 透传到 `BoardSession`（`src/core/board.ts` `toBoard` 仅在 `session.protected` true 时写入），这样 `panel.js` 从 board 即可做候选过滤与 badge，无 parent 时旧 board JSON 形状不变。

## 3. 一键归档已完成子会话

### 3.1 候选计算（`panel.js` 纯函数，导出可测）

- 输入 board + current `routedId`：
  - 遍历每个 workspace 的 `sessions`（active only；`archived` 已在 group.archived）。
  - **子会话**：`session.parent` 非空（同 workspace 内 parent 关系用于计算后代；parent 缺失/跨工作区仍按 `parent` 非空计为子会话候选，只要其余条件满足）。
  - **已完成**：`!session.archived && !session.busy && session.sid !== current && session.handoffs.length === 0 && session.locks.length === 0 && session.queue.length === 0`（`handoffs` 为 board 已归属的未决交接，`locks` 为持有/排队锁，`queue` 为当前请求方 queue）。
  - 受保护会话由 snapshot 的可选 `protected` 标记（§1.5）预过滤：候选直接排除，不进入确认名单/不调用 RPC；服务端 `archiveAction` 硬拒绝仍保留作为绕过防线，其他非保护失败仍计入失败不中断。
- 三个范围的候选：
  - 工作区：该 group 所有满足条件且 `parent` 非空的 session；
  - 全局：所有 workspace 的并集（按 workspace/sid 稳定排序）；
  - 父会话详情：以选中 session 为根，仅沿同 workspace active 的 `parent` 关系收集**所有层级后代**（环保护），再过滤满足条件者；不包含 root 自己（即使 root 是 child/busy/idle 也不归档 root）。
- 稳定排序（workspace 顺序 + sid.localeCompare）保证确认名单与批量执行顺序确定。

### 3.2 入口与渲染

- 工作区标题行（`workspaceRowNode`）：当该 workspace 候选数 N>0 时渲染小按钮 key `workspace-archive-children:${workspace}`，文案 `t('action.archiveChildrenCount',{count:N})`（如 `Archive finished children (N)` / `归档已完成子会话 (N)`），`size:'small'`, `variant:'neutral'`，disabled 当批量 busy，`help` 说明判定；`workspace` row version 纳入候选数、busy/armed 状态与 locale。
- 全局入口：侧栏顶部（或 sidebar 列首，在 `ui.each` 之外/内保持稳定）在全局候选数 N>0 时渲染按钮 key `archive-all-children`，文案 `t('action.archiveAllChildrenCount',{count:N})`（如 `Archive all finished children (N)` / `归档全部已完成子会话 (N)`），同样受 busy/actionsEnabled 控制。
- 父会话详情动作行（`actions.js` buildRow）：若 `session` 有候选后代 N>0（需传 root 候选数/名单进 `actionState` 或由 panel 计算并通过 slots 提供；推荐 panel 计算候选传入 `deps.slots.actions` entry 或 `actionState` 读取 `deps.boardInfo`），在四动作后追加按钮 key `action:archive-children`（文案 `t('action.archiveChildrenCount',{count:N})`）；无候选不渲染，既有四动作顺序/文案/测试不回归。
- `actions:false`（`data.actions === false`）隐藏所有批量归档按钮（仍保留展开/复制等只读交互）。
- 窄屏（sidebar 隐藏时）不渲染侧栏按钮；详情内父会话按钮仍可用。

### 3.3 批量执行（`actions.js`）

- 新增 `runArchiveChildren(sids, { scopeKey, scopeLabel })`：
  - 空名单直接 return；`prepare` 确认：Dialog 可用时 `ConfirmAsync({ title: t('action.archiveChildrenConfirm',{count}), body: 列表摘要(前若干标题 + "…"), confirmLabel: t('action.archive') , destructive:true })`；无 Dialog 时沿用两击 armed 回退（arm key = `('archiveChildren', scopeKey)`）；取消 0 写入。
  - 执行时设置 busy='archive-children'（emit 禁用所有批量按钮/防重入）；顺序逐个 `performAction('archive', { target: sid, session: actor })`；捕获每条异常/ok:false 计入失败（保留第一条 detail）；不因单条失败中断。
  - 全部结束：toast 汇总（全部成功/部分失败/全部失败，标题与 description 含成功数、失败数与失败 detail）；若有成功调用一次 `store.load()`；finally 清 busy/armed、emit。
  - 目标是确认时捕获的 SID 列表，不在确认期间重新计算；store 轮询变化不改变已确认批次。

## 4. i18n / 版本 / 测试

- `gui/locales/en.json` / `zh.json` 同步新增所有键（列表：`action.archiveChildren*` 确认/文案/完成/失败、`panel.orphanArchivedHandoffs`、`panel.handoffFrom`/`handoffClaimBy` 或等价字段标签、`row.copyBidHint`/`row.copiedBid` 等），key 集合完全一致（当前 109，新增后保持相等）；`docs/collab.md` 更新 i18n 计数。
- 不 bump 版本（保持 `0.11.1`），`CHANGELOG.md` 可在 `[Unreleased]` 追加本次变更；发布版本由主会话验收后决定。`README.md`/`docs/collab.md`/`.trellis/spec/frontend/opencode-plugin-ui.md` 同步新行为与契约。
- 测试：
  - `test/snapshot-shape.mjs`：`archive.input` 含可选 `handoff`、白名单/方法列表不变；`board`/snapshot archived handoff 保持；
  - 核心 `archiveAction` 记录级分支（可在现有相关套件或新断言中）覆盖只改 archivedAt、恢复、拒绝非法/缺失 bid、幂等、不改 state/claim/receipt；
  - `test/gui-psycho-panel.mjs`：orphan 交接展开/收起/详情字段/复制/归档按钮、已归档折叠段默认折叠+展开+恢复、actions:false 隐藏写按钮；候选过滤（busy/archived/current/handoff/locks/queue/多层后代/跨工作区 parent）、工作区/全局/父详情按钮条件与计数、稳定行；
  - `test/gui-psycho-p4.mjs`：记录级归档 RPC 参数 `{target:bid, handoff:true}` 与恢复、Dialog 确认/取消、无 Dialog 两击回退/切 scope 不串台、批量混合成功/失败汇总 toast、失败不中断、仅刷新一次、busy 禁用/防重入、actions:false 无按钮无 RPC；
  - 其他既有套件回归。

## 5. 风险 / 兼容 / 回滚

- 风险：RPC archive 语义扩展需确保默认 `handoff` 缺省走原会话归档路径完全不变；`actions.js` busy/armed 状态扩展不能影响现有四动作 arm key（按原 `(id,sid)`）；sidebar 行 version 新增动作状态不可破坏稳定行（无交互/无变化时指纹不变）；批量确认期间 store 轮询可能改变候选，必须使用捕获名单；protected 派生依赖 listed parent map + protect 名单（与 frozen lineage 同边界），无法解析的外部祖先需由服务端硬拒绝兜底。
- 兼容：旧服务端无 `handoff` 字段时 GUI 记录级归档会收到 ok:false/toast，其余功能正常；旧快照 archived handoff 仍可显示在已归档折叠段。
- 回滚：改动集中在 `src/core/actions.ts`、`src/rpc.ts`、`src/index.ts`、`gui/lib/{panel,actions,interact}.js`、`gui/init.js`、locales/tests/docs/spec；`gui/lib/core.js` 仅由 build 重建（若有 core 改动）；按显式文件清单 restore，不涉及数据迁移。
