import { request } from './client';

function qs(areaId, regionId) {
  const params = new URLSearchParams();
  if (areaId   != null) params.set('area_id',   String(areaId));
  if (regionId != null) params.set('region_id', String(regionId));
  const str = params.toString();
  return str ? `?${str}` : '';
}

export async function getSummary(areaId = null, regionId = null) {
  const res = await request(`/dashboard/summary${qs(areaId, regionId)}`);
  if (!res.ok) throw new Error(`Failed to load summary (${res.status})`);
  return res.json();
}

export async function getExpenditure(areaId = null, regionId = null, months = 6) {
  const base = qs(areaId, regionId);
  const sep  = base ? '&' : '?';
  const res  = await request(`/dashboard/expenditure${base}${sep}months=${months}`);
  if (!res.ok) throw new Error(`Failed to load expenditure (${res.status})`);
  return res.json();
}

export async function getBranches(areaId = null, regionId = null) {
  const res = await request(`/dashboard/branches${qs(areaId, regionId)}`);
  if (!res.ok) throw new Error(`Failed to load branches (${res.status})`);
  return res.json();
}

export async function getUpcomingDues(areaId = null, regionId = null, limit = 8) {
  const base = qs(areaId, regionId);
  const sep  = base ? '&' : '?';
  const res  = await request(`/dashboard/upcoming-dues${base}${sep}limit=${limit}`);
  if (!res.ok) throw new Error(`Failed to load upcoming dues (${res.status})`);
  return res.json();
}

export async function getRecentJobs(areaId = null, regionId = null, limit = 8) {
  const base = qs(areaId, regionId);
  const sep  = base ? '&' : '?';
  const res  = await request(`/dashboard/recent-jobs${base}${sep}limit=${limit}`);
  if (!res.ok) throw new Error(`Failed to load recent jobs (${res.status})`);
  return res.json();
}

export async function getTopExposure(areaId = null, regionId = null, limit = 5) {
  const base = qs(areaId, regionId);
  const sep  = base ? '&' : '?';
  const res  = await request(`/dashboard/top-exposure${base}${sep}limit=${limit}`);
  if (!res.ok) throw new Error(`Failed to load top exposure (${res.status})`);
  return res.json();
}
