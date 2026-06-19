import { request } from './client';

/**
 * Fetch all active utility providers.
 * GET /providers/ → [{ provider_id, provider_name, utility_type }]
 */
export async function getProviders() {
  const res = await request('/providers/');
  if (!res.ok) throw new Error(`Failed to load providers (${res.status})`);
  return res.json();
}
