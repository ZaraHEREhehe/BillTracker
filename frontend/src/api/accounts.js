import { request } from './client';

/**
 * Fetch all utility accounts for a branch.
 * GET /accounts/?branch_id={branchId}
 * Returns AccountSummary[].
 */
export async function getAccountsByBranch(branchId) {
  const res = await request(`/accounts/?branch_id=${branchId}`);
  if (!res.ok) throw new Error(`Failed to load accounts (${res.status})`);
  return res.json();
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
