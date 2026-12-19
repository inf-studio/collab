// Pure formatting helpers for the Psychoscript GUI (no DOM, no Node).
//
// Ported verbatim from the 0.10.x SolidJS GUI helper implementations: the same
// compact durations, clock, sid shortening and workspace label, so the migrated
// board renders the same strings.
'use strict';

/**
 * `90s` / `2m30s` / `1h05m` — the compact duration the lease rows print.
 * @param {unknown} ms
 * @returns {string}
 */
function fmtTtl(ms) {
  const total = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes < 60) return seconds ? `${minutes}m${seconds}s` : `${minutes}m`;
  return `${Math.floor(minutes / 60)}h${String(minutes % 60).padStart(2, '0')}m`;
}

/**
 * `HH:MM:SS` in local time, `--:--:--` when the timestamp is missing.
 * @param {unknown} ms
 * @returns {string}
 */
function fmtClock(ms) {
  const value = Number(ms) || 0;
  if (!value) return '--:--:--';
  const date = new Date(value);
  /** @param {unknown} valuePart */
  const pad = valuePart => String(valuePart).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * `ses_2f7b…d0e` — long enough to match a `collab_list` line, short enough for
 * a row.
 * @param {unknown} sid
 * @returns {string}
 */
function shortSid(sid) {
  const value = String(sid ?? '');
  return value.startsWith('ses_') && value.length > 14 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value || '-';
}

/**
 * The last path segment of a workspace, without `node:path`.
 * @param {unknown} directory
 * @returns {string}
 */
function workspaceLabel(directory) {
  const parts = String(directory ?? '')
    .split(/[\\/]+/)
    .filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

/**
 * Hover title of a freeze badge, matching the legacy GUI's wording.
 * @param {{ until?: number, reason?: string } | undefined} frozen
 * @returns {string}
 */
function freezeTitle(frozen) {
  if (!frozen) return '';
  let time = '';
  try {
    time = new Date(Number(frozen.until) || 0).toLocaleTimeString();
  } catch {
    time = fmtClock(frozen.until);
  }
  return `冻结至 ${time}（${frozen.reason ?? ''}）`;
}

/**
 * The active locale id; included in every memo version so a language switch
 * rebuilds cached rows instead of leaving them in the previous language.
 * @param {any} ctx
 * @returns {string}
 */
function localeKey(ctx) {
  try {
    const i18n = ctx.GetService('I18n');
    if (i18n && typeof i18n.Locale === 'function') {
      const info = i18n.Locale();
      if (info && info.id) return String(info.id);
    }
  } catch {
    /* a host without I18n: the fallback t(key) is locale-independent */
  }
  return '';
}

/**
 * Stable memo version for a row: a JSON serialization of exactly the values
 * the row renders. Equal values → equal string; any rendered field changing →
 * a new string. Arrays keep the order the caller wrote them in.
 * @param {unknown} value
 * @returns {string}
 */
function versionOf(value) {
  const text = JSON.stringify(value);
  return text === undefined ? 'null' : text;
}

module.exports = {
  fmtTtl,
  fmtClock,
  shortSid,
  workspaceLabel,
  freezeTitle,
  localeKey,
  versionOf
};
