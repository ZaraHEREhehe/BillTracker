import { request } from './client';

/**
 * Fetch paginated utility accounts with all filters.
 * GET /accounts/?branch_id=X&provider_id=X&scrape_health=X&...
 * Returns { items: AccountSummary[], total: number }
 */
export async function getAccounts(params = {}) {
  const qs = new URLSearchParams();
  const KEYS = [
    'branch_id', 'provider_id', 'is_active', 'billing_cycle',
    'scrape_health', 'has_bills', 'recently_changed_days', 'search',
    'sort_by', 'sort_dir', 'limit', 'offset',
  ];
  KEYS.forEach(k => {
    if (params[k] != null && params[k] !== '') qs.set(k, params[k]);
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
