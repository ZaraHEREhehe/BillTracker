import { request } from './client';

export async function submitAccessRequest(body) {
  const BASE_URL = import.meta.env.VITE_API_BASE_URL;
  const res = await fetch(`${BASE_URL}/users/access-requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `Request failed (${res.status})`);
  return data;
}

export async function getAccessRequests(statusFilter) {
  const qs = statusFilter ? `?status_filter=${statusFilter}` : '';
  const res = await request(`/users/access-requests${qs}`);
  if (!res.ok) throw new Error(`Failed to load requests (${res.status})`);
  return res.json();
}

export async function approveAccessRequest(requestId, body) {
  const res = await request(`/users/access-requests/${requestId}/approve`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `Approval failed (${res.status})`);
  return data;
}

export async function rejectAccessRequest(requestId, notes) {
  const res = await request(`/users/access-requests/${requestId}/reject`, {
    method: 'POST',
    body: JSON.stringify({ notes }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `Rejection failed (${res.status})`);
  return data;
}

export async function listUsers() {
  const res = await request('/users/');
  if (!res.ok) throw new Error(`Failed to load users (${res.status})`);
  return res.json();
}

export async function forceResetPassword(userId, newPassword) {
  const res = await request(`/users/${userId}/force-reset`, {
    method: 'POST',
    body: JSON.stringify({ new_password: newPassword }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `Reset failed (${res.status})`);
  return data;
}

export async function suspendUser(userId, notes) {
  const res = await request(`/users/${userId}/suspend`, {
    method: 'PUT',
    body: JSON.stringify({ notes }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `Suspend failed (${res.status})`);
  return data;
}

export async function reactivateUser(userId, notes) {
  const res = await request(`/users/${userId}/reactivate`, {
    method: 'PUT',
    body: JSON.stringify({ notes }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? `Reactivate failed (${res.status})`);
  return data;
}
