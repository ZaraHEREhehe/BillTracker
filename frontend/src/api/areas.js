import { request } from './client';

/**
 * Fetch all areas from the bank's organisational hierarchy.
 * Returns [{ area_id, area_name, region_id, region_desc }, …]
 */
export async function getAreas() {
  const res = await request('/areas/');
  if (!res.ok) throw new Error(`Failed to load areas (${res.status})`);
  return res.json();
}
