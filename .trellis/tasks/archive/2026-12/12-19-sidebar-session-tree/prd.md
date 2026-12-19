# 协作侧边看板会话树（按 parent 嵌套）

## Goal

Desktop GUI 协作侧边看板（`gui/lib/panel.js` 的 sidebar）当前把每个工作区的会话平铺列出，子会话与父会话混排，用户看不出谁是谁的子会话（截图：mcp 工作区下 `实现 Design IR V0+V2 基座` 与 `复核 e2e vitest 化改动` / `e2e vitest 化（4 个脚本）` 平铺）。改为按 `parent` 关系将同一工作区的会话组织成树：主会话在顶层，子会话缩进挂在父会话下，同时保留现有归档分组、选择/跳转、稳定行/轮询语义与中英文文案。

## Background / Confirmed facts

- `SnapshotSession.parent?: string` 已在 `src/rpc.ts` / `src/core/snapshot.ts` 提供（host `parentID`/`parentId` 透传）。
- `src/core/board.ts` 的 `buildBoard` 目前没有把 `parent` 透传到 `BoardSession`；sidebar 在 `gui/lib/panel.js:746` 直接遍历 `group.sessions` 平铺渲染；`group.sessions` 的排序是 `busy` 优先、再按 `sid.localeCompare`。
- sidebar 是一个扁平 `ui.each(rows, key, version, build)` 列表（`gui/lib/panel.js:723-790`），key 形如 `workspace:<dir>`、`session:<sid>`、`archived-toggle:<dir>`、`orphan-*`；稳定行版本只含该行渲染字段；2 s 轮询替换 snapshot 不重建未变化行。
- 归档会话在 `group.archived` 里由 `archived-toggle:<workspace>` 折叠组统一渲染；`group.counts` 包含 sessions/locks/handoffs/archived。
- `gui/lib/panel.js` 已有 `state.expanded`（Set<string>）用于归档折叠，可复用为节点折叠状态；state 跨轮询保留。
- `src/core/graph.ts` 已有 `parent → sid` 的 `subagent` 边（关系图已能表达父子关系），TUI 面板是独立文本视图（`src/tui.tsx`），本次不作为必须改造范围。
- 现有测试基线：`test/gui-psycho-panel.mjs` 已有一条 `ses_child`（`parent: 'ses_alpha'`）用于会话行/关系测试，但 sidebar 断言目前期望平铺单列表 keys；`test/*` 全量门禁由 `pnpm test` 执行。

## Requirements

- R1：每个工作区内的 active 会话按 `parent` 关系组织为树；根（无 parent、parent 不在同工作区 active 集合、或成环保护回退）在顶层；子会话递归缩进挂在父会话下，带可见层级缩进。
- R2：树节点支持折叠/展开（复用 `state.expanded`），**默认折叠**：父会话显示一行并带折叠指示与子会话数量（如 `▸ 3`）；点击展开后递归显示子会话，点击收起；**当前路由会话/已选中会话的祖先链自动展开**（首次打开、切换会话、点击选中时），用户手动收起后保持收起直到下次选择/路由变化；折叠状态跨 2 s 轮询保留，不因新 snapshot 重置；选中/当前会话/归档/详情联动不变。
- R3：同一工作区内的排序保持确定性：根按既有 busy 优先 + sid；子会话按同样规则排序并紧跟父会话；不得因轮询抖动重排。
- R4：归档会话仍留在 `已归档` 折叠组内（按 workspace 分组，不改变现有 archived 行为）；跨工作区/父会话缺失的会话作为该工作区根会话显示，不跨工作区嵌套。
- R5：稳定行/轮询语义保持：每个 workspace/tree 节点/归档/孤儿行仍有唯一稳定 key 和只覆盖自身渲染字段的 version；2 s 轮询无字段变化时 key/version 不变。
- R6：中英文 locale 文案同步新增折叠/展开/子会话数量等必要 key（若 UI 需要），key 数对齐；无硬编码中文/英文。
- R7：文档/测试同步：`test/gui-psycho-panel.mjs` / 可能的 `test/snapshot-shape.mjs` / spec/README/CHANGELOG（按仓库发布流程）更新；不回归其它套件，`gui/lib/core.js` 若因 core 改动需按 `scripts/build-gui-core.mjs` 重建并保持 parity。

## Non-goals / Out of scope

- 不改造关系图（`gui/lib/graph.js`）语义；不改 `collab.state` RPC 契约字段（仅在 core board 内部透传 `parent` 可选字段）。
- 不做 TUI 面板的会话树改造（后续可单独评估）。
- 不改 server 工具、归档/冻结/加急等写操作语义；不删除会话。
- 不做跨工作区父会话嵌套或虚拟树拖拽排序。

## Acceptance Criteria

- A1：给定同一工作区 `ses_alpha`（parent 无）、`ses_child`（parent `ses_alpha`）、`ses_grandchild`（parent `ses_child`）、`ses_beta`，默认折叠时 sidebar 只显示 `ses_alpha`（带 `▸` 与后代数 2）和 `ses_beta`；展开 `ses_alpha` 后显示 `ses_alpha` → `ses_child`（更深，带 `▸ 1`）→ 展开后 `ses_grandchild`（更深）→ `ses_beta`；每级有缩进可断言。
- A2：点击父节点折叠标记后展开显示子会话（`▾`），再次点击收起隐藏子会话；折叠状态不因 snapshot 轮询重置；当前/选中子会话的祖先链自动展开可见，用户手动收起后保持到下次选择/路由变化；选中子会话时折叠父节点后详情/当前选择行为有定义且不崩溃（按 R2 设计）。
- A3：含 parent 缺失/指向不存在/跨工作区/自环/多级环时，节点仍出现在所属工作区且不丢行、不死循环。
- A4：归档会话组（toggle 展开后）行为不变；key 唯一性、稳定行（同 snapshot 新对象引用 key/version 全部稳定，字段变化只更新对应行）断言通过。
- A5：中英文 locale key 集合相等；`pnpm test`、`pnpm typecheck`、`npx tsc --noEmit -p gui`、`node scripts/check-skill.mjs`、`git diff --check` 通过；`gui/lib/core.js` parity 测试通过。

## Resolved decisions

- Q1（用户 2026-12-19）：树节点**默认折叠 + 可折叠**；父会话默认只显示一行并带折叠指示与子会话数量，点击展开子会话。
- Q2（用户 2026-12-19）：**自动展开当前路由会话/已选中会话的祖先链**，保证当前/选中子会话不会藏在折叠节点里；用户手动收起后保持收起，直到下次选择/路由变化。
