# Design — 协作侧边看板会话树（按 parent 嵌套）

## 1. 边界与单一派生

- **派生在 core**：`buildBoard`（`src/core/board.ts`）已经在 `SnapshotSession` 上看到了 `parent`，并在 `frozen` 计算里用 `parentOf` 链路；本次把 `parent?: string` 透传到 `BoardSession`（仅当 `session.parent` 非空时写入，保持缺省时旧 JSON 形状不变）。这样 GUI 不需要自己从原始 snapshot 重新解析父子关系，TUI/后续消费者可复用同一派生。
- **GUI 只做布局/交互**：`gui/lib/panel.js` 新增纯树构建函数（例如 `buildSessionTree(sessions)` / `flattenTreeRows(...)`），把 `group.sessions` 的 `BoardSession[]` 转成 `{ node, depth, children, descendants }` 树和按展开状态展开的 pre-order 行；不改 `core/graph.ts`、不改 RPC 契约、不改 server 工具。
- `gui/lib/core.js` 由 `scripts/build-gui-core.mjs` 从 `src/core` 重建（确定性 bundle）；其它 core 消费者（TUI）仅多一个可选 `parent` 字段，无行为变化。旧 GUI 已在 0.11.0 删除，无 legacy 兼容负担。

## 2. 树构建规则（per workspace active group）

输入：`group.sessions`（`BoardSession[]`，已含 `parent`），当前排序逻辑为 `busy desc, sid.localeCompare`。定义比较器 `cmp(a,b) = Number(b.busy)-Number(a.busy) || a.sid.localeCompare(b.sid)`。

1. 建 `bySid` 集合（仅本组 active sessions）。只有 `parent` 也在本组 active 且 `parent !== sid` 时视为有效父子边；否则视为根（parent 缺失/归档/跨工作区/自指都回退为根）。
2. 建 `childrenOf` map（每个 parent 的 children 按 `cmp` 排序）。
3. 根集合按 `cmp` 排序。对每个根做深度优先 pre-order；children 同样按 `cmp` 排序。
4. 环保护：维护 `visited`/祖先栈；DFS 时遇到已访问/在栈中的 child 跳过该边；所有根遍历完后，若还有未访问节点（例如 A↔B 环），按 `cmp` 取第一个未访问节点作为根继续 DFS，保证每个 session 恰好渲染一次且确定性（同一输入字节级稳定，不走 locale 以外随机/时钟）。
5. `descendants(node)` = 所有后代数量（递归计数，含多层），用于折叠态数量显示（避免隐藏多层时少报）。

## 3. 展开状态与自动展开

- 复用 `createPanelState` 的 `expanded: Set<string>`，树节点折叠 key 用 `tree:${sid}`（归档折叠仍为 `archived:${workspace}`，不相撞）。
- **默认折叠**：`state.isExpanded('tree:'+sid)` 为 false 时不输出 children 行。
- **自动展开祖先链**：`createPanelState` 增加 `syncTreeReveal(board, current)`（或等价接口），在 `renderPanel` 构建 board 后、渲染 sidebar 前调用：
  - 目标集合 = `current`（路由/当前会话）+ `data.selected`（已选中会话）。
  - 计算 reveal signature `${current}\0${selected ?? ''}`；signature 与 `data.revealKey` 相同时直接返回（不重复展开用户手动收起的节点）。
  - signature 变化时：对每个目标，若它在本组 active 中，沿 `parent`（同组 active 内）向上收集祖先 sid，把 `tree:${ancestor}` 加入 `data.expanded`；写回 `data.revealKey`。不调用 `emit()`（当前 render 已在执行；后续交互/轮询照常触发重绘）。
  - 效果：初次打开、切换路由会话、点击选中另一子会话时自动展开其祖先链；用户之后手动收起父节点，只要选择/路由未变（signature 相同）不会被再次展开；下次选择/路由变化时重新按新目标展开。
- `toggleExpanded(key)` 已触发 emit 且跨轮询保留；折叠/展开只改本地状态，不写 snapshot、不发 RPC。

## 4. 渲染与交互

- `sessionRowDescriptor(session, opts)` 保持 key `session:${sid}` 不变，承载稳定行语义；opts 增加树信息对象 `tree?: { depth, hasChildren, expanded, descendants, onToggle }`，version 纳入 `tree.depth/hasChildren/expanded/descendants`（及 locale），使展开/收起只重建该父行。
- `sessionRowNode`：
  - 行 `ui.box` 增加左侧缩进：`pl: 4 + depth * 14`（`pr: 4` 保持），深度在 row props 上可断言；不改选中/跳转/复制 sid/badges/契约徽标行为。
  - 左侧增加折叠控件（仅在 `hasChildren` 时渲染一个 `ui.box`，`key:'session-tree-toggle'`，`role:'button'`, `cursor:'pointer'`, `px:2, radius:2`, `hover:'surface-hover'`, `help: t('panel.treeToggle', { count: descendants })`, `onPress: onToggle`）：文本 `▸`（折叠）/`▾`（展开）+ 折叠时的后代数（如 `▸ 3`；展开时可只显示 `▾` 或 `▾ 3` 保持一致，设计取 `▸ N` / `▾ N` 便于测试与识别）。无子会话时渲染等宽占位（如 `12x?` 或空 box）保持行对齐；注意不要嵌套进 titleBox/sidBox。
  - 点击行本身仍选中会话；点击折叠控件只切换展开（遵循现有内嵌 button 的事件消费模式；测试直接调用各自 `onPress` 验证互不误触）。
