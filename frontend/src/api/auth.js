/*
 * api/auth.js — Authentication API calls.
 *
 * Only the raw network operations live here (login, logout).
 * What to do after login (where to navigate, what to store) is the
 * responsibility of AuthContext and the Login page component.
 *
 * Note: login() calls fetch() directly (not the shared request() wrapper)
 * because at login time there is no token yet, and a 401 from the login
 * endpoint should show an error rather than redirect.
 */

/**
 * Exchange username + password for a JWT.
 * Returns the raw { access_token, token_type } object on success.
 * Throws an Error with a human-readable message on failure.
 *
 * @param {string} username
 * @param {string} password
 * @returns {Promise<{ access_token: string, token_type: string }>}
 */
export async function login(username, password) {
  const response = await fetch(
    `${import.meta.env.VITE_API_BASE_URL}/auth/login`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    }
  );

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.detail ?? `Login failed (${response.status})`);
  }

  return response.json();
}

/**
 * Stateless logout — the server just acknowledges; the real cleanup
 * (clearing the token) is done by AuthContext.logout().
 */
export async function logout() {
  await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/logout`, {
    method: 'POST',
  }).catch(() => {});
}

/**
 * Fetch the current user's full profile (role, region_id, must_change_password, etc.)
 * GET /auth/me — called immediately after login to populate AuthContext.
 */
export async function getMe(token) {
  const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Failed to load user profile');
  return res.json();
}

/**
 * Change the calling user's own password.
 * POST /auth/change-password
 */
export async function changePassword(currentPassword, newPassword) {
  const token = localStorage.getItem('auth_token');
  const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/auth/change-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `Failed (${res.status})`);
  return data;
}
