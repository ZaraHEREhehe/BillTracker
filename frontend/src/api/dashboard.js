import { request } from './client';

function qs(areaId) {
  return areaId != null ? `?area_id=${areaId}` : '';
}

/**
 * KPI totals — bill counts, amounts, units.
 * GET /dashboard/summary?area_id=X
 */
export async function getSummary(areaId = null) {
  const res = await request(`/dashboard/summary${qs(areaId)}`);
  if (!res.ok) throw new Error(`Failed to load summary (${res.status})`);
  return res.json();
}

/**
 * Monthly bill totals for the expenditure line chart.
 * GET /dashboard/expenditure?area_id=X&months=N
 * Returns [{ year, month, amount_due, amount_paid }, …] oldest-first.
 */
export async function getExpenditure(areaId = null, months = 6) {
  const base = qs(areaId);
  const sep  = base ? '&' : '?';
  const res  = await request(`/dashboard/expenditure${base}${sep}months=${months}`);
  if (!res.ok) throw new Error(`Failed to load expenditure (${res.status})`);
  return res.json();
}

/**
 * Per-branch bill summary for the branch cards.
 * GET /dashboard/branches?area_id=X
 */
export async function getBranches(areaId = null) {
  const res = await request(`/dashboard/branches${qs(areaId)}`);
  if (!res.ok) throw new Error(`Failed to load branches (${res.status})`);
  return res.json();
}

/**
 * Bills due soon with UNPAID or OVERDUE status.
 * GET /dashboard/upcoming-dues?area_id=X&limit=N
 */
export async function getUpcomingDues(areaId = null, limit = 8) {
  const base = qs(areaId);
  const sep  = base ? '&' : '?';
  const res  = await request(`/dashboard/upcoming-dues${base}${sep}limit=${limit}`);
  if (!res.ok) throw new Error(`Failed to load upcoming dues (${res.status})`);
  return res.json();
}

/**
 * Most-recently-updated scrape jobs.
 * GET /dashboard/recent-jobs?area_id=X&limit=N
 */
export async function getRecentJobs(areaId = null, limit = 8) {
  const base = qs(areaId);
  const sep  = base ? '&' : '?';
  const res  = await request(`/dashboard/recent-jobs${base}${sep}limit=${limit}`);
  if (!res.ok) throw new Error(`Failed to load recent jobs (${res.status})`);
  return res.json();
}

/**
 * Top branches by current financial exposure (current_expense + arrears),
 * scoped to UNPAID and OVERDUE bills in the given area.
 * GET /dashboard/top-exposure?area_id=X&limit=5
 * Returns [{ branch_id, branch_name, total_expense, total_arrears, overdue_count }, …]
 */
export async function getTopExposure(areaId = null, limit = 5) {
  const base = qs(areaId);
  const sep  = base ? '&' : '?';
  const res  = await request(`/dashboard/top-exposure${base}${sep}limit=${limit}`);
  if (!res.ok) throw new Error(`Failed to load top exposure (${res.status})`);
  return res.json();
}
