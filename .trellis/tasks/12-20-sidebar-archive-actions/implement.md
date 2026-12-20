# Implement — 侧栏一键归档已完成子会话 + 未归属交接可操作/归档

## 0. 开工前

- [x] `git status --short` 记录基线；`task.py current` 指向本任务；完成规划评审后 `task.py start` 进入 in_progress。
- [x] 按顺序读 `implement.jsonl` → `prd.md` → `design.md` → `implement.md`；不碰关系图/TUI/旧归档任务；不删除会话。

## 1. Core / RPC：记录级归档（handoff）

- [x] `src/core/actions.ts`：`ArchiveInput` 加 `handoff?: boolean`；`archiveAction` 在 `handoff === true` 时走独立分支：
  - 校验合法 `bid`、`readBroadcast` 存在；缺失/不存在抛可读 `invalid`；
  - 归档 `mergeArchive(bid, now)` / 恢复 `mergeArchive(bid, null)`；幂等处理；
  - 返回 `ActionResult`（action restore/archive、target bid、detail/content 说明只归档记录、不改 state/claim/receipt、不动会话）；不触碰 host session/get/protect。
- [x] 受保护派生：`SnapshotSource` 加可选 `protect?(): string[]`；`src/index.ts` snapshotter 传 `protect: () => readConfig().protect`；`buildSnapshot` 用 parent map 派生 optional `protected`（祖先链 cycle-safe，无命中不写键）；`src/rpc.ts` SnapshotSession 接口+output schema 加 optional `protected: bool`；`src/core/board.ts` `BoardSession.protected?` 透传（无 protected 不写键）。
- [x] `src/index.ts`：`runAction('archive', input)` 把 `handoff: input?.handoff === true` 传入 `archiveAction`；确认 `isBid(target)` 路径把 bid 传给 `archiveAction` 而不是 session；audit 行为保持。
- [x] 核心测试：记录级归档/恢复只改 `archivedAt`、不改 state/claim/receipt、不改会话、缺/非法 bid 拒绝、幂等、默认 `handoff` 缺省仍走原会话归档；`protected` 派生（protect 名单+后代、无命中不写键、source 缺省形状不变）；RPC schema 测试更新（`test/snapshot-shape.mjs`）。

## 2. GUI：未归属交接行可展开/复制/记录归档/恢复

- [x] `gui/lib/interact.js`：新增/扩展通用复制函数（保留 `copySid` 行为与 toast key），供 bid 复制用；新增对应 i18n key。
- [x] `gui/lib/actions.js`：
  - 扩展 action state：新增 `runHandoffArchive(bid, restore)`（Dialog.ConfirmAsync 确认/无 Dialog 两击 armed 回退，armed key 按 `(action, bid)` 隔离；busy 防重入；调用 `storeModule.performAction(ctx,'archive',{target:bid,handoff:true,restore,session:actor})`；toast 成功/失败；成功 refresh `store.load()`；emit）。
  - 新增 `sidebarVersion()` / `handoffVersion()` 等版本指纹纳入 armed/busy/actionsEnabled/locale，并接到 panel 行 version（`gui/init.js` 的 panelDeps.slots）；确保不影响现有四动作 `version(session)` 语义。
- [x] `gui/init.js`：`AddMenuItem('session.panel')` 移除/恒 false `opened` 隐藏判定，使「+」菜单在面板任意状态下常驻「协作」入口（点击 `Layout.OpenPanel` 打开/聚焦，不 toggle 关闭）；测试断言各 PanelState 下入口不被隐藏。
- [x] `gui/init.js`（Q6）：`AddMenuItem('session.panel')` 移除/恒 false `opened` 隐藏判定，使「+」菜单在任意面板状态下常驻「协作」入口（点击 `Layout.OpenPanel` 打开/聚焦，不 toggle 关闭），补测试断言。
- [x] `gui/lib/panel.js`：
  - `sidebarRows` 将 `orphans.handoffs` 按 `archived` 拆开放/已归档：开放段标题只计未归档；已归档段为默认折叠段（key `orphan:archived-handoffs-toggle`，状态 key `orphan-archived-handoffs`，行 key `orphan-archived-handoff:${bid}`），复用 `state.expanded`。
  - 交接行可点击展开/收起（状态 key `orphan-handoff:${bid}`），摘要保留 bid/state/flags/age/title + `▸/▾`；展开显示 from/claimBy/workspace（缺失占位）+ 复制 bid 按钮 + 开放行「归档」/已归档行「恢复」按钮（key `orphan-handoff-archive:${bid}` / `orphan-handoff-restore:${bid}`）；`actions:false` 隐藏写按钮。
  - 行 version 纳入展开态、动作状态（busy/armed/actionsEnabled）和 locale；轮询无变化时 key/version 稳定。
- [x] i18n：新增 `panel.orphanArchivedHandoffs`、字段标签（from/claimBy/workspace 或等价）、复制 bid toast/hint、交接归档/恢复/确认/失败文案；en/zh key 集合相等；中文 `panel.open`/`command.open` 改为「协作」（Q5，同步当前界面描述与测试断言）。

