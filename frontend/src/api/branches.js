import { request } from './client';

/**
 * Live search for branches by name or branch code.
 * Used by the Dashboard typeahead (active branches only, capped at 8).
 */
export async function searchBranches(query, limit = 8) {
  const params = new URLSearchParams({ search: query, is_active: 'true' });
  const res = await request(`/branches/?${params}`);
  if (!res.ok) throw new Error(`Branch search failed (${res.status})`);
  const data = await res.json();
  return data.slice(0, limit);
}

/**
 * Fetch all branches with optional filters.
 * GET /branches/?is_active=X&region_id=X&area_id=X&banking_type=X&search=X
 * Returns BranchSummary[] (includes account_count and overdue_count).
 */
export async function getBranches(params = {}) {
  const qs = new URLSearchParams();
  if (params.is_active != null && params.is_active !== '') qs.set('is_active', params.is_active);
  if (params.region_id) qs.set('region_id', params.region_id);
  if (params.area_id)   qs.set('area_id',   params.area_id);
  if (params.banking_type) qs.set('banking_type', params.banking_type);
  if (params.search)    qs.set('search',    params.search);
  const res = await request(`/branches/?${qs.toString()}`);
  if (!res.ok) throw new Error(`Failed to load branches (${res.status})`);
  return res.json();
}

/**
 * Fetch full detail for one branch including the complete geography chain.
 * GET /branches/{id} → BranchDetail
 * Throws with .code === 404 on not-found.
 */
export async function getBranchDetail(id) {
  const res = await request(`/branches/${id}`);
  if (res.status === 404) {
    const err = new Error('Branch not found');
    err.code = 404;
    throw err;
  }
  if (!res.ok) throw new Error(`Failed to load branch (${res.status})`);
  return res.json();
}

/**
 * Update branch name, address, or active status.
 * PUT /branches/{id} { branch_name?, address?, is_active? }
 * Returns updated BranchDetail.
 */
export async function updateBranch(id, body) {
  const res = await request(`/branches/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Failed to update branch (${res.status})`);
  return res.json();
}
