/** Format a numeric rupee amount into a compact readable string. */
export function fmtRs(n) {
  const v = Number(n) || 0;
  if (v >= 1_000_000) return `Rs.${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000)     return `Rs.${(v / 1_000).toFixed(0)}K`;
  return `Rs.${v.toFixed(0)}`;
}

/** Format a unit count (kWh) compactly. */
export function fmtUnits(n) {
  const v = Number(n) || 0;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000)     return `${(v / 1_000).toFixed(0)}K`;
  return `${v.toFixed(0)}`;
}

/** "2m ago", "4h ago", "3d ago" from an ISO datetime string. */
export function timeAgo(isoStr) {
  const diff    = Date.now() - new Date(isoStr).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60)  return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours   < 24)  return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

/** Days between today and a due_date string (negative = overdue). */
export function daysUntil(dueDateStr) {
  if (!dueDateStr) return 0;
  // Parse as local midnight — "YYYY-MM-DD" without explicit time is treated as UTC by
  // the Date constructor, which shifts the date by the local UTC offset. Using the
  // year/month/day constructor avoids this and always gives local midnight.
  const [y, m, d] = dueDateStr.slice(0, 10).split('-').map(Number);
  const due = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((due - today) / 86_400_000);
}
