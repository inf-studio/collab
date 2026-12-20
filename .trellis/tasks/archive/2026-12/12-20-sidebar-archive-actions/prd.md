# 侧栏一键归档已完成子会话 + 未归属交接可操作/归档

## Goal

Desktop GUI 协作侧栏补齐两块归档/操作能力：
1. **一键归档已完成子会话**：父会话详情与工作区/全局入口可批量归档符合条件的已完成子会话（可恢复、不删会话、受保护会话预过滤不参与，服务端硬拒绝保留）。
2. **未归属交接可点击/可操作/可归档**：侧栏「未闭环交接 · 未归属」行可展开/复制 bid 并做记录级归档（只写 `archivedAt`，不改 state/claim/receipt、不碰会话，可恢复/查看）。

## Background / Confirmed facts

- 侧栏会话行点击选中（窄屏进详情）；单会话动作行在 `gui/lib/actions.js`：`escalate / freeze / unfreeze / archive`，确认用 Dialog.ConfirmAsync（无 Dialog 两击 armed 回退），成功 toast + `store.load()` 刷新，RPC `collab.state.*` → `src/core/actions.ts`。
- `archiveAction`（`src/core/actions.ts`）目前只归档**会话**（`session` 或 spawn 的 `bid` 对应会话），并只给 record 写 `archivedAt`；对无 spawn 会话的 orphan handoff，`bid` 归档被拒绝（"不是本插件拉起的会话"）。`mergeArchive(bid, archivedAt)` 已存在，只改 `archivedAt`，保留 state/claim/receipt。
- `snapshot.handoffs` 只返回未终态交接（`done/blocked/expired` 不返回）；`toHandoff` 已带 `archived: !!archivedAt` 及 `from/claimBy/workspace/title/state/ageMs/priority/freeze`。`boardOrphans`（`src/core/board.ts`）把 `from/claimBy` 不在当前 board 会话集合的未终态 handoff 归入「未归属」。
- `gui/lib/panel.js` 的「未归属」锁/交接/队列行是纯展示行（`lockRow`/`handoffRow`/`queueRow` 无 onPress/按钮）；`sidebarRows` 是单 `ui.each` 扁平稳定行列表；`state.expanded` 已用于树/归档折叠并跨轮询保留。
- `board.buildBoard` 已透传 `BoardSession.parent`（0.11.1）；`SnapshotSession/BoardSession` 无“已完成”字段；会话有 `busy/archived/parent/handoffs/locks/queue/frozen`。
- `CollabState`（`src/rpc.ts`）methods 固定 `snapshot,escalate,freeze,unfreeze,archive`（`test/snapshot-shape.mjs` 断言名称序列）；action input 白名单禁止 path/command/shell。
- 全量测试：19 套；GUI 相关 `test/gui-psycho.mjs` 74、`test/gui-psycho-panel.mjs` 154、`test/gui-psycho-p4.mjs` 89；RPC/board 相关 `test/snapshot-shape.mjs` 69、`test/board-shape.mjs` 21。

## Requirements

- R1（未归属交接行交互）：
  - R1.1 「未归属交接」行可点击展开/收起详情，显示 `bid`、`state`、`priority/archived/freeze`、age、title、`from`、`claimBy`、`workspace`（缺失给占位），并可复制 `bid`。
  - R1.2 提供记录级「归档」操作（确认后经服务端写该 handoff 记录 `archivedAt`，不改 `state/claim/receipt`，不调用 session archive、不删记录/会话）；归档后可恢复（清 `archivedAt`）。
  - R1.3 归档后的 unclaimed handoff 从「未闭环交接 · 未归属」开放列表隐藏并计数；在独立折叠段「已归档交接 (N) · 未归属」（默认折叠）中可查看/展开/复制/恢复。
  - R1.4 受保护限制与只读安全：RPC/核心不新增写 session 的路径；`actions:false` 时隐藏归档/恢复写按钮（仍可展开/复制）；失败/取消有可读 toast、不刷新/不静默吞错。