## 3. GUI：一键归档已完成子会话

- [x] `gui/lib/panel.js`：新增可导出纯函数候选计算（工作区/全局/父后代），判定严格按 `design.md` §3.1：同工作区/后代环保护、`parent` 非空、未归档、非 busy、非当前路由会话、`handoffs.length===0`、`locks.length===0`、`queue.length===0`；稳定排序。
- [x] 三个入口：
  - 每个工作区标题行按钮 key `workspace-archive-children:${workspace}`（仅该 workspace N>0 时显示，文案含 count）；
  - 侧栏全局按钮 key `archive-all-children`（全局 N>0 时显示）；
  - 选中父会话详情动作行按钮 key `action:archive-children`（有合格后代时显示；四动作顺序/既有断言不回归）；`actions:false` 时全部隐藏。
- [x] `gui/lib/actions.js`：新增 `runArchiveChildren(sids, {scopeKey, scopeLabel})`：确认（Dialog.ConfirmAsync 含 count/摘要；无 Dialog 两击 armed 回退按 scopeKey 隔离）；busy 禁用/防重入；顺序逐条 `performAction('archive',{target:sid,session:actor})`；失败不中断并计数/保留详情；toast 汇总成功/失败；有成功仅 `store.load()` 一次；确认期间使用捕获名单。
- [x] `gui/init.js` / `panelDeps.slots`：把 panel 算出的候选与动作回调/版本可靠接入 actions 详情按钮和侧栏按钮；确保动作 emit 后按钮状态（armed/busy/完成刷新）更新而无关行不重建。
- [x] i18n：`action.archiveChildrenCount`、`action.archiveAllChildrenCount`、确认标题/说明、汇总 done/failed 等 key 中英对齐。

## 4. 测试

- [x] `test/snapshot-shape.mjs`：RPC methods 列表仍精确为 `snapshot,escalate,freeze,unfreeze,archive`；archive input 含可选 `handoff`；白名单仍无 path/command/shell。
- [x] 核心测试：记录级归档/恢复/adapter（可加在相关现有套件或新增测试但需更新 `package.json` test 脚本时同步文档计数）。
- [x] `test/gui-psycho-panel.mjs`：
  - orphan handoff 展开/收起/详情字段/复制 bid；未归档/已归档分组计数、已归档折叠默认收起+展开+恢复；`actions:false` 隐藏写按钮；
  - 候选过滤：busy/archived/current/open handoff/locks/queue/多层后代/跨工作区 parent/环；工作区/全局/父详情按钮出现条件与数量；稳定行；
  - i18n zh/en 同步。
- [x] `test/gui-psycho-p4.mjs`：
  - protected session 归档按钮 disabled/help 且不发 RPC；
  - 记录级归档调用参数 `{target:bid,handoff:true}`、restore 清 `archivedAt`、Dialog 确认/取消、无 Dialog 两击回退按 target/scope 隔离、busy 防重入、成功 refresh 一次、失败 toast；
  - 批量归档全部成功/部分失败/全部失败/取消、失败不中断、仅刷新一次、busy 禁用、`actions:false` 无按钮无 RPC；
  - 现有四动作测试全部保持通过（四按钮顺序、arm key 行为不回归）。
- [x] 其他套件（board-shape/graph-shape/tui-render/handoff-harness 等）全绿。

## 5. 文档 / 门禁 / 复核

- [x] 更新 `README.md`、`docs/collab.md`、`.trellis/spec/frontend/opencode-plugin-ui.md`（记录级归档契约、侧栏 orphan 展开/归档/恢复、一键归档候选规则与三入口、i18n 计数、测试计数）；`CHANGELOG.md` 仅 `[Unreleased]`（不 bump 版本/不发布）。
- [x] 串行运行：`pnpm test`、`pnpm typecheck`、`npx tsc --noEmit -p gui`、`node scripts/check-skill.mjs`、`git diff --check`；若 core 改动重建 `gui/lib/core.js` 并记录新 md5/parity。
- [x] 派独立 `trellis-check` 冷上下文复核（只审不改、自跑门禁）；必改退回修复复审；通过后主会话汇报并询问发布节奏。
- [x] `gui/lib/core.js`：若 `src/core` 有改动必须由 `node scripts/build-gui-core.mjs` 生成（不手改）。

## 6. 风险 / 回滚

- 高风险文件：`src/core/actions.ts`（默认归档路径不可回归）、`src/rpc.ts`/`src/index.ts`（RPC 兼容）、`gui/lib/actions.js`（现有四动作确认/armed/busy）、`gui/lib/panel.js`（稳定行/orphan/树/按钮）。
- 确认/批量行为必须捕获目标列表；失败不中断、汇总不吞错；protected 在候选阶段排除，服务端硬拒绝兜底。
- 回滚按显式文件清单 `git restore -- <files>`（不整仓 reset/restore）；无数据迁移；不删除会话/广播记录。

## 预发布记录（0.11.2-rc.1）

