# Desktop GUI 迁移到 2.6.x Psychoscript（0.11.0）

## Goal

OpenCode 2.6.x 已移除旧 Electron `.cjs` GUI 插件格式（2.6.4 日志：
`legacy Electron .cjs GUI bundle is no longer supported; migrate to Psychoscript plugin.toml`；
`/api/plugin` 返回 `features: { server: true, tui: true }`，没有 `gui`）。
因此 Desktop 上的 collab 看板、标题栏 pill、会话头计数、composer pill、命令与 + 菜单全部消失。

本任务把 Desktop GUI **全量迁移**到 OpenCode 2.6.x 的 Psychoscript 插件格式
（`./gui-experimental` → `gui/plugin.toml`，contract `1.22`），复用现有 server 插件与
`collab.state` RPC，关系图用 `ui.canvas` 保真迁移。发布节奏：先 `0.11.0-rc.1`（dist-tag `next`）
真机验收通过后再发 `0.11.0`（`latest`）。

## Requirements

### 功能

- **R1 新 GUI 入口**
  - `package.json` 的 `./gui-experimental` 导出指向 `./gui/plugin.toml`（不再导出 `.cjs`）。
  - manifest 必需字段：`id="collab"`、`name`、`version`、`contract="1.22"`、`entry`；
    声明 `capabilities = ["server-rpc"]`。
  - OpenCode 2.6.4 能加载该 GUI：`/api/plugin` 中 collab 的 `features.gui === true`，
    日志不再出现 legacy `.cjs` 警告。
- **R2 侧栏看板（与 0.10.0 行为对齐）**
  - `Panel`（side region）默认自启；`options.autoOpen:false` 时仅通过命令 / + 菜单打开。
  - 双栏布局（窄屏单栏）：左列表（工作区分组、会话行、契约徽标、archived 折叠、spawned 行）
    + 右详情（会话头、契约块、关系图、操作行、leaks/handoffs/queue 项）。
  - 孤儿行：未被任何会话拥有的 locks / handoffs / queue 仍显示，不丢行。
  - 人类决策清单（`decisions`）：顶部 `待决策 N`，点行只打开对应会话（零写 RPC）。
  - 状态行：更新时间、数据源服务器、只读提示、不可达/索引不可用提示。
- **R3 全部既有入口**
  - 命令 `collab.open`（默认键 `mod+shift+l`，斜杠 `/collab`）；无路由会话时弹探针 toast。
  - `+` 面板菜单项（session.panel）显示 `opened` 状态并可打开面板。
  - 标题栏 `collab` pill（数据未到显示 `collab`，到达显示 `collab N`，点击开面板/探针）。
  - `session.header` 计数条（`持有 N · 排队 M · 待受保护 K · 宿主排队 J`；无数据不显示）。
  - composer pill（本会话持有/排队的 leases 与队列位置；无则隐藏）。
- **R4 数据层**
  - 一个窗口一个快照 store、一个 2s 轮询；调用 `Server.RpcAsync('collab.state','snapshot', input)`
    （兼容 routed session 所在服务器）。
  - 单飞（in-flight 防重）；切会话/换数据源立即重载；插件卸载/热重载清理定时器与监听；
    旧响应不得覆盖新数据源。
  - 写操作（escalate / freeze / unfreeze / archive）走既有 RPC，必须二次确认并 toast 结果；
    成功后刷新快照。
- **R5 关系图**
  - 使用 `ui.canvas`（1.22）迁移：中心/内外环布局、zoom（0.6–2.5）、pan、点节点联动选中、
    悬停高亮、`+N` 折叠；布局算法复用/对齐 `src/core/graph-layout.ts` 语义。
- **R6 稳定行**
  - 轮询刷新时成员不变的行不重建（`view.each` key/version 或 `view.Memo`）；
    成员/字段变化只更新受影响的行，保留原滚动位置语义。
- **R7 文案**
  - 保留现有英文与中文文案；默认英文，中文环境使用中文目录（`locales/en.json` / `zh.json`）。

### 兼容与范围

- **R8** `0.11.0` 只支持 OpenCode `>=2.6.x`（Psychoscript GUI）；`0.10.x` 保留给旧宿主（≤2.5）。
- **R9** server 插件（29 工具、存储、`collab.state` RPC 契约）、`src/core/**` 业务逻辑、
  `src/tui.tsx` 不变（不为 GUI 迁移改 server 契约）。
- **R10** 旧 GUI 文件（`src/gui.tsx`、`vite.gui.config.ts`、旧 GUI 测试）在 0.11.0 真机验收前保留，
  验收通过后删除并清理构建链。

### 测试与交付

- **R11** 新 GUI 有独立测试（宿主 stub + manifest/schema 校验 + 轮询/稳定行/入口/操作/i18n 断言）；
  现有 18 套套件在移除旧 GUI 前保持通过。
- **R12** 干净 HOME 门禁（build/typecheck/test/check-skill）通过；
  `0.11.0-rc.1` 发布 CI success、`next: 0.11.0-rc.1`、Linux/mac 安装验证；
  用户真机确认 Desktop 可视化恢复后，再发 `0.11.0` 切 `latest`。

## Acceptance Criteria

- [ ] 2.6.4 上 `/api/plugin` 显示 collab `features.gui:true`，日志无 legacy `.cjs` 警告。
- [ ] Desktop 侧栏可见 Collab 面板，且命令 / + 菜单 / 标题栏 pill / 会话头计数 / composer pill
      五个入口全部可用（含无会话探针 toast）。
- [ ] 看板与 0.10.0 功能对齐：分组/archived/spawned/孤儿行/契约徽标与详情/决策清单/双栏窄屏。
- [ ] 关系图在 `ui.canvas` 上支持缩放、拖拽、点节点联动与悬停高亮。
- [ ] 2s 轮询单 RPC、单飞、切会话立即重载、卸载清理；轮询不重建未变化的行。
- [ ] escalate / freeze / unfreeze / archive 都有确认与结果 toast，并刷新看板。
- [ ] 中英文案可切换；`locales/en.json` 覆盖全部 key。
- [ ] 新 GUI 测试 + 旧套件 + typecheck + build + check-skill 干净 HOME 全绿。
- [ ] `0.11.0-rc.1` 发布成功并在 Linux/mac 2.6.4 实装；用户确认视觉恢复。
- [ ] 用户确认后：删除旧 GUI 代码/构建/测试、更新 README/docs/CHANGELOG/spec，发 `0.11.0`。

## Non-goals

- 不新增对话描点、跨机同步等新功能；不改变 `collab.state` RPC 入参/出参形状。
- 不迁移 TUI（`./tui` 当前在 2.6.4 仍被识别）；不保留 ≤2.5 的旧 GUI 双导出。
