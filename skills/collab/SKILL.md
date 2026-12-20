---
name: collab
description: 当需要在 OpenCode 会话之间派活或交接时使用——同一工作区的多个会话互相接手，或跨工作区（如 muke-interface / std-ui）把提案交给对端实施。覆盖 collab_* 二十九个工具的选路、交接包模板、匹配分与原子领取、会话级权限补丁与 agent 升降级、protected 护栏、送达确认（admitted/seen）与受限重发、即时状态回执（collab_status，只读非阻塞）、thread 聚合（collab_threads，列一个 target 的全部未闭环 thread）、加急催办（collab_escalate，delivery=steer）、临时冻结（collab_freeze，会话/工作区/一单，可逆可过期）、看板动作行（加急/冻结/解冻/归档/保护/解除保护需确认的写动作 + append-only 审计）、自动感知提示（context 尾部一行「本工作区候选 N · 其它工作区候选 M」+ 承接方两行协议头）、交接对接人（origin，转发链不再丢链头）、结构化 BLOCKED（blocked：需要对方/已排除/最小判别）、契约决策记录（collab_decisions：退出码/事件型/断言口径这类决定写进交接记录，只读可拉取）、闭环后追加（collab_followup + 提案文件）、受保护目标请求队列（collab_request_owner）、spawn 会话自动归档（collab_archive，归档≠删除）、缺陷自上报与挂起监控（collab_report / collab-triage）、会话契约（collab_mission / collab_progress / collab_todo：主线锚、证据门槛、挂起必须给 wakeWhen）与每轮四段注入（[mission]/[todo]/[drift]/[progress]，≤12 行、不写 injected[]），漂移三选一（resume/block/done）与挂起唤醒（wakeWhen reply/decision/time/manual，24h 兜底转 drifted），接单前模型表态（collab_accept 的 scopeCheck + 审计）、事实账本（collab_fact：settle/retract/invalidate/list，证据等级 measured/inferred/relayed/unknown，三态 fresh/stale/conflict，[settled]/[retracted]/[未标注]/[基线未知]/[stale]/[glossary] 注入，在途 todo 标 staleWork）、决策账本与角色（collab_decide：open/answer/supersede/list，key 是 threadID 或 bid，owner 独占 answer、提问方为当事人，同问去重、手工 open ≤3（conflict 单独配额），conflict 自动开决策且该 thread/bid 只读（任一方可 supersede，24h 自动解除），静态 [role:…] 并入 [mission]、[decide] 一行，decision:<key>#D# 单一 resolver）、人类决策清单（collab_decision_inbox：只读聚合全部 open 决策、最老在上、冲突 TTL，看板顶部计数，点行只跳会话）、投递节奏（0.9.6：非紧急消息 2 分钟窗口合并为一条 items[]，escalate/blocked/protected/交接单/force 直通，无增量不发只记 noopCount，定时器 unref + context 每轮补投），以及常见排障（npm scope 大小写、location.directory、allowWrite、热重载、重复插件 id）。
---

# collab：会话间派活与交接

## 何时用

- 同一工作区有两个以上会话，需要把一件事交给**另一个会话**（而不是自己做）。
- 跨工作区需要对方改代码/确认，且已经/准备写对方 `docs/issues/` 提案。
- 你**不确定**该由谁处理，希望按匹配分自动选人。

## 何时不用

- 只是告诉用户结论、或当前会话自己能做完——直接做。
- 只是想留长期记录：用 `trellis channel`。
- 对方工作区没有会话、且你没法确认要不要新建：先问用户，不要静默拉起。

## 一、工具速查

| 工具 | 入参要点 | 作用 | 性质 |
| --- | --- | --- | --- |
| `collab_list` | `limit?`, `directory?` | 列会话（id/agent/state/`loc=`/`parent=`/title）+ 未闭环交接 | 只读 |
| `collab_inbox` | `limit?` | 本会话收到的跨会话消息全文 | 只读 |
| `collab_wait` | `threadID?` / `target?`, `timeoutMs?` | 等某 thread 的回执，或等某会话空闲 | 只读 |
| `collab_status` | `bid?` / `threadID?` / `session?` | **一单现在到哪一步**（state / 承接+剩余租约 / 投递 / 队列位置 / 最近回复 / 下一步）；非阻塞、零写入；protected 目标给 `canPush:false`；**消息 thread 降级**为 `kind=messages` + 出入站摘要（不再报错）；承接方报过结构化 BLOCKED 时多三行「需要对方 / 已排除 / 最小判别」；有契约决策时多一段 `决策 N 条` + 最近 3 条 | 只读 |
| `collab_threads` | `target`, `includeClosed?` | **与一个 target 的全部 thread**：threadID / kind（handoff\|messages）/ 状态 / 最近出入站摘要 / 唯一「← 建议继续」；默认只列未闭环，≤20 条 | 只读 |
| `collab_escalate` | `bid?` / `threadID?` / `session?`, `reason`, `mode?`, `confirm` | **加急**：默认 `delivery:steer` 进对方当前轮；只读 agent → `queue(forced)`；受保护目标 → 0 投递 + urgent 队列项；回执打印**实际** delivery | 发消息 / 写队列 |
| `collab_freeze` | `scope`(`session`/`workspace`/`bid`), `target?`, `reason`, `until?`, `freeze?`, `confirm` | **临时冻结**：对它的**新建**协作（handoff/broadcast/accept/escalate）可读拒绝，`until` 到期自动失效；通知一次；`freeze:false` 解冻；读取类只标 `[frozen]` | 写本地冻结文件 + 通知 |
| `collab_send` | `target, text, kind?, threadID?, mode?, origin?, force?, blocked?, confirm` | 投递消息；`kind=request/reply/note`；**0.9.6 非紧急消息进 2min 窗口合并**（回执 `已进入投递窗口`，没有 `delivery`；`blocked`/`bid`/`force`/protected 直通；**无增量不发**，只记状态）；`origin?` 在正文首行写对接人（0.7.0）；`force?` 跳过正文去重（回执标 `dedupeOverridden`）；`blocked?` 结构化 BLOCKED（0.7.0，见一点八·再补） | 发消息 |
| `collab_reply` | `threadID, text, force?, confirm` | 回执糖，target 由 thread 解析；`force?` 同上 | 发消息 |
| `collab_handoff` | `target?, text, expected?, origin?, blocked?, confirm` | **同工作区**交接：选人 + 开 thread；`origin?` = 转发链起点（缺省继承）；`blocked?` = 把「卡住了」的结构化三段一起交给下一跳 | 发消息 |
| `collab_broadcast` | `workspace, issuePath, expected?, agent?, agentConfirm?, origin?, confirm` | **跨工作区**交接：读提案 → 打分 → 全局交接文件 → 问 top-1 / 必要时拉新 | 发消息 + 可能建会话 |
| `collab_request_owner` | `target?, text?, issuePath?, id?, revoke?, confirm` | **受保护目标请求队列**：只写队列文件（非保护 → 受保护），0 投递 | 写本地队列（旁路） |
| `collab_accept` | `bid, confirm, scopeCheck?, override?` | 原子领取广播（只有一个 winner）；0.9.2 闸门：`mission.outOfScope` 非空时必须表态 `scopeCheck:{inScope,reason?}`（插件不做语义判断），`inScope:false` 拒绝并给 `handoffTo`，人类 `override{reason,approvedBy}` 是唯一通道；每次表态写 audit | 写交接记录 |
| `collab_grant` | `target, revoke?, confirm` | 给**一个会话**加 5 条 `collab_*` 会话级权限 | 写会话权限 |
| `collab_promote` | `target, agent?, revert?, confirm` | 把会话 agent 切 `build`/`plan` | 写会话 agent |
| `collab_followup` | `bid, issuePath?, confirm` | **闭环后追加**：只登记结构化指针（不投递、不改 state） | 写交接记录（本单领取人） |
| `collab_decisions` | `bid`, `items`（1–10 条 `{id, decision, rationale?}`）, `confirm` | **契约决策记录**（0.7.0）：把「退出码 2→3 / `room:order` 纯事件型 / 断言只看末帧」写进记录 `decisions[]`；**只有本单发起方/承接方能写**；同一 `id` 再写 = 覆盖，每单 ≤20 条；不投递、不改 state/claim/receipt/replies | 写交接记录（本单两方） |
| `collab_report` | `note?, bid?, threadID?, confirm` | 上报疑似插件缺陷（证据脱敏落盘 + 可投递维护方） | 写本地证据（旁路） |
| `collab_archive` | `bid?` / `session?`, `restore?`, `confirm` | **归档 ≠ 删除**：把 spawn 会话藏起来（`PATCH {archived:true}`，消息全留），`restore:true` 恢复；交接终态 10 分钟后自动归档 | 写会话归档位 |
| `collab_index` | `action`（`rebuild`/`backfill`/`stats`/`metrics`）, `sinceDays?`, `limit?`, `confirm` | **消息历史索引（0.9.0）**：`stats` 只读；`metrics` 只读逐日指标（一天一行、按日期倒序，`limit` 默认 30，NULL 显示 `-`，空表 `metrics 无数据`，无库不建文件）；`rebuild` 从 `collab-messages.jsonl` + `collab-*.json` 幂等重建 `collab.db`（失败保留旧库）；`backfill` 只补状态级历史（不伪造正文）。JSON 是真源，删库不影响协作；`storage:"json"` 时显示 `[索引不可用]` | 读/写本地投影 |
| `collab_mission` | `action`(`get`/`set`/`confirm`), `oneLine?`, `taskPath?`, `inScope?`, `outOfScope?`, `handoffTo?`, `state?`, `reconfirm?`, `by?` | **会话契约主线（0.9.1）**：`get` 只读（主线锚：会话指针 → 唯一 `in_progress` 任务 → 空；不猜标题）；`set` 写主线/边界；`confirm` **必填 `by`**、一次固定，之后 `set` 必须 `reconfirm:true` + `by` | 写本地契约 |
| `collab_progress` | `action`(`list`/`add`/`light`), `milestone`, `title?`, `evidence?`, `confirm` | **里程碑（0.9.1）**：`light` 必须给可校验 evidence（`commit:` 已合入 HEAD / `file:<path>:<line>` / `test:<path>` / `decision:<id>`）；无 evidence 不点亮；点亮才推进 `lastAdvancedAt` | 写本地契约 |
| `collab_todo` | `action`(`add`/`close`/`defer`/`suspend`/`list`), `id?`, `subject?`, `kind?`, `blockingOn?`, `status?`, `wakeWhen?`, `evidence?`, `reason?`, `until?`, `confirm` | **契约待办（0.9.1）**：`close` 必填 evidence；`suspend` 必填 `wakeWhen`；`add` 可 `status:"doing"`；注入只列 top3 + 计数，上一轮未动的 doing 标 `[未收尾]`；读侧保留全部 active、只裁最近 50 条关闭历史，id 不复用 | 写本地契约 |
| `collab_fact` | `action`(`settle`/`retract`/`invalidate`/`list`), `claim?`, `evidence?`, `grade?`, `factIds?`, `id?`, `reason?`, `since?`, `includeAll?`, `limit?`, `confirm` | **事实账本（0.9.4，工作区级）**：`settle` 登记 `F1`…（claim/evidence/grade 必填；relayed/unknown 不得被引用为证据）；`retract` 需要 reason 并按日计数；`invalidate` 作废一条及其显式派生的引用或一个 epoch（epoch+1，工作区级传播，在途 todo 标 `staleWork` 且不关闭）；`list` 只读 | 写工作区账本 |

