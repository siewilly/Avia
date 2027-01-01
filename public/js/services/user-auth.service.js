import { apiGet, apiPost } from '../core/api-client.js';

export async function fetchCurrentUser() {
  return apiGet('/api/auth/me');
}

export async function registerUser({ username, nickname, password }) {
  return apiPost('/api/auth/register', { username, nickname, password });
}

export async function loginUser({ username, password }) {
  return apiPost('/api/auth/login', { username, password });
}

export async function logoutUser() {
  return apiPost('/api/auth/logout');
}