- 用户决策（2026-12-20）：先发 `0.11.2-rc.1` 到 `next` 真机验收，通过后转 `0.11.2` 正式版。
- 追加决策：Q4 批量归档预过滤受保护会话（snapshot 只读 `protected` 派生 + 候选排除 + 单会话禁用）；Q5 中文入口改「协作」；Q6 `+` 菜单常驻「协作」入口（移除 `opened` 隐藏判定）。
- 实现提交 `a5cee2e`；独立复核 PASS（首轮 FAIL：handoff arm scope key 不一致 + 候选未排除侧栏 selected → 修复并补真集成测试后复审 PASS）。
- 发布提交 `e7199e8` / tag `v0.11.2-rc.1`，CI **50515764820 success**；dist-tags `latest: 0.11.1` / `next: 0.11.2-rc.1`。
- Linux 安装并 reload（`collab:active:v0.11.2-rc.1`，features `{server,tui,gui}` 全 true）；mac 2.6.4 CLI `plugin add` + 配置更新（保留 `allowWrite:true`），cache 有 `collab@0.11.2-rc.1`（plugin.toml 版本 rc.1），待重启 Desktop 真机验收。

## 追加实现（Q7/Q8，第二轮）

- [x] 清空 `BUILTIN_PROTECT`（constants + triage 镜像），更新依赖测试为配置夹具，保留保护覆盖。
- [x] config helper：`readConfigProtect()` / `setDirectProtect(sid, enabled)` 原子改写 `collab.json.protect`；坏 JSON/非数组可读拒绝。
- [x] core `protectAction` + RPC `protect`/`unprotect`（ActionReceipt/审计/confirm 预览）；`snapshot.protectedDirect` 可选派生（SnapshotSource.protectDirect? → RPC schema → BoardSession 透传）。
- [x] GUI：`actions.js` protect/unprotect 确认/两击/busy/toast/refresh；`init.js` slots；`panel.js` 详情动作行与每行小按钮（直接列名可解除、继承/options 禁用 help、actions:false 隐藏）；i18n en/zh；稳定行 version。
- [x] 测试：核心配置写/协议/内置移除保护仍生效；GUI 两入口/禁用/确认/回退/刷新/稳定行/actions:false/i18n；更新旧断言计数。
- [x] 文档 README/docs/spec/CHANGELOG `[Unreleased]`；串行门禁 `pnpm test`/typecheck/gui tsc/check-skill/diff-check；core 变更重建 core.js 记录 md5；独立 trellis-check 复核后提交（不 bump/不发布）。

## 第二轮复核记录（Q7/Q8）

- 首轮复核 FAIL（应修 3，无阻塞）：unprotect 直接列名+options/祖先重叠未拒绝；README/SKILL/docs 计数与内置硬名单旧措辞；缺真实 init 无 Dialog protect 两击集成测试与弱断言。
- 修复并补测（config stamp 纳 ctime/ino、readConfigProtect 静默读、stale 注释清理；snapshot-shape 100 / handoff-harness 920 / gui-psycho-panel 195 / gui-psycho-p4 156）；冷上下文复审 **PASS**；core.js md5 `212eafb364476cd91c3885a789222350`。

## 0.11.2-rc.2 预发布记录（Q7/Q8）

- 用户第二轮追加：移除两项内置保护；侧栏详情动作行 + 会话行小按钮新增保护/解除保护（写 collab.json protect）。
- 实现提交 `ab063d6`；首轮复核 FAIL（应修 3：unprotect 重叠保护未拒绝、文档计数/SKILL 旧内置硬名单说法、缺真实 init 无 Dialog protect 两步集成与弱断言）→ 修复并补测 → 冷上下文复审 PASS。
- 发布准备复核 PASS；发布提交 `5568160` / tag `v0.11.2-rc.2`，CI **50565833633 success**；dist-tags `latest: 0.11.1` / `next: 0.11.2-rc.2`。
- Linux 安装并 reload（`collab:active:v0.11.2-rc.2`，features 全 true）；mac 2.6.4 CLI 安装 + 配置保留 `allowWrite:true`（cache `collab@0.11.2-rc.2`，plugin.toml rc.2，本机无 collab.json protect 配置），待重启 Desktop 真机验收。

## 正式版记录（0.11.2）

- 用户确认 rc.2 验收通过（回复 ok），发布正式版 `0.11.2`。
- 发布准备复核 PASS；提交 `44d1136` / tag `v0.11.2`；CI **50568849727 success**；dist-tags `latest: 0.11.2` / `next: 0.11.2`（已把 next 从 rc.2 同步到正式版）。
- 安装：Linux `collab:active:v0.11.2`（features 全 true）；mac Desktop 已升 2.6.5 CLI（`2.6.5-x64-e2a1d0f45938`），cache `collab@0.11.2`（package/toml 均 0.11.2），配置保留 `allowWrite:true`，待重启 Desktop 生效。
- 门禁：`pnpm test` 19 套全绿（handoff-harness 920 / snapshot-shape 100 / readonly-default 15 / gui-psycho-panel 195 / gui-psycho-p4 156）、typecheck、gui tsc、check-skill、diff-check 通过；`gui/lib/core.js` md5 `212eafb364476cd91c3885a789222350`；en/zh 各 143 key。