- R1.5（用户 2026-12-20 补充）：受保护会话（`protected`）不参与任何批量归档目标；单会话动作行对受保护会话禁用归档按钮/不发 RPC（tooltip 说明），并可在会话行显示 `[protected]` 徽标；服务端硬拒绝继续保留作为最后防线。
- R2（一键归档已完成子会话）：
  - R2.1 判定：子会话满足 `parent` 存在（任意深度后代）、未归档、非 `busy`、非当前路由/详情选中的当前会话、**非受保护（`!session.protected`）**、无未决交接引用（`session.handoffs.length===0`）、无锁占用/排队（`session.locks.length===0`）、无 queue 项（`session.queue.length===0`）；受保护会话在候选阶段直接排除，不进入确认名单、不计失败、不显示失败 toast。服务端 `archiveAction` 硬拒绝仍保留作为最后防线。
  - R2.2 两个入口：
    - 每个工作区标题行右侧按钮「归档已完成子会话 (N)」——归档该工作区全部符合 R2.1 的子会话；
    - 面板侧栏全局按钮「归档全部已完成子会话 (N)」——归档所有工作区全部符合 R2.1 的子会话；
    - 选中父会话详情动作行新增「归档已完成子会话 (N)」——归档该会话全部层级后代中符合 R2.1 的子会话。
    - 无符合条件目标时不显示对应按钮；窄屏/宽屏/中英文均正常。
  - R2.3 点击先确认（Dialog.ConfirmAsync 列出数量与目标摘要；无 Dialog 时沿用两击 armed 回退，按入口 scopeKey 隔离）；确认后逐条调用 `collab.state.archive`，失败不中断，汇总成功/失败数量与失败原因 toast；有成功时刷新 snapshot store（不新增轮询/定时器）；归档可恢复，不删除会话。
  - R2.4 稳定行：候选数量/按钮状态/确认态变化只重建受影响行；2 s 轮询无变化时 key/version 稳定；i18n 文案中英文对齐。
- R3（契约与兼容）：
  - 复用 `collab.state.archive` 增加可选输入 `handoff?: boolean`（记录级归档/恢复分支），**不新增 methods 名称**，保持 `snapshot,escalate,freeze,unfreeze,archive` 顺序与白名单约束；`handoff:true` 必须有合法 `bid`，记录不存在给可读拒绝；返回原 `ActionReceipt` 形状。
  - Snapshot 可选 `protected?: boolean`（服务端只读派生：protect 名单 + `parent` 祖先链；`SnapshotSource.protect?()` 可选，缺省不写该键保持旧形状；RPC output schema 声明可选 `protected` 而不加入 required）；候选过滤只信该快照标记，不新增写路径。
  - 不改 server 工具/关系图/TUI/旧 GUI；不改 snapshot 既有字段必填性；不删除会话；`gui/lib/core.js` 由构建重建并过 parity。
- R4（测试/文档）：核心记录级归档、RPC schema、GUI 展开/复制/归档/恢复/折叠/批量候选过滤/确认/回退/部分失败/刷新/稳定行/i18n 均有可证伪测试；更新 spec/README/docs/CHANGELOG（`[Unreleased]`，版本 bump/发布由主会话验收后决定）。

## Acceptance Criteria

- A1：截图同类 orphan `acked` 交接行可点击展开显示 from/claimBy/state/age/title，复制 bid 成功；点「归档」确认后调用 `collab.state.archive { target: bid, handoff: true }`，record 只新增 `archivedAt`，state/claim/receipt 不变；开放未归属列表少一行、计数更新；「已归档交接」折叠段出现该行，可恢复回开放列表。
- A2：`actions:false` 时不显示归档/恢复按钮且不发写 RPC；取消确认/无 Dialog 首次点击不写；无 Dialog 第二次点击才执行；失败 toast 保留原因不刷新成功态。
- A3：给定树 root → child(idle) → grandchild(idle) + busy child + child with open handoff + child with lock + current routed child + archived child + **protected child（含受保护后代会标记 protected）**：父详情按钮 N 只计入 idle 且无交接/锁/queue/非当前且非受保护的后代；工作区按钮只统计该工作区；全局按钮统计全部工作区；受保护会话不出现在确认名单/不发起 RPC；点击确认后逐个 archive（含服务端其他拒绝继续下一个），成功刷新一次，结果 toast 汇总。
- A4：批量归档后子会话进入对应工作区「已归档」折叠组，树不再显示（原树默认折叠规则不回归）；无候选时不渲染任何归档子会话按钮；受保护会话被候选过滤（不出现在确认列表，不弹失败 toast），单会话归档按钮禁用且无 RPC；服务端硬拒绝仍覆盖绕过场景。
- A5：RPC 契约测试通过（methods 名称不变、archive input 含可选 handoff、白名单仍过）；`pnpm test` 19 套全绿、`pnpm typecheck`、`npx tsc --noEmit -p gui`、`node scripts/check-skill.mjs`、`git diff --check` 通过；`gui/lib/core.js` parity 通过；独立复核 PASS。

