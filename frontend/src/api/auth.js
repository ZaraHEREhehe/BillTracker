/*
 * api/auth.js — Authentication API calls.
 *
 * The JWT is stored in an HttpOnly cookie set by the server — JavaScript
 * never sees or stores the token. The browser sends the cookie automatically
 * on every request when credentials:'include' is set.
 */

const BASE = import.meta.env.VITE_API_BASE_URL;

/**
 * Exchange username + password for a session cookie.
 * Returns { must_change_password } on success.
 * Throws an Error with a human-readable message on failure.
 */
export async function login(username, password) {
  const response = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ username, password }),
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const detail = typeof data.detail === 'string'
      ? data.detail
      : Array.isArray(data.detail)
        ? data.detail.map(e => e.msg || JSON.stringify(e)).join('; ')
        : `Login failed (${response.status})`;
    throw new Error(detail);
  }

  return response.json(); // { must_change_password }
}

/**
 * Invalidate the session cookie server-side and clear it from the browser.
 */
export async function logout() {
  await fetch(`${BASE}/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  }).catch(() => {});
}

/**
 * Fetch the current user's full profile (role, region_id, must_change_password, etc.)
 * The session cookie is sent automatically — no token parameter needed.
 */
export async function getMe() {
  const res = await fetch(`${BASE}/auth/me`, {
    credentials: 'include',
  });
  if (!res.ok) throw new Error('Not authenticated');
  return res.json();
}

/**
 * Change the calling user's own password.
 * POST /auth/change-password
 */
export async function changePassword(currentPassword, newPassword) {
  const res = await fetch(`${BASE}/auth/change-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `Failed (${res.status})`);
  return data;
}