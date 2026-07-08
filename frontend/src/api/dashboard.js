import { request } from './client';

function buildQs(areaIds = [], regionIds = [], extra = {}) {
  const params = new URLSearchParams();
  areaIds.forEach(id => params.append('area_ids', id));
  regionIds.forEach(id => params.append('region_ids', id));
  Object.entries(extra).forEach(([k, v]) => { if (v != null) params.set(k, v); });
  const str = params.toString();
  return str ? `?${str}` : '';
}

export async function getSummary(areaIds = [], regionIds = []) {
  const res = await request(`/dashboard/summary${buildQs(areaIds, regionIds)}`);
  if (!res.ok) throw new Error(`Failed to load summary (${res.status})`);
  return res.json();
}

export async function getExpenditure(areaIds = [], regionIds = [], months = 6) {
  const res = await request(`/dashboard/expenditure${buildQs(areaIds, regionIds, { months })}`);
  if (!res.ok) throw new Error(`Failed to load expenditure (${res.status})`);
  return res.json();
}

export async function getBranches(areaIds = [], regionIds = []) {
  const res = await request(`/dashboard/branches${buildQs(areaIds, regionIds)}`);
  if (!res.ok) throw new Error(`Failed to load branches (${res.status})`);
  return res.json();
}

export async function getUpcomingDues(areaIds = [], regionIds = [], limit = 8) {
  const res = await request(`/dashboard/upcoming-dues${buildQs(areaIds, regionIds, { limit })}`);
  if (!res.ok) throw new Error(`Failed to load upcoming dues (${res.status})`);
  return res.json();
}

export async function getRecentJobs(areaIds = [], regionIds = [], limit = 8) {
  const res = await request(`/dashboard/recent-jobs${buildQs(areaIds, regionIds, { limit })}`);
  if (!res.ok) throw new Error(`Failed to load recent jobs (${res.status})`);
  return res.json();
}

export async function getTopExposure(areaIds = [], regionIds = [], limit = 5) {
  const res = await request(`/dashboard/top-exposure${buildQs(areaIds, regionIds, { limit })}`);
  if (!res.ok) throw new Error(`Failed to load top exposure (${res.status})`);
  return res.json();
}
