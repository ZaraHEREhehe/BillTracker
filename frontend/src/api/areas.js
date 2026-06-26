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

/**
 * Fetch all cities for the Add Branch / bulk-upload forms.
 * Returns [{ city_id, city_name, district_name }, …] ordered by district then city name.
 */
export async function getCities() {
  const res = await request('/geography/cities/');
  if (!res.ok) throw new Error(`Failed to load cities (${res.status})`);
  return res.json();
}