| `collab_decide` | `action`(`open`/`answer`/`supersede`/`list`), `key?`/`threadID?`/`bid?`, `question?`, `options?`, `owner?`, `id?`, `answer?`, `reason?`, `confirm` | **决策账本（0.9.5）**：`open`（key = threadID **或** bid，`options≥2`；同问去重、同 key 手工 open ≤3、conflict 单独配额；owner 缺省 = 契约 decider → 发单方）；`answer` **只有 owner**，已回答需先 `supersede`；`supersede` 提问方 / owner / 该 thread 的参与方都能做（记 `by`+`reason`）；`list` 只读。提问方是当事人（看得见 `[decide]`、可撤回）；双方下一轮注入一行 `[decide]`，`decision:<key>#D#` 作为 evidence | 写本地决策账本 |
| `collab_decision_inbox` | `owner?`（只看等某会话的）, `limit?`（默认 20） | **人类决策清单（0.9.7，只读）**：跨 key 聚合全部 open 决策，按等待时长升序；行 = `<key>#<D#> · 等 <owner\|人工> · <age> · [⚠冲突（TTL 剩 …）·] <question≤60>`；末尾「共 N 条 · 其中冲突 M 条」，超 limit 给「还有 N 条」；**全量扫描**（`DECISION_INBOX_SCAN_LIMIT` 默认 2000，超过时「已扫描 M/N」+ 显式告警，不冒充「共 N 条」；2s 缓存）；**零写入**（不 answer/supersede/投递/排队，账本不存在不建目录）。看板顶部 `待决策 N（⚠M）`，点行只 `tabs.open(owner)` | 只读 |

### 事实账本（0.9.4）：撤回要能传播

```text
# 1) 先 settle（等级必填；转述不行）
collab_fact { action:"settle", claim:"serverId 恒非空", evidence:"repo/era RedisClient.php:601", grade:"measured", confirm:true }

# 2) 引用：消息 / 新事实都可以带 F#
collab_send { target:"ses_peer", text:"按 F1 的结论…", grade:"measured", factIds:["F1"], confirm:true }
collab_fact { action:"settle", claim:"…", evidence:"依据 F1", grade:"inferred", factIds:["F1"], confirm:true }

# 3) 撤回 / 作废（工作区级：对端下一轮就看到 [retracted:F1→F4]）
collab_fact { action:"retract", id:"F1", reason:"口径错误", confirm:true }
collab_fact { action:"invalidate", since:"F1", confirm:true }
```

- `relayed` / `unknown` 事实**不能**作为证据：先补 `measured`，否则 settle 被拒。
- `stale` 时只回增量（≤30% 原文），不要重述已作废事实；`conflict` 只标记，0.9.5 才开决策。
- 未标注的消息行会带 `[未标注]`，没有基线的带 `[基线未知]`（D2，仍按 fresh 处理）。
- 待办可写 `factId:F1`；事实被作废后该待办标 `⚠失效`，**不会自动关闭**。
- 术语冲突：同一术语第 2 次冲突 → 用 `glossary:{ define:{term,meaning} }` 先定义再发。

默认值：`kind=request`、`mode=queue`（不打断）、匹配分门槛 **80**、租约 **5 分钟**、`attempts>3` 转 `expired`。
`expected` 三值：`implement`（默认，改代码）/ `review`（确认）/ **`research`**（只读排查 + 结论，对 `build` 也合法）。
承接方是只读 agent 却传 `implement` 时，结果会提示能力不匹配（建议 `research` 或先 `promote`）。
`confirm:true` 才真正执行；否则只预览。

