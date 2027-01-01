import { apiGet, apiPost } from '../core/api-client.js';

export async function fetchAdminSession() {
  return apiGet('/api/admin/me');
}

export async function loginAdmin(username, password) {
  return apiPost('/api/admin/login', { username, password });
}

export async function logoutAdmin() {
  return apiPost('/api/admin/logout');
}
