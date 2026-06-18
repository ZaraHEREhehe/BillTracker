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
    // Stall so the caller never tries to process a response during the redirect.
    return new Promise(() => {});
  }

  return response;
}