- `sidebarRows`：对每个 workspace 先输出 workspace header，再按“默认折叠 + expanded/自动展开 + 当前树状态”展开 active 树行（pre-order）；随后保持现有 archived toggle + archived 行、orphan 行逻辑不变。
  - 树的根/children 行保持 key `session:${sid}`；隐藏的 children 不加入 rows，展开后重新加入，唯一 key 断言继续成立。
  - 文件夹计数仍用 `group.counts`（含所有 active sessions，不受折叠影响）；归档分组仍平铺 `group.archived`（不嵌套，改动范围最小且保持 R4）。
- 选中/当前会话被折叠隐藏时：详情 pane 继续按 `state.selected` 显示（已有 `findSession(board, sid)` 遍历 active+archived）；手动折叠父节点不会清 selection，选中的子会话行只是暂时隐藏，展开后仍高亮；`syncTreeReveal` 在下一次选择/路由变化时再次展开祖先。

## 5. i18n

- `gui/locales/en.json` / `zh.json` 各新增 `panel.treeToggle`（带 `{{count}}` 占位；英文如 `child sessions ({{count}}) · click to fold or expand`，中文如 `子会话（{{count}}）· 点击折叠或展开`），两文件 key 数保持一一对应（当前 108 → 109）。箭头 `▸/▾` 与现有 archived/relation graph 一致，不翻译。
- 不改已有 key；`docs/collab.md` 中 i18n key 计数同步（108 → 109）。

## 6. 测试策略

- `test/board-shape.mjs`：补 `buildBoard` 透传 `parent`（有 parent 的 session 输出 `parent`，无 parent 不输出该字段，旧 JSON 形状不回归）；可加环/跨组仅校验派生边界？树构建主要在 GUI 测。
- `test/gui-psycho-panel.mjs`（主战场）：
  - 更新现有 `ses_child(parent: ses_alpha)` 断言：默认折叠时 home sidebar keys 不含 `session:ses_child`，`session-row:ses_alpha` 含折叠控件 `▸ 2?`（实际 fixture 1 child）与 `pl` 缩进；展开后包含 child 且缩进更深；2s poll 后折叠/展开状态保持。
  - 新增多级 fixture（root → child → grandchild + sibling）验证 A1 顺序/后代数/缩进/默认折叠。
  - 自动展开：current 为 child（或 selected 为 child）时祖先链自动展开；手动收起后同 poll 保持收起；切换 selected/current 后重新展开；手动 toggle 不影响选择。
  - 边界：parent 指向不存在/归档/别的 workspace/自环/双节点环时所有节点仍出现且无死循环、key 唯一。
  - 稳定行：同 snapshot 新引用 key/version 稳定；展开/收起/标题变化只重建受影响行；archived 组行为不变。
- `test/gui-psycho.mjs` / `test/gui-psycho-p4.mjs`：fixture 已有 `parent` 的会话在默认折叠后可能影响 detail/graph 测试查找；如有需要确保选择/跳转仍工作，必要时显式展开或按新行为断言；不削弱现有覆盖。
- 门禁：`pnpm test`（19 套全部）、`pnpm typecheck`、`npx tsc --noEmit -p gui`、`node scripts/check-skill.mjs`、`git diff --check`；若 core.js 重建，检查 `gui/lib/core.js` 与 `src/core` parity 测试（`pnpm test` 内含）通过。

## 7. 兼容/发布/回滚

- 版本：本任务完成后可作为 `0.11.1`（或用户指定后续版本）发布；不改 `collab.state` RPC schema 的必填字段（`parent?` 仅 BoardSession 内部派生类型，不新增 RPC 字段）。
- 风险：默认折叠改变现有“看到所有 session”的默认行为（用户已确认接受，并有自动展开当前/选中祖先缓解）；已有测试依赖平铺 keys 需同步更新，不能仅删断言。
- 回滚：改动集中在 `src/core/board.ts` + `gui/lib/panel.js` + locale/test/docs；`gui/lib/core.js` 由构建重建，回滚可按显式文件清单恢复提交前版本；不涉及数据迁移或 server 写路径。
