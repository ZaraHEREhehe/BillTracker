/*
 * api/client.js — Base HTTP client for all backend requests.
 *
 * This is the single place in the codebase where fetch() is configured.
 * Every other api/ module uses the `request` function below — nothing
 * outside of api/ should ever call fetch() directly.
 *
 * What it does automatically on every request:
 *   1. Prepends the API base URL (read from VITE_API_BASE_URL in .env)
 *   2. Sends the HttpOnly session cookie automatically via credentials:'include'
 *      (the browser handles this — no token ever touches JavaScript)
 *   3. If the server responds with 401, redirects the browser to /login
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
  const headers = {
    'Content-Type': 'application/json',
    ...opts.headers,
  };

  const response = await fetch(`${BASE_URL}${path}`, {
    ...opts,
    headers,
    credentials: 'include',
  });

  if (response.status === 401) {
    window.location.href = '/login';
    // Short delay lets the navigation start before the error surfaces.
    await new Promise(r => setTimeout(r, 300));
    throw new Error('Session expired. Redirecting to login…');
  }

  return response;
}