import { request } from './client';

/**
 * Live search for branches by name or branch code.
 * Calls GET /branches/?search=X&is_active=true
 * Returns up to `limit` results (default 8).
 */
export async function searchBranches(query, limit = 8) {
  const params = new URLSearchParams({ search: query, is_active: 'true' });
  const res = await request(`/branches/?${params}`);
  if (!res.ok) throw new Error(`Branch search failed (${res.status})`);
  const data = await res.json();
  return data.slice(0, limit);
}
