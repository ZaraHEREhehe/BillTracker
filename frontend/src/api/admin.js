import { request } from './client';

/**
 * Wipe all transactional data (Super Admin only).
 * POST /admin/reset-data { current_password } → { detail, wiped_tables }
 * Throws if password is wrong (401) or role is insufficient (403).
 */
export async function resetData(currentPassword) {
  const res = await request('/admin/reset-data', {
    method: 'POST',
    body: JSON.stringify({ current_password: currentPassword }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.detail ?? `Reset failed (${res.status})`);
  }
  return res.json();
}
