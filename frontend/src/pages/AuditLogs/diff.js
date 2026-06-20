/**
 * computeDiff — compare two JSON snapshots, return only the fields that changed.
 *
 * Handles three cases:
 *   before === null  → CREATE: all after-fields shown as additions (before = null)
 *   after  === null  → DELETE: all before-fields shown as removals (after = null)
 *   both present     → UPDATE: only fields whose serialised values differ
 *
 * Returns: Array<{ field: string, before: any, after: any }>
 */
export function computeDiff(before, after) {
  if (!before && !after) return [];

  if (!before) {
    return Object.entries(after).map(([field, value]) => ({ field, before: null, after: value }));
  }

  if (!after) {
    return Object.entries(before).map(([field, value]) => ({ field, before: value, after: null }));
  }

  const allKeys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const changed = [];
  for (const field of allKeys) {
    if (JSON.stringify(before[field]) !== JSON.stringify(after[field])) {
      changed.push({ field, before: before[field], after: after[field] });
    }
  }
  return changed;
}

/**
 * fmtDiffValue — format a raw diff value for readable display.
 * Booleans → "Yes"/"No", null/undefined → "—", objects → JSON string.
 */
export function fmtDiffValue(val) {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}
