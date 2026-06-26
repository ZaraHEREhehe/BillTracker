/*
 * api/client.js — Base HTTP client for all backend requests.
 *
 * This is the single place in the codebase where fetch() is configured.
 * Every other api/ module uses the `request` function below — nothing
 * outside of api/ should ever call fetch() directly.
 *
 * What it does automatically on every request:
 *   1. Prepends the API base URL (read from VITE_API_BASE_URL in .env)
 *   2. Attaches the JWT bearer token from localStorage as an Authorization header
 *   3. If the server responds with 401 (token expired or invalid), clears
 *      auth data from localStorage and redirects the browser to /login
 */

const BASE_URL = import.meta.env.VITE_API_BASE_URL;

/**
 * Make an HTTP request to the backend API.
 *
 * @param {string} path        - Path relative to the API root, e.g. "/bills"
 * @param {RequestInit} [opts] - Standard fetch options: method, body, headers, …
 * @returns {Promise<Response>}
 */
export async function request(path, opts = {}) {
  const token = localStorage.getItem('auth_token');

  const headers = {
    'Content-Type': 'application/json',
    ...opts.headers,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  const response = await fetch(`${BASE_URL}${path}`, { ...opts, headers });

  if (response.status === 401) {
    localStorage.removeItem('auth_token');
    localStorage.removeItem('auth_user');
    window.location.href = '/login';
    // Short delay lets the navigation start before the error surfaces.
    // Throwing (rather than a never-settling promise) ensures finally blocks
    // in callers always run and loading spinners never hang indefinitely.
    await new Promise(r => setTimeout(r, 300));
    throw new Error('Session expired. Redirecting to login…');
  }

  return response;
}
