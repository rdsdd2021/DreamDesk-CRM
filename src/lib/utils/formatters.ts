/**
 * Formats a duration in seconds as a compact human-readable string (e.g. "1h 12m 5s", "4m 18s", "25s").
 */
export function formatDuration(seconds?: number | null): string {
  const total = Math.max(0, Math.round(Number(seconds || 0)));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

/**
 * Escapes a value for safe CSV serialization (RFC 4180 quoting).
 */
export function escapeCsv(val: string | number | boolean | null | undefined): string {
  const str = val === null || val === undefined ? "" : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
