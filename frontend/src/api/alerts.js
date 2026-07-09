import { request } from './client';

/**
 * Fetch a paginated, filtered list of alerts.
 * GET /alerts/?status=X&severity=X&...
 * Returns { items: AlertOut[], total: number }
 */
export async function getAlerts(params = {}) {
  const qs = new URLSearchParams();
  const KEYS = [
    'entity_type',
    'created_from', 'created_to', 'limit', 'offset',
  ];
  KEYS.forEach(k => {
    if (params[k] != null && params[k] !== '') qs.set(k, params[k]);
  });
  // Array params — sent as repeated ?key=v1&key=v2 for multi-select filters
  ['alert_type', 'severity', 'status'].forEach(k => {
    if (Array.isArray(params[k])) params[k].forEach(v => qs.append(k, v));
  });
  const res = await request(`/alerts/?${qs.toString()}`);
  if (!res.ok) throw new Error(`Failed to load alerts (${res.status})`);
  return res.json();
}

/**
 * Count of OPEN (unread) alerts for the dashboard badge.
 * GET /alerts/unread-count → { count: number }
 */
export async function getUnreadCount() {
  const res = await request('/alerts/unread-count');
  if (!res.ok) throw new Error(`Failed to load alert count (${res.status})`);
  return res.json();
}

/**
 * Mark an alert as ACKNOWLEDGED (seen, not yet resolved).
 * PUT /alerts/{alertId}/acknowledge → AlertOut
 */
export async function acknowledgeAlert(alertId) {
  const res = await request(`/alerts/${alertId}/acknowledge`, { method: 'PUT' });
  if (!res.ok) throw new Error(`Failed to acknowledge alert (${res.status})`);
  return res.json();
}

/**
 * Manually resolve an alert (human confirmed the issue is handled).
 * PUT /alerts/{alertId}/resolve → AlertOut
 */
export async function resolveAlert(alertId) {
  const res = await request(`/alerts/${alertId}/resolve`, { method: 'PUT' });
  if (!res.ok) throw new Error(`Failed to resolve alert (${res.status})`);
  return res.json();
}
