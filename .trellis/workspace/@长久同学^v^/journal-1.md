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
