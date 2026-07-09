import { request } from './client';

/**
 * Create a new utility account.
 * POST /accounts/ → AccountDetail (201)
 * Throws with .status 409 on duplicate (provider_id, consumer_no).
 */
export async function addAccount(body) {
  const res = await request('/accounts/', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  if (res.status === 409) {
    const data = await res.json().catch(() => ({}));
    const err = new Error(data.detail ?? 'An account with this Consumer No. already exists for the selected provider.');
    err.status = 409;
    throw err;
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail ?? `Failed to create account (${res.status})`);
  }
  return res.json();
}

/**
 * Upload an Excel file for bulk-import preview analysis (accounts).
 * POST /accounts/bulk-upload/preview  (multipart/form-data)
 * Returns AcctBulkPreviewResponse — classifies each row, writes nothing to DB.
 */
export async function previewBulkUploadAccounts(file) {
  const BASE_URL = import.meta.env.VITE_API_BASE_URL;

  const formData = new FormData();
  formData.append('file', file);

  // No Content-Type header — browser sets multipart boundary automatically
  const res = await fetch(`${BASE_URL}/accounts/bulk-upload/preview`, {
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
 * Commit confirmed bulk-import account rows to the database.
 * POST /accounts/bulk-upload/commit { rows: AcctBulkCommitRow[] }
 * Returns AcctBulkCommitReport { created_count, updated_count, errors }.
 */
export async function commitBulkUploadAccounts(rows) {
  const BASE_URL = import.meta.env.VITE_API_BASE_URL;

  const res = await fetch(`${BASE_URL}/accounts/bulk-upload/commit`, {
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

/**
 * Fetch paginated utility accounts with all filters.
 * GET /accounts/?branch_id=X&provider_id=X&scrape_health=X&...
 * Returns { items: AccountSummary[], total: number }
 */
export async function getAccounts(params = {}) {
  const qs = new URLSearchParams();
  const KEYS = [
    'branch_id', 'is_active',
    'recently_changed_days', 'search',
    'sort_by', 'sort_dir', 'limit', 'offset',
  ];
  KEYS.forEach(k => {
    if (params[k] != null && params[k] !== '') qs.set(k, params[k]);
  });
  // Array params — sent as repeated ?key=v1&key=v2 for multi-select filters
  ['provider_ids', 'billing_cycle', 'scrape_health', 'has_bills'].forEach(k => {
    if (Array.isArray(params[k])) params[k].forEach(v => qs.append(k, v));
  });
  const res = await request(`/accounts/?${qs.toString()}`);
  if (!res.ok) throw new Error(`Failed to load accounts (${res.status})`);
  return res.json();
}

/**
 * Fetch all utility accounts for a branch.
 * GET /accounts/?branch_id={branchId}
 * Returns AccountSummary[] (unwrapped from paginated response).
 */
export async function getAccountsByBranch(branchId) {
  const res = await request(`/accounts/?branch_id=${branchId}&limit=200`);
  if (!res.ok) throw new Error(`Failed to load accounts (${res.status})`);
  const data = await res.json();
  // Backend now returns AccountsPage { items, total } — unwrap items for callers.
  return Array.isArray(data) ? data : (data.items ?? data);
}

/**
 * Update a utility account's consumer number, reference number,
 * billing cycle, or active status.
 * PUT /accounts/{id} → AccountDetail
 */
export async function updateAccount(id, body) {
  const res = await request(`/accounts/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Failed to update account (${res.status})`);
  return res.json();
}

/**
 * Fetch the last 3 scrape jobs for an account with their attempt info.
 * GET /accounts/{id}/scrape-history → ScrapeHistoryItem[]
 * Used to populate the scrape health hover tooltip.
 */
export async function getAccountScrapeHistory(accountId) {
  const res = await request(`/accounts/${accountId}/scrape-history`);
  if (!res.ok) throw new Error(`Failed to load scrape history (${res.status})`);
  return res.json();
}