> 资源租约（`collab_lock` / `collab_unlock` / `collab_locks`）的规程在同工作区 skill
> `collab-coordination`；需要看**全局**（谁持有/谁排队/哪些交接未闭环）时打开 OpenCode Desktop
> 侧栏的 `collab` 面板（0.3.0 起，与 `collab_locks` 同一数据源）。0.6.0 起 GUI 与 TUI 共用同一份
> `buildBoard` 派生：工作区 → 会话（徽标 `🔒n`/`‹m›`/`[archived]`/`[frozen]`/`[urgent]`）→
> `↳` 它拉起的会话 + 该会话的锁/交接/队列；`已归档 N` 默认折叠，读取视图本身零写操作。
> 0.8.0 起 GUI 是**主从布局**：左列表点行 = 单选（`›`），右详情显示标题/agent/完整 sid/徽标 + 锁/交接/
> 队列/`↳`。窄窗口回落单栏并给「← 返回列表」。选中是本地状态，2 s 轮询
> 不会重置；会话离开快照才清空并提示。TUI 仍是树 + `j`/`k` 选中后下方 3–5 行详情，`esc` 清除。
> 0.8.0 动作行（`board2-actions`，仅 Desktop 面板；0.11.2 起加保护/解除保护）：右详情按钮 `加急` / `冻结` / `解冻` / `归档` / `保护`/`解除保护`（会话行另有小按钮），
> 每次点击**先确认**（有 `ctx.dialogs` 就弹窗；没有则「再点一次」）再调
> `collab.state.escalate|freeze|unfreeze|archive|protect|unprotect`，结果只弹 toast，成功后刷新一次快照。
> 保护/解除保护只改 `collab.json` 的 `protect`（继承/options 来源禁用解除并说明；内置硬名单已清空）。
> 服务端复用工具同一份 core（protected 拒绝、只读 agent 降级 queue、冻结优先、protected 不归档），
> 每次调用追加一行 `~/.config/opencode/collab-audit.jsonl`（成功/失败都写；只追加不轮转）。
> `collab.json` 的 `boardActions:false` 只隐藏动作行（RPC 仍可调）。TUI 与所有读取视图仍然零写。
> 0.8.0 关系图（`buildGraph`，GUI 与 TUI 同一份）：**L0** 未选中 = 工作区 + 跨区交接（同对合并计数）；
> **L1** 点工作区标题 = 本区会话 + 对端工作区占位（不展开对方）；**L2** 选中会话 = 中心 ±1 跳、≤8 节点
> （超出 `+N`）。GUI 点节点 = 选中（联动左列表/items）、`▸/▾` 折叠一跳、悬停高亮相邻边；TUI 是文本树
> （`─交接─▶` / `↳`，窄宽度 `…`）。图只读：只有本地选中/折叠状态，不释放、不归档、不投递。
>
> 入口（0.5.1，全部只读）：Desktop 用命令面板的 `collab.open` / `mod+shift+l` / `/collab`，或点会话头部的
> 计数条；TUI 用 `/collab`（`ctrl+shift+l`），或点侧栏摘要行展开明细、再点明细行开面板。
>
> 0.6.0 计数口径（GUI 会话头 = `持有 N · 排队 M · 待受保护 K · 宿主排队 J`，TUI 侧栏紧凑写成
> `锁 N · 排 M · 待 K · 宿 J`）：**持有**只数真正有持有者的资源（排队者不算，`free 但有 waiter` 也不算
> 被占用）；**排队**是各资源 FIFO 人数之和（可能全是 `[stale]` 过期心跳，不占位）；**待受保护**是本会话提交给
> 受保护目标的请求；**宿主排队**是宿主自己的 prompt 队列。看 `collab_locks` 时同理：`free` + `waiters=…`
> 不是被占用。
>
> 0.5.2 探针：Desktop 标题栏常驻一个 **`collab` pill**（无数据时就是 `collab`，有数据 `collab N`）。
> 有会话时点它开面板；**没有会话时点它会弹「Collab GUI 已加载」toast**——看到 toast 就说明这个窗口确实
> 加载了本插件的 GUI（面板打不开只是当前没有路由会话），看不到就说明没加载。
>
> 0.5.3 数据源：GUI 的 snapshot 走**当前会话所属服务器**（`ctx.sessions.current()?.server?.client`，
> 缺失回退 `ctx.client`），所以打开远端会话时看到的是**远端**的租约/队列；面板顶部 `@<server.id>` 与
> toast 的 `server=` 标明数据源。桌面端 GUI 宿主**只加载本机 sidecar**（0.5.3 已用桌面端源码确认），
> 因此**插件要装在本机**（`opencode plugin add @inf-studio/collab@0.5.3` + 重启 app）；本机没装时远端
> 窗口仍然「无 GUI」，这是平台行为，**不要据此断定平台缺陷**（见 `docs/collab.md` §11.11.4–§11.11.5）。

## 一点五、送达与闭环后追加（0.1.6）

**两级 ack**：`admitted` = 宿主收下（`prompt` 返回 `message.id`，或接管请求写进记录）；`seen` = 收方插件把它
送到模型面前（`context` 注入 / `collab_inbox` 读到 → 回 `[ack] <cid> seen`）。`collab_list` / `collab_wait`
显示 `admitted= / seen= / queue-age= / resend= / unacked=`。

- `seen=-` **不等于**「没送到」：目标 busy 时它只是还没开下一轮；busy 目标**永不重发**。
- 只会补投 **1 次**（admission 失败，或 2h 无 `seen` 且目标当时 idle），同 `cid` 幂等。
- `unacked=yes` = 预算用满 + 窗口已过仍无 ack → 人工补投；受保护发起方恒为 `seen=n/a`（`ackUnavailable`）。
- **正文去重（0.6.0；0.7.0 增 target 维度）**：同一 **target 会话**（或同一 thread）里，归一化后（空白折叠）
  完全一致的正文在 `dedupeWindowMs`（默认 60s）内只投递一次——同一条结论发到同一会话的 3 个 thread 也只投 1 次；
  重复时返回「未重复投递…已在 thread `t_…` 发过同文」，**不投递、不追加 thread 消息、不改记录**。
  真要再发：传 `force:true`（照常投递并标注 `dedupeOverridden`，带 `bid` 时记录标 `dedupeOverriddenAt`，
  `state`/`claim`/`receipt` 不变）或把 `dedupeWindowMs` 设为 0 关闭。预览（`confirm:false`）不受影响。

**闭环后追加（pull，不是 push）**：

