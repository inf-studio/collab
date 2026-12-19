# Implement — 协作侧边看板会话树

## 0. 开工前

- [x] `git status --short` 为空；`python3 ./.trellis/scripts/task.py current` 指向本任务；状态 `in_progress`。
- [x] 阅读 `prd.md`、`design.md` 与 curated 清单（`implement.jsonl` / `check.jsonl`）。
- [x] 确认不碰关系图 `gui/lib/graph.js`、RPC schema、server 工具与已归档任务。

## 1. Core 派生：BoardSession.parent

- [x] `src/core/board.ts`：`BoardSession` 增加可选 `parent?: string`；`toBoard` 在 `session.parent` 非空时透传 `{ parent: String(session.parent) }`（空/缺省不写，保持旧 JSON 形状）。
- [x] 重新生成 `gui/lib/core.js`（`node scripts/build-gui-core.mjs` 或 `pnpm build`；串行，不并发 build/test）。
- [x] `test/board-shape.mjs`：新增/更新断言——带 `parent` 的 session 在 board 输出 `parent`；无 parent 的不输出该键（旧版形状兼容）；确保既有 board/graph/tui 测试不回归。

## 2. GUI 树构建 + 状态

- [x] `gui/lib/panel.js`：新增纯函数（可导出）`buildSessionTree(sessions)`：
  - 同工作区 active 内按 `parent` 建父子、根回退（缺失/跨工作区/归档/自指）、children/roots 按既有 `busy desc + sid` 排序、DFS pre-order、环保护后把剩余节点按序作为根、递归计算后代数；结果确定性。
- [x] `createPanelState`：复用 `expanded` Set（key `tree:${sid}`）；新增 `syncTreeReveal(board, current)`（签名 tracking，只在 current/selected 变化时把目标祖先链 `tree:${parentSid}` 加入 expanded；不 emit）。保证手动收起在 signature 不变时不会被重新展开。
- [x] `renderPanel` 在构建 board 后调用 `state.syncTreeReveal(board, current)`（或等价位置，确保首次/路由/选择变化都触发）。

## 3. Sidebar 渲染

- [x] `sessionRowDescriptor` / `sessionRowNode`：opts 增加 `tree` 信息（`depth, hasChildren, expanded, descendants, onToggle`）；version 纳入树字段与 locale；key `session:${sid}` 保持不变。
- [x] 行缩进 `pl: 4 + depth * 14`；有子会话时在行内（不侵入 titleBox/sidBox）渲染折叠控件 key `session-tree-toggle`（`role:'button'`、`onPress: onToggle`，箭头 `▸/▾` + 后代数，help 用 `panel.treeToggle`；无子会话时等宽占位对齐）。点击行本身仍 `onSelect`，点击 toggle 只折叠展开。
- [x] `sidebarRows`：每 workspace 先 workspace header，再按树默认折叠 + expanded 输出 active 行（pre-order，隐藏儿童不产出 rows）；archived toggle/archived 平铺行与 orphan 行逻辑保持原样；`group.counts` 计数保持全量。
- [x] 确认选中隐藏子会话详情不崩（`findSession` 仍遍历 board active）；展开后高亮恢复。

## 4. i18n 与文档

- [x] `gui/locales/en.json`、`zh.json` 各新增 `panel.treeToggle`（带 `{{count}}`），key 数对齐 109；无硬编码文案。
- [x] `docs/collab.md` 更新 i18n key 计数与 0.11.x 当前行为/变更记录（如当前发布段）；`README.md` 相关 GUI 描述（若提到侧栏平铺/会话列表）同步；`.trellis/spec/frontend/opencode-plugin-ui.md` 补充侧栏树/默认折叠/自动展开/稳定行契约事实；`CHANGELOG.md` 在发布时新增对应版本段（本任务如不发布则留给主会话；按实现阶段先写 Unreleased/待发布段由主会话确认）。
- [x] 版本号本任务默认不 bump/不发布，等主会话验收后决定 `0.11.x` 发布；若用户要求发布再由主会话处理。

## 5. 测试

- [x] `test/gui-psycho-panel.mjs`：
  - 更新既有 `ses_child` / sidebar keys 断言为默认折叠（home 不含 `session:ses_child`，父行有 `session-tree-toggle`、`▸ 1` 等）；
  - 展开父节点后出现 child、缩进更深；再次点击收起；轮询后展开/收起保持；
  - 多级树 fixture（root → child → grandchild + sibling）验证顺序、后代数、缩进、默认折叠；
  - 自动展开：current/selected 为子会话时祖先链可见；手动收起保持（同 poll）；切换选择/路由后重新展开；
  - 边界：parent 缺失/指向不存在/归档/跨 workspace/自环/双节点环 → 行不丢、无死循环、key 唯一；
  - 稳定行：同 snapshot 新引用 key/version 稳定；展开收起/标题变化只重建受影响行；archived 组不变；
  - 折叠控件与选中行事件互不误触（直接调用 onPress 验证）。
