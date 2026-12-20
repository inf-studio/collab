import {
  ARCHIVE_GRACE_MAX_MS,
  ARCHIVE_GRACE_MIN_MS,
  ARCHIVE_GRACE_MS,
  BUILTIN_PROTECT,
  CONFIG_PATH,
  DEFAULTS,
  DEDUPE_WINDOW_MAX_MS,
  DEFAULT_READONLY_AGENTS,
  LEGACY_ALIAS_PATH,
  LOCK_WAITER_TTL_MAX_MS,
  LOCK_WAITER_TTL_MIN_MS,
  PACING_WINDOW_MAX_MS
} from './constants.ts';
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname } from 'node:path';
import { errText } from './log.ts';
import type { CollabConfig } from './types.ts';
import { asObject, clamp, dedupe, readJsonFile } from './util.ts';

/** Read `collab.json` + `collab-aliases.json` + `ctx.options` into one value. */
export function loadConfig(options: unknown): CollabConfig {
  const fromOptions = asObject(options);
  const file = asObject(readJsonFile(CONFIG_PATH));
  const legacyAliases = asObject(readJsonFile(LEGACY_ALIAS_PATH));

  // Priority (low → high): built-in defaults < ctx.options < CLI alias file < collab.json
  const aliases: Record<string, string> = {
    ...asObject(DEFAULTS.aliases),
    ...asObject(fromOptions.aliases),
    ...legacyAliases,
    ...asObject(file.aliases)
  };

  const autoDeliver =
    typeof file.autoDeliver === 'boolean'
      ? file.autoDeliver
      : typeof fromOptions.autoDeliver === 'boolean'
        ? fromOptions.autoDeliver
        : DEFAULTS.autoDeliver;

  const maxInject = clamp(file.maxInject ?? fromOptions.maxInject ?? DEFAULTS.maxInject, 1, 10);

  // R8: writing to another session (permission patch / agent switch) is opt-in.
  // Default `false` keeps a freshly installed package read-only.
  const allowWrite =
    typeof file.allowWrite === 'boolean'
      ? file.allowWrite
      : typeof fromOptions.allowWrite === 'boolean'
        ? fromOptions.allowWrite
        : DEFAULTS.allowWrite;

  // `protect` is additive across the built-in list (currently empty), ctx.options
  // and `collab.json`; the sidebar protect/unprotect actions edit the file's
  // `protect` array directly (see `setDirectProtect`).
  const protect = dedupe([
    ...BUILTIN_PROTECT,
    ...(Array.isArray(fromOptions.protect) ? fromOptions.protect : []),
    ...(Array.isArray(file.protect) ? file.protect : [])
  ]);

  // Read-only agents are additive too: the built-in pair can never be removed,
  // so a config edit cannot accidentally allow `steer` into `explore`/`plan`.
  const readonlyAgents = dedupe([
    ...DEFAULT_READONLY_AGENTS,
    ...(Array.isArray(fromOptions.readonlyAgents) ? fromOptions.readonlyAgents : []),
    ...(Array.isArray(file.readonlyAgents) ? file.readonlyAgents : [])
  ]);

  // R5 (defect self-reporting): `report.to` is the maintainer session — an alias
  // or a `ses_…` id. Absent = evidence files only, no delivery. `report.enabled:false`
  // keeps writing evidence but turns the delivery off (rollback switch, design §6).
  const reportFile = asObject(file.report);
  const reportOptions = asObject(fromOptions.report);
  const reportTo = String(reportFile.to ?? reportOptions.to ?? '').trim();
  const reportEnabled =
    typeof reportFile.enabled === 'boolean'
      ? reportFile.enabled
      : typeof reportOptions.enabled === 'boolean'
        ? reportOptions.enabled
        : undefined;

  // 0.5.0: auto-archive of spawned sessions. `archiveSpawned:false` is the
  // rollback switch (the manual `collab_archive` tool keeps working);
  // `archiveGraceMs` is clamped so a typo cannot archive a session still in use.
  const archiveSpawned =
    typeof file.archiveSpawned === 'boolean'
      ? file.archiveSpawned
      : typeof fromOptions.archiveSpawned === 'boolean'
        ? fromOptions.archiveSpawned
        : DEFAULTS.archiveSpawned;
  const archiveGraceMs = clamp(
    file.archiveGraceMs ?? fromOptions.archiveGraceMs ?? ARCHIVE_GRACE_MS,
    ARCHIVE_GRACE_MIN_MS,
    ARCHIVE_GRACE_MAX_MS
  );

  // 0.6.0 (R1): the waiter heartbeat TTL. Clamped so a typo (`600` = 0.6s, or a
  // week) cannot either reap a working queue or keep a dead waiter forever.
  // A misspelled value (`"10m"`, `"60000"`) falls back to the default: `clamp()`
  // would turn NaN into the *minimum* (1 minute), silently reaping live queues.
  const rawWaiterTtl = file.waiterTtlMs ?? fromOptions.waiterTtlMs;
  const waiterTtlMs =
    typeof rawWaiterTtl === 'number' && Number.isFinite(rawWaiterTtl) && rawWaiterTtl > 0
      ? clamp(rawWaiterTtl, LOCK_WAITER_TTL_MIN_MS, LOCK_WAITER_TTL_MAX_MS)
      : DEFAULTS.waiterTtlMs;
  // R2: the `context`-hook half of the heartbeat is a rollback switch, not a
  // number — the tool-call half always runs (it is a write path by definition).
  const waiterHeartbeat =
    typeof file.waiterHeartbeat === 'boolean'
      ? file.waiterHeartbeat
      : typeof fromOptions.waiterHeartbeat === 'boolean'
        ? fromOptions.waiterHeartbeat
        : DEFAULTS.waiterHeartbeat;
  // R5: `0` disables content de-duplication; anything else is a window in ms.
  const dedupeWindowMs = clamp(
    file.dedupeWindowMs ?? fromOptions.dedupeWindowMs ?? DEFAULTS.dedupeWindowMs,
    0,
    DEDUPE_WINDOW_MAX_MS
  );

  // 0.7.0 (R5): the awareness hint is on by default (`line`); only the exact
  // string `off` turns it off. A typo falls back to the default instead of
  // silently disabling a feature the operator did not ask to lose.
  const rawAwareness = file.awareness ?? fromOptions.awareness;
  const awareness: 'line' | 'off' = rawAwareness === 'off' ? 'off' : DEFAULTS.awareness;

  // 0.8.0 (`board2-actions`): the action row is on by default; only an explicit
  // boolean turns it off (a typo must not silently remove a shipped feature).
  const rawBoardActions = file.boardActions ?? fromOptions.boardActions;
  const boardActions = typeof rawBoardActions === 'boolean' ? rawBoardActions : DEFAULTS.boardActions;

  // 0.9.0 (`11-20-collab-store`, R4): the storage mode. Only the exact string
  // `json` turns the projection off — a typo (`"jsom"`, `false`, `0`) falls back
  // to `sqlite` instead of silently changing where the truth lives. `dbPath`
  // must be a non-empty string for the same reason (a bad path would degrade
  // every write to "index unavailable" without saying why).
  const rawStorage = file.storage ?? fromOptions.storage;
  const storage: 'sqlite' | 'json' = rawStorage === 'json' ? 'json' : DEFAULTS.storage;
  const rawDbPath = file.dbPath ?? fromOptions.dbPath;
  const dbPath =
    typeof rawDbPath === 'string' && rawDbPath.trim()
      ? rawDbPath.trim().replace(/^~(?=\/|$)/, homedir())
      : DEFAULTS.dbPath;

  // 0.9.2 (`11-20-collab-gate`): the collaboration gate. Only the exact strings
  // `warn` / `off` downgrade it — a typo (`"of"`, `false`, `0`) falls back to
  // `enforce`, because silently disabling a guard is the one failure mode a
  // rollback switch must not have. There is no keyword / alias table: the gate
  // never infers a boundary from text (the session states it on `collab_accept`).
  const rawGate = file.gate ?? fromOptions.gate;
  const gate: 'enforce' | 'warn' | 'off' =
    rawGate === 'warn' || rawGate === 'off' ? rawGate : DEFAULTS.gate;

  // 0.9.6 (`11-20-collab-pacing`, R1/R2/R3): the batching window + the two
  // switches around it. Same rule as `waiterTtlMs`: a numeric option is checked
  // before it is clamped, because `clamp("2m")` → NaN → **0** would silently
  // disable batching, and `clamp(-1)` would too. `0` is a legal value (the
  // rollback switch), so `> 0` is not required — only a finite non-negative
  // number is accepted.
  const rawWindow = file.windowMs ?? fromOptions.windowMs;
  const windowMs =
    typeof rawWindow === 'number' && Number.isFinite(rawWindow) && rawWindow >= 0
      ? clamp(rawWindow, 0, PACING_WINDOW_MAX_MS)
      : DEFAULTS.windowMs;
  const rawDirect = file.directKinds ?? fromOptions.directKinds;
  const directKinds = Array.isArray(rawDirect)
    ? dedupe(rawDirect.map(kind => String(kind ?? '').trim()).filter(Boolean))
    : [...DEFAULTS.directKinds];
  const rawSuppress = file.suppressNoDelta ?? fromOptions.suppressNoDelta;
  const suppressNoDelta = typeof rawSuppress === 'boolean' ? rawSuppress : DEFAULTS.suppressNoDelta;

  return {
    aliases,
    autoDeliver,
    maxInject,
    allowWrite,
    protect,
    readonlyAgents,
    archiveSpawned,
    archiveGraceMs,
    waiterTtlMs,
    waiterHeartbeat,
    dedupeWindowMs,
    awareness,
    boardActions,
    storage,
    dbPath,
    gate,
    windowMs,
    directKinds,
    suppressNoDelta,
    ...(reportTo || reportEnabled !== undefined
      ? { report: { ...(reportTo ? { to: reportTo } : {}), ...(reportEnabled !== undefined ? { enabled: reportEnabled } : {}) } }
      : {})
  };
}

