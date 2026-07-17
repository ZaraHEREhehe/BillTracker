import { request } from './client';

/**
 * Live search for branches by name or branch code.
 * Used by the Dashboard typeahead (active branches only, capped at 8).
 */
export async function searchBranches(query, limit = 8) {
  const params = new URLSearchParams({ search: query, is_active: 'true', limit: String(limit) });
  const res = await request(`/branches/?${params}`);
  if (!res.ok) throw new Error(`Branch search failed (${res.status})`);
  const data = await res.json();
  return data.items ?? data;
}

/**
 * Fetch all branches with optional filters.
 * GET /branches/?is_active=X&region_id=X&area_id=X&banking_type=X&search=X
 * Returns BranchSummary[] (includes account_count and overdue_count).
 */
export async function getBranches(params = {}) {
  const qs = new URLSearchParams();
  if (params.is_active != null && params.is_active !== '') qs.set('is_active', params.is_active);
  if (params.search)    qs.set('search',    params.search);
  if (params.limit  != null) qs.set('limit',  String(params.limit));
  if (params.offset != null) qs.set('offset', String(params.offset));
  // Array params for multi-select region/area/banking-type filters
  if (Array.isArray(params.region_ids))   params.region_ids.forEach(id => qs.append('region_ids', id));
  if (Array.isArray(params.area_ids))     params.area_ids.forEach(id => qs.append('area_ids', id));
  if (Array.isArray(params.banking_type)) params.banking_type.forEach(v => qs.append('banking_type', v));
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

/**
 * Create a new branch.
 * POST /branches/ { branch_code, branch_name, area_id, parent_branch_id?, address?, bank_group?, banking_type, is_active }
 * Returns 201 BranchDetail on success, throws with .status on error.
 */
export async function addBranch(body) {
  const res = await request('/branches/', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  if (res.status === 409) {
    const data = await res.json().catch(() => ({}));
    const err = new Error(data.detail ?? `Branch code already exists (${res.status})`);
    err.status = 409;
    throw err;
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail ?? `Failed to create branch (${res.status})`);
  }
  return res.json();
}

/**
 * Upload an Excel file for bulk-import preview analysis.
 * POST /branches/bulk-upload/preview  (multipart/form-data)
 * Returns BulkPreviewResponse — classifies each row, writes nothing to DB.
 */
export async function previewBulkUpload(file) {
  const BASE_URL = import.meta.env.VITE_API_BASE_URL;

  const formData = new FormData();
  formData.append('file', file);

  // No Content-Type header — browser sets multipart boundary automatically
  const res = await fetch(`${BASE_URL}/branches/bulk-upload/preview`, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  });

  if (res.status === 401) {
    window.location.href = '/login';
    return new Promise(() => {});
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail ?? `Preview failed (${res.status})`);
  }
  return res.json();
}

/**
 * Commit the confirmed bulk-import rows to the database.
 * POST /branches/bulk-upload/commit { rows: BulkCommitRow[] }
 * Returns BulkCommitReport { created_count, updated_count, errors }.
 */
export async function commitBulkUpload(rows) {
  const BASE_URL = import.meta.env.VITE_API_BASE_URL;

  const res = await fetch(`${BASE_URL}/branches/bulk-upload/commit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ rows }),
  });

  if (res.status === 401) {
    throw new Error('Your session has expired. Please refresh the page, log in again, and re-upload the file to complete the import.');
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail ?? `Import failed (${res.status})`);
  }
  return res.json();
}
