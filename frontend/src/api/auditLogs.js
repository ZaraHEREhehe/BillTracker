import { request } from './client';

export async function getAuditLogs(params = {}) {
  const qs = new URLSearchParams();
  const KEYS = [
    'entity_type', 'action', 'actor_id', 'entity_id',
    'date_from', 'date_to', 'search', 'limit', 'offset',
  ];
  KEYS.forEach(k => {
    if (params[k] != null && params[k] !== '') {
      // Extend date_to to end-of-day so events on that date aren't cut off.
      if (k === 'date_to') qs.set(k, params[k] + 'T23:59:59');
      else qs.set(k, params[k]);
    }
  });
  const res = await request(`/audit-logs/?${qs.toString()}`);
  if (!res.ok) throw new Error(`Failed to load audit logs (${res.status})`);
  return res.json();
}

export async function getAuditDistinctValues() {
  const res = await request('/audit-logs/distinct-values');
  if (!res.ok) throw new Error(`Failed to load audit filter options (${res.status})`);
  return res.json();
}

export async function getAuditActors() {
  const res = await request('/audit-logs/actors');
  if (!res.ok) throw new Error(`Failed to load audit actors (${res.status})`);
  return res.json();
}