export type ConfigReader = () => CollabConfig;

/**
 * Best-effort cache stamp: mtime + ctime + size + inode. Combining them makes
 * an immediate same-millisecond / same-size rewrite very unlikely to keep the
 * cached config, but it is still a stat heuristic (not a content hash).
 */
function configStamp(path: string): string {
  try {
    const stat = statSync(path);
    return `${stat.mtimeMs}:${stat.ctimeMs}:${stat.size}:${stat.ino}`;
  } catch {
    return '0:0:0:0';
  }
}

/**
 * The raw `protect` array from `collab.json` only — never merged with
 * `ctx.options.protect` or the (now empty) built-in list. The snapshot's
 * read-only `protectedDirect` marker uses this to tell "listed directly in the
 * config (editable in the sidebar)" from "inherited from an ancestor / options".
 * Unreadable / malformed files yield `[]` (never throw, never write).
 */
export function readConfigProtect(): string[] {
  // Silent read: the snapshot polls this every 2 s, so a broken file must not
  // log a line per poll. Unreadable / malformed yields [] (never throw/write).
  try {
    const file = asObject(JSON.parse(readFileSync(CONFIG_PATH, 'utf8')));
    if (!Array.isArray(file.protect)) return [];
    return dedupe(file.protect.map(entry => String(entry ?? '').trim()).filter(Boolean));
  } catch {
    return [];
  }
}