- [x] 必要时适配 `test/gui-psycho.mjs` / `test/gui-psycho-p4.mjs` 中依赖 `ses_child` 平铺可见的断言（不得削弱核心覆盖）。
- [x] 其他测试（`board-shape.mjs`、`snapshot-shape.mjs`、`tui-render.mjs`、`graph-shape.mjs` 等）确保全绿。

## 6. 门禁与复核

- [x] 串行运行（不并发 build/test）：
  - `pnpm test`
  - `pnpm typecheck`
  - `npx tsc --noEmit -p gui`
  - `node scripts/check-skill.mjs`
  - `git diff --check`
  - 检查 `gui/lib/core.js` 重建后 md5（新值记录）与 `src/core` parity 测试通过。
- [x] 派独立 `trellis-check` 冷上下文复核（只审不改，自己跑门禁，贴原始摘要）；有必改退回实现，复审通过后由主会话提交。
- [x] 任务记录 `implement.md` / journal 由主会话发布/归档时统一写。

## 7. 风险与回滚

- 风险文件：`src/core/board.ts`（影响 TUI/board 测试）、`gui/lib/core.js`（必须由 build 生成，不手改）、`gui/lib/panel.js`（侧栏稳定行/选中/归档/详情联动）。
- 回滚：按显式文件清单 `git restore -- <files>`（不整仓 reset/restore），`gui/lib/core.js` 用 rebuild 或恢复提交前版本；不涉及数据迁移/RPC schema。
- 不做：跨工作区嵌套、TUI 树改造、关系图改动、归档组内树化、拖拽重排。


## 实施/复核记录

- 实现：`src/core/board.ts` 透传可选 `BoardSession.parent`；`gui/lib/panel.js` 新增 `buildSessionTree`/`syncTreeReveal`（签名 = routed + selected + 各自祖先链，空快照/父后到不提前锁死、同链手动收起保持）、默认折叠树行/折叠控件/缩进/后代数、稳定行 version 含树字段；`gui/lib/core.js` 重建（md5 `864a3af94f06780d1da3fd9f52904873`）；en/zh 各 109 key；README/docs/spec 同步。
- 独立复核首轮 FAIL（必改 2：reveal 签名提前锁定 / docs 误改 rc.1/rc.3 历史计数）→ 实现修复并由复核子代理复审 **PASS with nits**（历史计数恢复、当前段移到 §11.11.12 未发布小节并合并重复措辞）。
- 门禁：`pnpm test` 19 套全绿（`gui-psycho` 74 / `gui-psycho-panel` 154 / `gui-psycho-p4` 89 / `board-shape` 21 / `tui-render` 72 + 其余）；`pnpm typecheck`、`npx tsc --noEmit -p gui`、`node scripts/check-skill.mjs`、`git diff --check` 全过；`gui/lib/core.js` parity 通过。
- 版本/发布：本任务暂未 bump/发布（package 仍 0.11.0，CHANGELOG 未加发布段），待用户确认发布节奏。

## 预发布记录（0.11.1-rc.1）

- 用户决策：先发 `0.11.1-rc.1` 到 `next` 真机验收，通过后转 `0.11.1` 正式版。
- 发布提交 `4890342` / tag `v0.11.1-rc.1`，CI **50467341694 success**；dist-tags `latest: 0.11.0` / `next: 0.11.1-rc.1`。
- Linux 安装并 reload（`collab:active:v0.11.1-rc.1`，features 全 true）；mac 2.6.4 CLI `plugin add` + 配置更新，cache 有 `collab@0.11.1-rc.1`（package/toml 均 rc.1），待重启 Desktop 验收。
- 复核：发布准备 `trellis-check` **PASS**（无必改项；9 文件版本/文档/测试一致，历史未篡改，门禁全绿，core md5 未变）。
- 待真机确认：侧栏每工作区默认折叠（父行 `▸ N`）、展开/收起与缩进、当前/选中祖先链自动展开、手动收起跨轮询保持、归档组不变、中英文文案。

## 正式版记录（0.11.1）

- 用户真机验收 rc.1 通过（选择「验收通过 → 发 0.11.1 正式版」）。
- 正式版提交 `2c12fd3` / tag `v0.11.1`；发布准备复核 `trellis-check` **PASS**（9 文件版本/文档/字面量一致，历史保留，门禁全绿，core md5 未变）。
- CI **50469749561 success**；dist-tags `latest: 0.11.1`（`next` 同步 `0.11.1`，不再指向 rc.1）。
- Linux 安装并 reload（`collab:active:v0.11.1`，features 全 true）；mac 2.6.4 CLI `plugin add` + 配置更新，cache 有 `collab@0.11.1`（package/toml 均 0.11.1）；重启 Desktop 生效。
- 门禁：`pnpm test` 19 套全绿（gui-psycho 74 / gui-psycho-panel 154 / gui-psycho-p4 89 / board-shape 21 / tui-render 72 + 其余），`pnpm typecheck`、`npx tsc --noEmit -p gui`、`node scripts/check-skill.mjs`、`git diff --check` 全过；`gui/lib/core.js` md5 `864a3af94f06780d1da3fd9f52904873`（parity 通过）。
