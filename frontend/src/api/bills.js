import { request } from './client';

/**
 * Fetch a paginated, filtered list of bills.
 * GET /bills/?status=X&region_id=X&...
 * Returns { items: BillSummary[], total: number }
 */
export async function getBills(params = {}) {
  const qs = new URLSearchParams();
  const KEYS = [
    'account_id', 'branch_id',
    'billing_month', 'billing_year', 'billing_year_from', 'billing_year_to',
    'due_date_from', 'due_date_to',
    'search', 'sort_by', 'sort_dir', 'limit', 'offset',
  ];
  KEYS.forEach(k => {
    if (params[k] != null && params[k] !== '') qs.set(k, params[k]);
  });
  // Array params — sent as repeated ?key=v1&key=v2 for multi-select filters
  ['provider_ids', 'region_ids', 'area_ids', 'statuses'].forEach(k => {
    if (Array.isArray(params[k])) params[k].forEach(v => qs.append(k, v));
  });
  const res = await request(`/bills/?${qs.toString()}`);
  if (!res.ok) throw new Error(`Failed to load bills (${res.status})`);
  return res.json();
}

/**
 * Mark a single bill as PAID.
 * POST /bills/{billId}/status  { status: "PAID", note? }
 * Returns the raw Response so the caller can inspect status codes (e.g. 409).
 */
export async function markBillPaid(billId, note = null) {
  return request(`/bills/${billId}/status`, {
    method: 'POST',
    body: JSON.stringify({ status: 'PAID', note }),
  });
}

/**
 * Fetch full detail for one bill.
 * GET /bills/{billId} → BillDetail
 * Throws with .code === 404 on not-found so callers can show a distinct state.
 */
export async function getBillDetail(billId) {
  const res = await request(`/bills/${billId}`);
  if (res.status === 404) {
    const err = new Error('Bill not found');
    err.code = 404;
    throw err;
  }
  if (!res.ok) throw new Error(`Failed to load bill (${res.status})`);
  return res.json();
}

/**
 * Mark multiple bills as PAID in one request.
 * POST /bills/bulk-mark-paid  { bill_ids: [...], note? }
 * Returns { succeeded, already_paid, failed }
 */
export async function bulkMarkBillsPaid(billIds, note = null) {
  const res = await request('/bills/bulk-mark-paid', {
    method: 'POST',
    body: JSON.stringify({ bill_ids: billIds, note }),
  });
  if (!res.ok) throw new Error(`Bulk mark paid failed (${res.status})`);
  return res.json();
}

/**
 * Fetch status history for one bill, oldest-first.
 * GET /bills/{billId}/history → StatusHistoryEntry[]
 */
export async function getBillHistory(billId) {
  const res = await request(`/bills/${billId}/history`);
  if (!res.ok) throw new Error(`Failed to load history (${res.status})`);
  return res.json();
}