```text
1) 结论写进提案文件： <提案> 的 `## 闭环后追加（<date>）`
2) collab_followup { bid:"b_…", confirm:true }        # 只有本单 claim.by 能调；done/blocked 才行
3) 发起方下次 context 注入看到一行只读提示： - b_xxx 已闭环，提案 <path> 有追加结论（<ts>），请读取文件
```

记录里只存 `{ bid, issuePath, at, by }`（**不存正文**，每单 ≤3 条），路径先规范化（`./`、`.`、重复 `/`
等价）再要求是该记录 workspace 下 `docs/issues/*.md`（拒绝 `..`/绝对路径/软链）。**不投递、不改
state/receipt、不重开 bid**——想补内容就写文件，不要试图再 collab_send 进受保护会话。
提示是「注入成功后才标记」（注入失败下一轮重试）；路径校验失败的条目不标记，`collab_list` 会汇总
「N 条 followUp 因路径无效未渲染」（只提示一次），把提案修回 `docs/issues/` 后提示会自动恢复。
同一提案若已用 `collab_request_owner` 排队给受保护会话，**不必再登记 followUp**：两类提示在渲染层按提案
（共享任一 `issuePath` / `bid` 键，含传递）去重，只显示 `at` 最新的一条，被去重掉的条目不标记、之后仍会提示。

## 一点六、受保护目标只能「排队」，不能投递（0.4.0）

`[protected]` / `[protected-child]`（由 `collab.json` 的 `protect` / `options.protect` 与父会话血缘派生）**投递一律拒绝**，这是单向硬边界，不要试图绕过
（换 target / 中转 / 让第三方转发 都不行）。要给 owner 送请求，只有一条路：

```text
collab_request_owner {
  target: "ses_…(受保护)",           # 或 collab.json 里的别名
  text: "<一句话：要 owner 看什么>",   # → summary，去控制字符、≤500
  issuePath: "docs/issues/fix-x.md",  # 可选，只做语法校验（相对、docs/issues/*.md）
  confirm: true
}
→ 写 ~/.config/opencode/collab-owner-queue/<targetSid>/<queueId>.json
→ 0 条 prompt、不建 bid/thread、不改任何协作状态（不是送达）
→ 对方下次运行看到 ≤3 行：- [owner-queue] <from> @ <HH:MM>：<summary>（<path>）
```

- **不是投递**：没有 ack、没有「已送达」，对方会话不运行就永远不消费；也不会自动变成任务。
- 每目标上限 **50 条未读**（满则拒新；已读项不占名额，7 天后回收）；只有发起方能
  `collab_request_owner { id, revoke:true, confirm:true }` 撤回。
- 发起方自己在 `collab_list` 里能看到「我提交给受保护会话的请求：N 条待处理」。
- 受保护会话不能给另一个受保护会话投队列项（不做 protected → protected 转发）；普通目标请用 `collab_handoff`。
- 想看「这一单现在到哪一步」（含队列位置、`canPush:false`）用 `collab_status { bid:"b_…" }`，
  见一点八。

## 一点七、spawn 会话会在协作结束后自动归档（0.5.0）

`collab_broadcast` 拉起的 bootstrap 会话（`collab_list` 标 `[bootstrap]`）只为一单存在。那单
`done|blocked|expired` 且过了防抖窗口（默认 10 分钟）、目标 idle、不在 `protect`、没有别的未决交接引用它、
也没有未读 owner-queue 项时，发起方下一次 `context` 刷新会把它**归档**：

```text
PATCH /api/session/{sid} { archived: true }     # 只是隐藏：会话与消息全留，记录 state/receipt 不变
collab_archive { bid:"b_…", confirm:true }      # 手动归档（跳过上面那些门）
collab_archive { bid:"b_…", restore:true, confirm:true }   # 恢复（archived:false + 清 archivedAt）
```

- **归档 ≠ 删除**：归档路径不 `DELETE`（`selftest` 清理与 spawn 落点回滚另有用例）；归档会话仍可用 `GET /api/session?archived=true` 找到。
- 关掉自动路径：`collab.json { "archiveSpawned": false }`（手动工具仍可用）；窗口 `archiveGraceMs` 夹在 1min–1h。
- 用户自己的会话 / `collab_handoff` 对象 / requester **永不**归档；`[protected*]` 连手动工具也拒绝。

## 一点八、即时状态回执（`collab_status`，0.6.0，只读）

冻结 / 加急 / 有人问「到哪一步了」时，**不要用 `collab_wait`**（它会阻塞到有回执为止）。用：

```text
collab_status { bid:"b_…" }          # 一单（最精确）
collab_status { threadID:"t_…" }     # 该 thread 的交接单
collab_status { session:"ses_…" }    # 它发起（from.sid）或承接（claim.by）的全部未闭环 + 最近一条已闭环
collab_status { }                    # 本会话相关未闭环，≤5 条，按 updatedAt 倒序
```

每条给：`state` / `priority` / 承接（`claim.by` + 剩余租约）/ 投递（`admitted=` `seen=` `ack=n/a`）/
该目标的 `[owner-queue]` 队列项 + **第 K/N 位** / 最近一次 reply 摘要 / 已闭环时的 `receipt` / **下一步**一行。

- `canPush:false` = 目标（或其祖先）在 `protect` 名单内：**只能队列**，下一步会写
  「`collab_request_owner` 或等其下一轮」。
- **零写入**：不刷新状态（过期租约只描述「下次 refresh 会释放」，不改写）、不释放锁、不投递。
  所以它可以安全地反复问，不会把 `claimed` 的租约提前推进。
- 已闭环 → `下一步: 无需动作`；全量清单仍用 `collab_list`，阻塞等回执照旧用 `collab_wait`。

### 一点八·补：消息 thread 与聚合（`collab_threads`，0.7.0，只读）

同一对会话并行多条 thread 时（实测 7 条，6 条是 `collab_send`/`collab_reply` 建立的消息 thread），
先看清单再发消息：

```text
collab_threads { target:"ses_…" }                 # 未闭环 thread（≤20 条）
collab_threads { target:"ses_…", includeClosed:true }  # 再列最近 3 条已闭环
collab_status { threadID:"t_…" }                  # 单条详情
```

- 每行：`threadID / kind（handoff|messages）/ 状态 / 最近活动 / out= / in= / bid?`；唯一一条标 `← 建议继续`
  （最新未闭环），并给出可直接复制的下一步（消息 thread → `collab_reply {threadID}`）。
- 默认只列未闭环；已闭环的（交接单终态 / `status=answered`）要 `includeClosed:true` 才出现。
- `collab_status { threadID }` 对**消息 thread 不再报错**：返回 `kind=messages` + target + 最近 ≤5 条
  出入站摘要；只有拼错的 thread 才报「没有 thread … 对应的交接单」。
- 索引（`~/.config/opencode/collab-threads.json`）**只在该消息真的投递成功后**写：预览 / 护栏拒绝 /
  投递失败都不写；上限 500 条按 `lastAt` 淘汰、读时过滤 7 天、坏文件按空处理。两个读命令零写入。

### 一点八·再补：结构化 BLOCKED（`blocked`，0.7.0）

「卡住了」真正的信息量常常只有一句：**做哪个最小实验就能判别**。别把它埋进长文——用可选结构化字段，正文照写人话。

```text
collab_send { target:"ses_发起方", text:"[handoff] BLOCKED b_… 缺后端推送日志",
              blocked:{ need:["09:00–10:00 推送日志"],            # ≤10 条，每条 ≤120 字
                        excluded:["不是权限","不是时钟"],          # ≤20 条，每条 ≤120 字
                        minimalTest:"改房态看有没有帧：有帧=前端，无帧=后端未触发" },  # ≤200 字
              confirm:true }
```

- 三段渲染在**投递正文之后**（`需要对方：① … ② …` / `已排除：…；…` / `最小判别：…`）；承接方注入
  （spawn / 叫醒 / 重发）与 `collab_status` 同样聚合（各段 ≤3 条 + 「还有 N 条」，status 只展示最新一次 + 历史次数）。
- 有可解析 bid、`confirm:true` 且你是本单参与方（`from` / `claim.by` / `asked` / `origin`）→ 写进记录 `blocked[]`，
  **保留最近 3 次**；没有 bid / 预览 / 非参与方 / 同文去重命中（未投递）→ 只上正文，回执注明「未落库」。
  `collab_handoff` 的幂等重复（同 target + 同正文）也走这两道门，不会因为「记录已存在」而绕过。
- 超条数 / 超长 / 三段全空 → **可读拒绝**（不静默截断，0 投递 0 写入）；控制字符（含换行）剥成空格。
- **不传就逐字不变**；`state` / `claim` / `receipt` 一律不动，也不放宽任何投递许可。
- 转发一个「卡住了」的活儿给下一跳时用 `collab_handoff { blocked }`：下一跳的注入里直接有「已排除什么、该做哪个实验」。

### 一点八·再再补：契约决策（`collab_decisions`，0.7.0）

一次交付里 3 条**契约级**偏差（退出码 2→3、`room:order` 是纯事件型、断言只看末帧）全靠口头纠正、散在 3–4 个 thread：
后来人仍可能按旧契约写。把它们写进这一单的记录，谁接都能拉到：

```text
collab_decisions { bid:"b_…",
  items:[ { id:"exit-code", decision:"退出码用 3（不是 2）", rationale:"D-064" },
          { id:"room-order", decision:"room:order 是纯事件型，不参与状态断言" } ],
  confirm:true }
```

- **只有本单发起方（`from.sid`）或承接方（`claim.by`）能写**（第三方 / `asked` / `origin` 一律拒绝、0 写入）；
  读谁都能读：`collab_status { bid }`、承接方注入的一行计数、`collab_list` 行尾 `decisions=N`。
- `items` 1–10 条/次；`id` ≤40、`decision` ≤200、`rationale` ≤400 字（控制字符剥成空格）；**同一 `id` 再写 = 覆盖**
  （不追加：一个决定只留最新答案），每单上限 **20** 条——超出是**可读拒绝**，不静默淘汰。
- **不投递、不改 `state` / `claim` / `receipt` / `replies`**；`confirm:false` 零写入预览。
- 承接方注入只有一行 `本单决策 N 条（collab_status { bid:"…" } 查看）`——正文一次只读查询就能拿，不占注入预算。

## 一点九、加急（`collab_escalate`，0.6.0）

「冻结 / 停手 / 先别合」要**现在就进对方当前轮**，不是等下一轮：

```text
collab_escalate { bid:"b_…", reason:"冻结：store.ts 先别动", confirm:true }   # 默认 steer
collab_escalate { threadID:"t_…", reason:"…", mode:"queue", confirm:true }    # 显式排队
collab_escalate { session:"ses_…", reason:"…", confirm:true }                 # 直接点名会话
```

- 复用宿主的 `delivery:steer`（桌面端「引导」按钮同一机制），不造新投递；`mode` 默认 `steer`。
- 只读 agent（`explore`/`plan`）目标强制 `queue`（回执 `queue(forced)`）；目标空闲时宿主也可能降级——
  回执里的 `delivery=` 是**实际**采用的方式，不是我们请求的。
- 记录只追加 `priority:"urgent"` / `urgentAt` / `urgentReason` / `urgentBy`，**不改** `state`/`claim`/`receipt`。
- 受保护目标（含血缘）**0 条 prompt** → 写一条 urgent owner-queue 项，回执 `canPush:false` + 队列位置。
- 同 `bid + reason` **5 分钟**内重复调用只刷新 `urgentAt`、不重复投递；换措辞才是新加急。
- 没闭环就想看结果：`collab_status { bid }`（admitted / seen / 队列位置）。

## 一点十、临时冻结（`collab_freeze`，0.6.0）

「先别动」不能只靠一条消息——插件必须自己知道，否则新会话 / 新的交接还会继续往里写：

```text
collab_freeze { scope:"session", target:"ses_…", reason:"等 schema 线确认", until:"2h", confirm:true }
collab_freeze { scope:"workspace", target:"/data/project/mux", reason:"本仓暂停接管", confirm:true }
collab_freeze { scope:"bid", target:"b_…", reason:"这一单先别改", confirm:true }
collab_freeze { scope:"session", target:"ses_…", freeze:false, confirm:true }   # 解冻（幂等 no-op）
```

- `until` 默认 30 分钟、上限 30 天；相对（`"30m"`/`"2h"`/`"45s"`）或绝对 ISO 都行。**到期在读取时失效**，
  没有定时器、没有清理任务。
- 被冻结对象上的**新建**协作全部可读拒绝（0 写入）：`collab_handoff`（目标本身 / 祖先 / 目标工作区）、
  `collab_broadcast`（该工作区，spawn 前再判一次）、`collab_accept`（该单或本会话）、
  `collab_escalate`（冻结优先，加急也不行）。拒绝文案带可复制的解冻命令。
- 血缘：冻结会话会覆盖它的**子会话**（`parentID` 链，`createLineage` 同一套走查）。
- `collab_list` / `collab_status` **不受限**：只在已有行尾标 `[frozen] 冻结至 HH:MM`（截图/侧栏同样只加标记）。
- 通知一次：非受保护目标 → 1 条 `queue` prompt（不用 `steer`；`cid`/`messageId` 存进条目的 `delivery[]`）；
  受保护目标（含血缘）→ **0 条 prompt** + 一条 `priority:"urgent"` owner-queue 项。被冻会话自己的
  `context` 只提示一次（写 `notifiedAt`）。
- 存储 `~/.config/opencode/collab-freeze.json`（`{version:1,entries:[]}`，**读-合并-写** + 原子 rename +
  短锁），两个工作区同时写不会互相覆盖。
- **冻结 ≠ 归档 ≠ 删除**：不隐藏会话、不删文件、不写 permissions、不切 agent；`freeze:false` 立刻恢复。

## 一点十一、自动感知：一行提示 + 承接方协议头（0.7.0）

**需求侧**：不用等人提醒「用 collab_handoff」。`context` 注入**末尾**会有一行（每会话每 10 分钟最多一次）：

```text
协作：本工作区候选 N（collab_handoff） · 其它工作区候选 M（collab_broadcast，需提案）
```

- 只给**数量与通道**，不猜「该找谁」：要名单用 `collab_list`，要选人让 `collab_handoff` 打分或人来定。
- 单边为 0 就省略该半句；两边都 0 不出现；`awareness:"off"` 关闭（`~/.config/opencode/collab.json`）。
- 以下情况**不出现**（不是故障）：当前会话是 `[protected*]`；自己已有一笔**未闭环**交接（先处理它）；
  注入预算被未读消息占满（交接 / 队列 / 未读永远优先）。
- 只读：不写记录、不建 thread、不投递。每个 10 分钟窗口只查 **2 页**（一页本工作区数 N、一页全局数 M）；
  没有 `ctx.location.directory` 时 N=0，只显示 M；宿主报错就只显示 N。

**承接侧**：收到的交接投递 / 接管请求，**最前面几行**固定是（命令可直接执行，且执行后真的闭环）——

```text
你是承接方（bid=b_… / thread=t_…）
完成后回执：collab_reply { threadID:"t_…", text:"[handoff] DONE b_… <摘要>", confirm:true }
阻塞回执：collab_reply { threadID:"t_…", text:"[handoff] BLOCKED b_… <缺什么>", confirm:true }
```

跨工作区（peer，没有可用 thread）第二行是
`完成后回执：[handoff] DONE|BLOCKED b_… <摘要>（把这一行写进 collab_send 的 text 发给发起方）`。
「回执」才是完成：只在会话里说「做完了」既不会被采纳，也不会自动闭环——闭环**只认**正文里的
`[handoff] DONE|BLOCKED <bid>` 行；`collab_reply` 没有 `kind` 参数，`text` 是必填，别省（协议头里的
`①领取 → ②回执 → ③只分析=未完成` 三步照旧）。

## 一点十二、对接人 `origin`：转发链不丢 A（0.7.0）

A → B → C 时，B→C 的记录 `from` 只能是 B。没有 `origin` 时 C 遇阻塞只能回 B、B 再转 A（实测 4 跳）；
现在记录带一个可选的 `origin`（真正的链头），C 一眼看到 A，阻塞时把 `[handoff] DONE|BLOCKED b_…` **直接发给 A**
就闭环（2 跳）。边界：只有本单**发起方或对接人**能闭环（发给第三方仍是普通 `request`），
且受保护投递规则不变（`origin` 指向 `[protected*]` 时照旧拒投）。

```text
你是承接方（bid=b_… / thread=t_…）
完成后回执：<…>
对接人（非本单发起方）：ses_A @ /data/project/muke-interface
```

- **不用手填**：`collab_handoff` / `collab_broadcast` 的 `origin` 缺省时，若当前会话是某条**未闭环**交接的
  承接方（`claim.by = 本会话`），自动继承该记录的 `origin ?? from`；否则就是本会话。
  第一跳（自己就是链头）不写、不显示；`origin == from` 时输出与旧版逐字一致。
- 显式 `origin`（`ses_…` 或别名）永远优先，用来**覆盖**继承；未知别名 = 可读拒绝、0 写入、0 投递。
- `collab_send` 的 `origin` **只影响正文**（首行加同一行，不写记录、不继承）——转发一段话时用。
- `directory` 是尽力而为：继承时沿用上一跳记录里的目录，显式 sid 时向宿主要一次（失败只显示
  `(未知目录)`，不抛）。
- 只读视图：`collab_status` 头部 `origin=ses_… @ <dir>`；`collab_list` 行尾 ` via ses_…`。
- `origin` 只是展示：指向 `[protected*]` 也不会产生任何投递，护栏不因它放宽。
- 人工转达时照三行写：`提案：<路径>` / `bid：b_…` / `对接人（非本单发起方）：ses_… @ <dir>`。

## 一点十三、会话契约与四段注入（0.9.1；0.9.2 移除 `[scope]`）

主线 / 边界 / 进度 / 待办过去只活在对话里：会话 323 轮、人类只说 6 句时，主线 10.8h 零推进、零提醒；
旧注入展示一次就注销，compaction 后什么都不剩。0.9.1 把任务层写成契约文件，并**每轮**重新注入。

### 怎么用（三条命令）

```text
# 1) 主线：有 Trellis 任务时会自动解析；没有就手工写 + 确认一次
collab_mission { action:"get" }
collab_mission { action:"set", oneLine:"排钟 B4 接线", inScope:["排钟"], outOfScope:["ws集群实施"], handoffTo:{"ws集群实施":"ses_…"} }
collab_mission { action:"confirm", by:"human" }

# 2) 进度：先规划，再用证据点亮（没有证据不亮）
collab_progress { action:"add", milestone:"M1", title:"双写验证", confirm:true }
collab_progress { action:"light", milestone:"M1", evidence:"commit:<sha>", confirm:true }

# 3) 待办：close 必填 evidence；suspend 必填 wakeWhen
collab_todo { action:"add", subject:"decide dev/prod 键空间", blockingOn:"me", confirm:true }
collab_todo { action:"suspend", id:"T2", wakeWhen:"等 owner 回 D3", confirm:true }
collab_todo { action:"close", id:"T1", evidence:"test:reports/e2e.txt", confirm:true }
```

### 注入长什么样（每轮，硬上限 12 行）

```text
[mission] 排钟 B4 接线 · .trellis/tasks/11-19-b4-wiring [未确认]
  边界: 做 排钟 · 不做 ws集群实施 · 状态 active · 推进于 3.1h 前
  确认: collab_mission { action:"confirm", by:"<你>" }
[todo] 10 open · 4 需要你 · 2 等对方 · 最老 T2 6.2h · 还有 7 条
  T2 decide dev/prod 键空间 → 需要你
  T3 reply t_mwnmtb97 D1 记入 PRD → 等 ses_e176…
[progress] 2/5 · 下一里程碑 M3「双写验证」需要 evidence
```

- 顺序固定：`mission ≤3 · todo ≤4 · drift ≤2 · progress ≤2`；放不下的段落**整段丢弃**；
- **每轮重算、不写 `injected[]`**：第二轮、第三轮仍能看到 `[mission]` 与 `[todo]`；
- 0.9.2 删掉了 `[scope]` 小节（连同关键词/别名匹配）：边界只在 `[mission]` 作为**声明**展示，
  接单时由你自己在 `collab_accept` 的 `scopeCheck` 里判断这条是否在边界内；
- `[drift]` **仅触发时出现**（0.9.3）：连续 5 轮无主线动作 / 主线挂起 > 2h / 挂起 24h 未醒 / 上次未处置；
  必须用 `resume` / `block` / `done` 回答，见「一点十五」；
- `[未收尾]`：上一轮结束时 `doing` 且本轮前没被更新的 todo 会被标出——插件**没有 idle 钩子**，
  这是下一轮回溯，不是「空闲时写入」；
- 契约存 `~/.config/opencode/collab-contract/<sid>.json`，只读不建文件，写才 tmp+rename；
  `COLLAB_CONTRACT_DIR` 可覆盖（测试）。

### 别做

- 不要用 `collab_progress` 点亮「我觉得做完了」——没有 evidence 会被拒绝，硬凑一个不存在的 commit 也会被拒；
- 不要 `suspend` 一条没有唤醒条件的待办（会被拒绝）：写「等谁/等什么」；
- 不要手改 `confirmedBy` 来绕确认：`set` 覆盖必须 `reconfirm:true` + `by`，这是为了让「谁改的主线」可追溯。

## 一点十四、协作闸门：接单前自己表态（0.9.2）

排钟那晚：13:00 → 00:52 的主要精力进了 ws 集群，22 个工具**没有一个会拒绝**越界动作。

但「插件猜越界」走不通：初版用关键词/别名匹配，复核当场把 `排钟 Redis 缓存键设计` 判成越界
（`redis` 既是 ws 集群别名，也是排钟缓存键的词）。**结论：插件不判断，只逼你表态并记录。**

### 什么时候必须表态

只有当**你自己的** `mission.outOfScope` 非空、而且你要 `collab_accept` 接单时：

```text
collab_accept { bid:"b_…", confirm:true,
                scopeCheck:{ inScope:true } }                       # 在边界内
collab_accept { bid:"b_…", confirm:true,
                scopeCheck:{ inScope:false, reason:"本会话主线是排钟" } }  # 在边界外 → 被拒
```

| 情况 | 结果 |
|---|---|
| 缺 `scopeCheck` | **拒绝**：文案给两种可复制调用 + override 形式（插件不做语义判断） |
| `inScope:true` | 正常接单；写 audit（`verifiedBy:"model"`） |
| `inScope:false` | **拒绝接单**：给 `handoffTo`；写 audit（`inScope:false`） |
| `inScope:false` + 人类 `override` | 放行；写 audit（`verifiedBy:"override"`） |
| `outOfScope` 为空 / 没契约 | 不需要表态，行为与 0.9.1 完全一致 |

- `override:{ reason, approvedBy }` 两者必填，`approvedBy` **不得以 `ses_` 开头**；单独给 override 而没有
  `scopeCheck` 仍算未表态；
- 拒绝时记录**零变化**（state / claim / asked / attempts / lock 全不动）；「已被领取」「spawn 自领 ACK」
  「已闭环 / 已过期」都不经过闸门；
- `collab_broadcast` / `collab_handoff` **永不要求表态、永不拒绝**（派活是清账手段）；
  `collab_reply` / `collab_send` 不校验（回复不扩大边界）。

### 溢出只是提醒

`open todos ≥ 8`（open/doing/blocked/suspended）时，`accept` / `broadcast` / `handoff` 的返回**末尾**多一行，
不拒绝、不改状态、不写 audit：

```text
[溢出提醒] 你已有 8 条协作待办；若这次接单/派活会把它们挂起，先处理再继续。
```

### 审计

每次表态一行 `~/.config/opencode/collab-audit.jsonl`：

```json
{"at":0,"sid":"ses_…","kind":"accept","bid":"b_…","inScope":true,"reason":"排钟主线内","verifiedBy":"model"}
```

未表态的拒绝、溢出提醒、`gate:"off"`、预览都不写。写失败只记日志、不阻断动作。

### 误伤 / 回滚

```json
// ~/.config/opencode/collab.json
{ "gate": "warn" }
```

- `enforce`（默认）→ `warn`（拒绝降为提示，表态照常审计）→ `off`（完全跳过：不要求、不拒绝、不提醒、不写 audit）；
  改完即时生效（配置按 mtime 重读）；
- 模型自己判断错了（把边界内的活儿说成 outOfScope）→ 改口重发 `scopeCheck:{ inScope:true }`；
  真被闸门卡住且必须做 → 找人类批 `override`（留痕），不要用 `gate:"off"` 绕过。

### 别做

- 不要以为闸门能拦 shell：跨仓写仍然只能靠自觉 + 只读约束；
- 不要用 `gate:"off"` 当日常配置——临时降级用完改回 `enforce`；
- 不要把 `override` 当「先接了再说」的快捷键：它要求人类批准，且每一笔都留审计行。

## 一点十五、漂移三选一 + 挂起唤醒（0.9.3）

主线完结后没人给你下一项、或者「等 owner 批」的挂起永远没人再提——这两种「静悄悄停摆」由 `[drift]` 顶出来。

### 触发（只有这四条）

```text
连续 5 轮无 mainline evidence（progress 点亮 / mainline todo 关闭 / 提交证据）
主线 state=suspended 且挂起 > 2h
suspended（或已 drifted）的 wakeWhen 到期：kind="time" 到点，其余 24h 兜底
上一轮 [drift] 没被回答 → 继续出现并加 [未处置]
```

- 每轮最多 2 行，不触发时整段不出现；第 4 轮安静、**第 5 轮出现**（当前请求也计入）。
- `[未处置]` = `turn.driftAt` 仍非零：光是「继续干活」不会清掉它。

### 三选一（必须落账）

```text
# 继续：给下一步（会写成/更新一条 mainline doing 待办，并收尾旧的挂起/到期行）
collab_mission { action:"resume", next:"接线 M3 双写验证", confirm:true }

# 记阻塞：等谁、为什么（会建一条 suspended mainline 待办，wakeWhen={kind:"manual"}）
collab_mission { action:"block", on:"ses_other", reason:"等 owner 批 D3", confirm:true }

# 完结：必须已经有 next-up 占位，否则拒绝
collab_todo { action:"add", kind:"mainline", subject:"next-up: 接手 11-21", confirm:true }
collab_mission { action:"done", confirm:true }
```

- `done` 只看 `kind:"mainline" && status:"open"`：`doing` 不算占位；`set { state:"done" }` 走同一校验。
  校验只在**迁移那一刻**发生：之后占位被关掉不会回滚 `done`，下一次 `[drift]` 会重新问。
- `block` 每次重复会复用同一条挂起待办，不会把列表撑大；重新 block 会重置 `parkedAt`（2h 计时重新起算）。

### 挂起必须给唤醒条件

```text
collab_todo { action:"suspend", id:"T2",
              wakeWhen:{ kind:"reply", ref:"ses_e176…" }, confirm:true }   # 等回复
collab_todo { action:"suspend", id:"T2", wakeWhen:{ kind:"time", at:1795200000000 } }  # 截止（必须未来）
collab_todo { action:"suspend", id:"T2", wakeWhen:{ kind:"manual" } }        # 无自动触发源（仍受 24h 兜底）
```

- 缺 `wakeWhen`、`time` 给过去时间、`reply`/`decision` 缺 `ref` → 直接拒绝；
- 0.9.1 的自由文本仍然有效（按 manual 处理，显示 `suspended(等 <原文>)`）；
- **`manual` 不是「永久免打扰」**：它只表示没有 reply/decision/time 这类可自动观察的触发源，
  仍受 **24h 兜底**——24h 未醒同样转 `drifted` 并进 `[drift]`；
- 到期 → `status:"drifted"`（`[todo]` 显示 `挂起到期`、`[drift]` 说明原因），**绝不自动关闭**：
  要么 `resume` 重新评估（会顺手关掉旧的挂起行），要么重新 `suspend`，要么 `close`（带 evidence）。
- `defer` 不能用在挂起/到期项上——那不是「推迟」，是让活儿消失。

### 别做

- 不要用一句「我不再回执」当停机声明：没有 `done` + next-up 占位，`[drift]` 会一直问；
- 不要把 `block` 当免打扰开关：主线挂起超过 2h 同样进 `[drift]`（这是设计，不是 bug）；
- 不要给挂起项随便写一个过去的时间来「静音」——会被拒绝。

## 一点十六、决策与角色（0.9.5）

同一个决策被反复重开 19 次、24 条交接的 `decisions[]` 全空——因为决策没有载体。本版把它做成 `D1`/`D2`：
**写在账本里，owner 关掉，双方都看得见**。

### 什么时候用

- 一个**选择**出现，且答案会影响后续实现（退出码用 2 还是 3、事件型还是断言型、基线分叉以谁为准）；
- 你已经问过第二遍（同问会被去重，逼你回看已有 `D#`）；
- `[conflict]` 出现时**自动**开决策，你只需要回答或作废。

### 开 / 答 / 作废

```text
# 开：key 是 threadID（t_…）或交接单（b_…）；thread 没有 handoff 记录也能开
collab_decide { action:"open", key:"t_mwoy…", question:"退出码用 2 还是 3",
                options:["用 2（沿用旧约定）","用 3（新约定）"], confirm:true }

# 答：只有 owner 能答（非 owner 会被拒绝，0 写入）；已回答再答会被要求先 supersede
collab_decide { action:"answer", key:"t_mwoy…", id:"D1", answer:"用 3", confirm:true }

# 作废：任何一方都可以，但必须写原因
collab_decide { action:"supersede", key:"t_mwoy…", id:"D1", reason:"方案已被 D3 取代", confirm:true }

# 看：只读；省略 key = 本会话作为提问方/owner 的全部 open
collab_decide { action:"list", key:"t_mwoy…" }
```

### 硬规则

- **owner 独占关闭**：提问方不得代答；`owner` 缺省 = 契约里的 `decider` → 发单方（thread 发起人 / 交接单 `from.sid`）。
- **提问方是当事人**：`askedBy` 单独记，提问方在 `[decide]` 里看得到、能 `supersede` 撤回，但 **answer 只能 owner**。
- **同问不重复**：NFKC + 去空白/标点/小写后 hash 相同且仍 open → 拒绝，返回 `已有同问决策 D3 open, wait ses_x`。
- **同一 key 手工 open ≤ 3**（D9）：第 4 条拒绝，先 `answer` 或 `supersede`。`conflict` 决策有**单独配额**，手工满了也能升级。
- **`D#` 每个 key 独立**：注入写成 `D1@t_…`；`decision:D1` 跨 key 重名会报歧义，写 `decision:t_…#D1`。

### 角色（只声明，不推断）

`[role:requester+verifier] 你发单；你验收` / `[role:implementer] 你负责实现；实现选择请交 decider` ——
**并入 `[mission]` 首行**，不单独占行。

- 角色是**声明**：`implementer` 的实现选择属于 `decider`，`requester` 的实施交给 `implementer`——这是约定，不是插件判定；
- **插件不对消息正文做任何关键词/子串匹配**（0.9.2 起零语义推断）：它不会因为你说「你来决定」「帮我改一下」
  就给你贴角色建议；判断由你自己做；
- 硬拒绝只发生在闸门层（越界 / 冻结 / protect）。

### `[conflict]` → 决策 → 该项目只读（有逃生口）

基线分叉（两侧在不同维度各自超前）时，插件自动开一条 `origin:"conflict"` 的决策：
`question = 基线分叉：<维度>`，`options = 以我方为准 / 以对方为准 / 重新测量`，
`owner = decider`（没有 decider 时 = **收到分叉的本会话**，不把提出分叉的对端设为裁决者）。
**决策关闭前该 thread（或该交接单）不再产生新消息**（`collab_send`/`collab_reply`/`collab_handoff` 可读拒绝）。

- **逃生口**：该 thread 的任一方都能 `supersede` 解除；**24h 未回答自动作废**（`by=system`），不会永久只读；
- 不要在 thread 里继续争论——那正是这个开关要停掉的行为；有分歧就 `answer` 或 `supersede` 后重开。

## 一点十七、人类决策清单（`collab_decision_inbox`，0.9.7，只读）

决策账本只有当事人看得见（`[decide]` 注入 + `collab_decide list {key}`）。人类问「现在有什么在等我」时，
不需要逐个会话翻：

```text
collab_decision_inbox { }
collab_decision_inbox { owner:"ses_e176…" }   # 只看等这个会话的
```

输出（最老在上）：

```text
待决策 3 条（冲突 1） · 最老 4.2h
  t_mwlp…#D3 · 等 ses_e176… · 4.2h · dev/prod 键空间是否隔离
  b_1bb1…#D1 · 等 ses_edc3… · 1.1h · ⚠冲突（TTL 剩 22.9h） · 客户端增量帧的判据
  t_mwnm…#D2 · 等 人工 · 18m · 是否回退前缀隔离
共 3 条 · 其中冲突 1 条
```

- **只读**：不 answer / supersede / 投递 / 排队；账本不存在就回「无待决策」，**不会创建目录**。
- **回答仍在会话里**：看板点一行只 `tabs.open(该决策 owner)`；进去用 `collab_decide { action:"answer" }`。
- 冲突行的 TTL 是 24h 自动作废的剩余时间；已过期不显示 TTL（但也不会被清单隐藏）。
- owner 不是 `ses_…`（例如人工）→ 显示 `人工`，看板里不可点。

## 一点十八、投递节奏与增量（0.9.6）

消息不是越勤越好：实测 p50 间隔 20s、最长 151 条连续（<2min），69% 是完整状态镜像，**纯短回执 0 条**。
所以从 0.9.6 起有两条规则 —— **2 分钟合并** 与 **无增量不发**。

### 什么时候会自动合并

非紧急消息按 **target 会话**进窗口（默认 `windowMs=120000`），窗口从**第一条**起算，到期合并成 **1 条**
（`items[]`，每条保留自己的 `sentAt` 与 thread 顺序）：

```text
collab_send { target:"ses_…", kind:"note", threadID:"t_…", text:"…", factIds:["F3"], confirm:true }
  → 已进入投递窗口 → …  position=3  flush=12:02:00  window-dedupe=新条目
```

回执里**没有** `delivery` —— 投递发生在 flush，`collab_wait {threadID}` 在 flush 后才有内容。
同一 `thread + factId`（或同 thread 同一句话）在窗口内**合并为一条**（保留最后一条，位置不变）。

### 什么时候立即发（直通，不进窗口）

| 情况 | 为什么 |
| --- | --- |
| `collab_escalate` | 加急承诺 <10s |
| 结构化 `blocked` | 告警不是状态镜像 |
| 目标在 `protect`（含血缘） | 缓冲不能变成「延迟进入封闭线」的通道 |
| 带 `bid` 的交接单（`collab_handoff` / 回执） | 一个 `cid` 只能 ack 一单 |
| `force:true` | 「我知道重复，现在发」 |
| `windowMs:0` | 回滚开关（逐条投递） |

### 「无增量不发」怎么判定（插件只看结构化信号）

四类全为否才不发：**新事实**（`factIds` 里有没发过的 id）· **状态变化**（todo/里程碑/主线指纹变了）·
**本轮证据**（`collab_progress` 点亮）· **回答未答问题**（`kind=reply` 且 thread 仍是 open）。
`kind=request`、结构化 `blocked`、正文含 `[handoff]`、`force:true` **一律算增量**（不做正文关键词匹配）。

不发时：

- **不投递、不写 thread、不写消息历史**；
- `collab_status`（无参）多一行：`无增量抑制: N 次（最近 …）`；
- 要真发：`force:true`，或先留下结构化增量（`collab_fact settle` / `collab_todo` / `collab_progress`）。

### 你要改的行为习惯

- **别再发状态镜像**（「还在跑」「同上」「已同步」）：这类消息现在不产生消息。真有新信息就 `collab_fact settle` 一条；
- **增量是「对端」维度的**：同一个事实先告诉 B、再告诉 C —— **两条都会发**（每个对端各收一次）；
  只有「同一个对端」已经收到过才会抑制。多对端并行时不要以为「说过一次就够了」；
- 纯短回执（「收到」）不必发 —— 不发就是正确回执，需要留痕时用 `collab_fact`；
- 要立刻送达就 `collab_escalate`（或 `force:true`），不要用重复 `collab_send` 刷屏；
- 窗口失败（宿主 5xx）时条目**留在缓冲区**重投，不会丢；超过 5min 的投递记 `late_count`。

### 定时与补投

缓冲区是文件（`~/.config/opencode/collab-pacing.json`），不是进程变量：定时器 `unref`，**每轮 `context` 注入
先补投到期窗口**（休眠 / 重载 / 崩溃后都一样）。所以「窗口里的消息没到」先看 `collab_status` 的「投递窗口」行，
再等下一轮注入，不要重发。

### 回滚

`collab.json` → `"windowMs": 0` + `"suppressNoDelta": false`（恢复 0.9.5 逐条投递）。

## 二、同工作区（local）


```text
1) collab_handoff { text:"<要做什么 + 相关文件路径>", expected:"implement", confirm:true }
   → 返回 threadID；不传 target 时按匹配分选人（只有一个候选则直投）
2) 对方处理；需要全文时 collab_inbox
3) 对方 collab_reply { threadID, text, confirm:true }
4) 你 collab_wait { threadID, timeoutMs }
```

## 三、跨工作区（peer）

```text
0) 先写对端提案：<目标仓>/docs/issues/{bugs,fix,feat}-<name>.md（唯一允许的跨仓写）
1) collab_broadcast {
     workspace: "/data/project/muke-interface",
     issuePath: "docs/issues/fix-x.md",
     expected: "implement" | "review" | "research",
     confirm: true
   }
   → bid；无候选 ≥80 时会 spawn 一个 explore（只读）并投交接请求
2) 对端 ACCEPT 后处理；跨 location 不能用 thread，必须用消息回执
3) 对端：collab_send { target:"<发起方完整 sid>", text:"[handoff] DONE|BLOCKED <bid> <摘要>", confirm:true }
4) 你：collab_inbox 读回执；或等租约到期后由插件只读提取对端结论自动闭环
```

交接包模板（写进 `text` 或交给对端时）：

```text
[collab:<from>] <一句话结论>
提案：<目标仓相对路径>
范围：<前端/后端/跨工作区>
期望动作：<复核 / 实施 / 仅确认>
回执：collab_send { target:"<发起方 sid>", text:"[handoff] DONE|BLOCKED <bid> <摘要>", confirm:true }
边界：只写了提案，未改你仓代码、未动 git 历史、未 push
```

## 四、权限与升级（两根杠杆，别混）

| 需求 | 用什么 | 说明 |
| --- | --- | --- |
| 让对端**能回执** | `collab_grant` | 只加 5 条 `collab_*`，会话仍**只读** |
| 让对端**能改代码** | `collab_promote` | 切 agent 到 `build`，可 `revert` 还原 |
| `expected:"review"` | **永不 promote** | 研判只需要回执能力 |

- `allowWrite:false`（默认）时 `grant`/`promote` 会被拒绝；需要时在插件配置里传
  `options.allowWrite:true`。
- 两者共用台账 `~/.config/opencode/collab-grants/<sid>.json`，互不覆盖。

## 五、排障清单（按出现频率）

| 现象 | 真实原因 | 处置 |
| --- | --- | --- |
| 对端收不到/看不到工具 | 该会话没有 `collab_*` 权限（权限是**项目级** `opencode.json`） | 对自建会话 `collab_grant`；或在本仓配置 `agents.explore.permissions` |
| 会话建出来没反应 | 创建时缺 `location.directory` → 落在 `/root`，插件不加载 | 建会话必须带 `{"location":{"directory":"<abs>"}}` |
| 发布 403 `installation does not exist` | **npm scope ≠ 仓库 owner** | scope 必须与 owner 登录名逐字一致（`inf-studio` 不是 `info-studio`） |
| `Duplicate plugin ID: collab` | 项目内 `.opencode/plugins/collab.js` 与全局包同时加载 | 二选一：删本地副本或移除包 |
| 改了插件不生效 | 本地文件会热重载；**npm 包插件版本不会热重载到已运行会话** | 重启 OpenCode 或新开会话；用 `collab_report` 预览里的「版本」确认运行时版本 |
| `collab_wait` 立刻报「没有 thread」 | thread 存储按 `location` 隔离 | 跨仓改用消息回执，不用 thread |
| 交接卡在 `claimed` | 对端只分析、没调用工具 | 租约到期自动提取结论；或 `collab_promote` 后重发 |
| 不知道一单到哪一步 / 要不要催 | 查状态、等待、加急是三件事 | 查：`collab_status { bid }`（非阻塞、零写入）；等：`collab_wait`；催：`collab_escalate { bid, reason, confirm:true }`（默认 steer，受保护目标自动转队列） |
| `collab_broadcast` 报「就是当前工作区」 | 同仓广播（0.4.0 起拒绝） | 改用 `collab_handoff { text, confirm:true }` |
| 受保护线收不到我的请求 | 投递对它一律拒绝（设计如此） | `collab_request_owner` 排队；对方下次运行时才会看到 |
| 广播重复拉起会话 | 重复广播且 `bid` 不同（提案内容/mtime 变了） | 改提案后重新广播是预期行为；不要为同一内容反复广播 |

## 六、硬约束

1. 不向 `[protected]` / `[protected-child]` 投递或改权限（保护名单由 `collab.json` 的 `protect`（+ `options.protect`）与侧栏「保护/解除保护」管理；内置硬名单已清空，0.11.2 起）。
2. 不打断：默认 `queue`；`steer` 仅显式；插件不提供 `interrupt`。
3. 不删除任何会话；自建会话也留给 owner 处置。
4. 跨工作区只写 `docs/issues/**`；对端 git 一律只读。
5. 一次交接只发一条；超时只提醒一次，不重投。
6. `collab_broadcast` 只用于**跨工作区**：`workspace` 解析后等于当前工作区会直接报错（改用 `collab_handoff`）。
7. 给受保护会话只用 `collab_request_owner` 排队，不要尝试任何形式的投递/中转。

## 六点五、遇到异常怎么办（缺陷上报 + 挂起监控）

协作失败**不要静默重试或放弃**：0.1.3 起插件自己会留证据，你只需要把入口用起来。

### 自动（你什么都不用做）

工具抛出**非参数校验类**异常（未捕获异常 / 护栏与指令冲突 / 投递 5xx / 提取失败）时，插件会：

1. 写 `~/.config/opencode/collab-reports/<signature>/<ts>.json` + 同名 `.md`（issue 草稿）；
2. 若 `collab.json` 配了 `report: { to: "<alias|ses_…>" }`，再投一条 `note`（`queue`）给维护方；
3. 在错误文案末尾追加一行入口提示（受保护目标只落盘，不投递）。

同签名 **1 小时最多 1 条**；证据是字段白名单（版本/工具/分类/错误名与消息≤2KB/stack 前 5 帧/短 id/
工作区/记录快照），**不含正文、文件内容、token**。

### 手动（自动判定没覆盖到时）

```text
collab_report { note:"回执被 protect 拒绝，bid=b_…（复现步骤：…）", bid:"b_…", confirm:true }
```

- `confirm:false` 只预览签名与目录，不写盘；
- 同一个 note 1 小时内重复调用不会重复写文件（返回「未新增文件」）；
- 只写证据 + 一条 note，**不改变任何协作状态**（不领取、不闭环、不改记录）。

### 挂起怎么看

`collab_list` 与每次 `context` 注入各带一次「挂起提醒」（同 `(session, class, bid)` 只提示一次）：

| 类 | 含义 | 你能做什么 |
| --- | --- | --- |
| `open-stale` | `open` 超 1h 没人领 | 重新广播 / 显式指定 target |
| `claimed-lapsed` | 领取后超租约没确认 | 顺延下一候选 / 人工指定 |
| `acked-stale` | `acked` 静默超 2h | 发起方只读提取承接方最后一条回答收口 |

### 维护方（只有维护方会话需要做）

```bash
node scripts/collab-triage.mjs --dry-run                  # 看待处理签名
node scripts/collab-triage.mjs                            # 生成 docs/issues/bugs-collab-<sig>.md
node scripts/collab-triage.mjs --notify collab-maintainer  # 额外补投一条 note（需 COLLAB_SERVER_URL）
```

幂等、文件锁、`--since` 过滤；维护方会话还会在 `context` 注入/`collab_list` 看到「未处理缺陷上报 N 条」。

### 不是缺陷（不用上报）

参数校验错误（空 `text` / 非法 `bid` / 未知 target）、对端不跑、目标在 `protect` 内
（受保护回执见 pull 模式，§三）。

## 七、安装与升级

```bash
opencode plugin add @inf-studio/collab@<ver>     # GitHub Packages（需 @inf-studio scope 读权限）
opencode plugin list                              # 确认已装
opencode api get "/api/plugin?location%5Bdirectory%5D=$PWD"   # 无 failed
```

```jsonc
// ~/.config/opencode/opencode.json（需要写能力时）
{ "plugins": [{ "package": "@inf-studio/collab@<ver>", "options": { "allowWrite": true } }] }
```

`~/.npmrc`：`@inf-studio:registry=https://npm.pkg.github.com`（安装方需带 `read:packages` token）。