export interface DirectProtectWrite {
  changed: boolean;
  protect: string[];
}

/**
 * Add/remove one session id in `collab.json`'s `protect` array, preserving
 * every other field and writing atomically (`tmp + rename`). Idempotent when
 * the id is already present/absent. A missing file is created as `{ protect }`;
 * invalid JSON, a non-object root or a non-array `protect` throws a readable
 * error **without overwriting** the file.
 */
export function setDirectProtect(sid: string, enabled: boolean): DirectProtectWrite {
  const member = String(sid ?? '').trim();
  if (!member) throw new Error('setDirectProtect: 会话 id 不能为空');

  let text = '';
  try {
    text = readFileSync(CONFIG_PATH, 'utf8');
  } catch (error) {
    if ((error as { code?: unknown })?.code !== 'ENOENT') {
      throw new Error(`无法读取配置 ${CONFIG_PATH}：${errText(error)}`);
    }
  }
  let obj: Record<string, unknown> = {};
  if (text.trim()) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      throw new Error(`配置 ${CONFIG_PATH} 不是合法 JSON，拒绝覆盖：${errText(error)}`);
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(`配置 ${CONFIG_PATH} 顶层不是 JSON 对象，拒绝覆盖`);
    }
    obj = parsed as Record<string, unknown>;
  }
  let current: string[] = [];
  if (obj.protect !== undefined) {
    if (!Array.isArray(obj.protect)) {
      throw new Error(`配置 ${CONFIG_PATH} 的 protect 不是数组，拒绝覆盖`);
    }
    current = dedupe(obj.protect.map(entry => String(entry ?? '').trim()).filter(Boolean));
  }
  const has = current.includes(member);
  const next = enabled ? (has ? current : [...current, member]) : current.filter(id => id !== member);
  const changed = next.length !== current.length || next.some((id, index) => id !== current[index]);
  if (changed) {
    obj.protect = next;
    mkdirSync(dirname(CONFIG_PATH), { recursive: true });
    const tmp = `${CONFIG_PATH}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(obj, null, 2)}\n`, 'utf8');
    renameSync(tmp, CONFIG_PATH);
  }
  return { changed, protect: next };
}

/**
 * Config is re-read lazily on every use (mtime-cached) instead of once in
 * `setup`, so editing `collab.json` (aliases / protect / autoDeliver /
 * maxInject / allowWrite) takes effect immediately — no plugin reload or server
 * restart.
 */
export function createConfigReader(options: unknown): ConfigReader {
  let cache: { stamp: string; config: CollabConfig } | undefined;
  return function readConfig() {
    const stamp = `${configStamp(CONFIG_PATH)}:${configStamp(LEGACY_ALIAS_PATH)}`;
    if (cache?.stamp === stamp) return cache.config;
    const config = loadConfig(options);
    cache = { stamp, config };
    return config;
  };
}