## Non-goals / Out of scope

- 不改锁行/队列行的点击/操作语义（仅交接行落地本次 R1）。
- 不做“强制关闭/改握手指状态（state→done/blocked/expired）”，不删广播记录/会话；不新增定时清理。
- 不改关系图、TUI、server 原生工具输入（`collab_archive` 可不暴露 `handoff` 选项，RPC 字段供 GUI；若实现自然扩展需保持默认行为兼容）。
- 不做跨工作区子会话批量归档范围之外的新筛选器/排序 UI。
- 不在此任务 bump 版本/tag/发布（先实现复核，发布节奏另行确认）。

## Resolved decisions

- Q1（用户 2026-12-20）：未归属交接采用 **可展开/复制 + 记录级归档**（写 `archivedAt`，不改 state/claim/receipt；隐藏开放列表、在已归档折叠段可查看/恢复）。
- Q2（用户 2026-12-20）：一键归档已完成子会话的判定：idle、未归档、非当前路由会话、无未决交接引用、无锁占用/排队/queue（受保护过滤细节由 Q4 更新）。
- Q3（用户 2026-12-20）：入口 **两者都提供**：每个工作区标题按钮（仅该工作区）+ 侧栏全局按钮（全部工作区）+ 选中父会话详情动作按钮（该父的全部后代）。
- Q4（用户 2026-12-20，截图反馈受保护会话拒绝 toast）：**批量归档预过滤受保护会话**——snapshot 增加只读 `protected` 标记，候选/确认名单直接排除受保护会话（不弹失败 toast）；单会话归档对 protected 禁用；不绕过 `BUILTIN_PROTECT`，服务端拒绝保留。
- Q5（用户 2026-12-20，截图指「+」菜单「打开协作面板」并批注“改名协作”）：中文 `panel.open` / `command.open` 文案改为「协作」（英文保持原样）。
- Q6（用户 2026-12-20，截图红框「+」菜单缺失协作项并标注“+ 协作入口”）：`AddMenuItem('session.panel')` 不再用 `opened` 让宿主隐藏入口，任何面板状态下「+」菜单都常驻「协作」入口，点击打开/聚焦现有协作面板（不 toggle 关闭、不加新标签页）。

## 追加需求（2026-12-20 第二轮，用户确认 Q7/Q8）

- Q7（用户 2026-12-20）：**移除两项内置保护**——清空 `BUILTIN_PROTECT`（同时移除 `ses_e1eb91cebffeTv1467ubJLKebk` schema 线与 `ses_e23a4a23fffe4c4m7UQFR8dUL3` 长驻主线）；以后保护名单完全由 `collab.json` 的 `protect` + 侧栏 UI 管理，任何会话（含上述两项）都可被保护/解除保护；同步 `scripts/collab-triage.mjs` 镜像、测试与文档。
- Q8（用户 2026-12-20）：**侧栏新增 保护/解除保护 操作按钮**：
  - 入口两处：① 选中会话详情动作行（现有四动作旁）显示「保护」/「解除保护」；② 每个会话行显示小按钮「保护」/「解除保护」。
  - 数据：读写 `~/.config/opencode/collab.json` 的 `protect` 数组（保留其他字段，原子写入）；新增 RPC 动作 `collab.state.protect` / `collab.state.unprotect`（ActionReceipt 形状不变，写审计行），成功后刷新快照；配置 mtime 缓存使保护立即生效。
  - 确认/降级：沿用 Dialog.ConfirmAsync 确认与无 Dialog 两击 armed 回退；`actions:false` 隐藏保护/解除保护按钮；busy 防重入。
  - 直接列名（config protect 中）→「解除保护」可点；仅因父会话 lineage 继承或 options.protect 提供的受保护 →「解除保护」禁用并给 help 说明（继承自父会话/由 options 提供，不能在侧栏解除）；未保护 →「保护」。解除操作只从 collab.json 移除 sid；若仍被 options/祖先保护则服务端可读拒绝且不写。
  - 受保护会话仍显示 `[protected]` 徽标；解除保护后下一次快照刷新 `[protected]` 消失、归档按钮恢复可用。
  - 快照新增可选只读 `protectedDirect?: boolean`（直接在 config protect 列名，用于判定按钮可编辑性 / 行 version 稳定）；`SnapshotSession/BoardSession/RPC schema` 可选不加入 required。
