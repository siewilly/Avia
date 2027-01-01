import { RUNTIME_CONFIG } from '../config/runtime.config.js';

function resolveApiUrl(url) {
  const base = String(RUNTIME_CONFIG.API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (!base || /^https?:\/\//i.test(url)) return url;
  return `${base}${url}`;
}

export async function apiRequest(url, options = {}) {
  const { method = 'GET', body } = options;
  const headers = {};
  const hasExternalBase = Boolean(String(RUNTIME_CONFIG.API_BASE_URL || '').trim());
  const fetchOptions = {
    method,
    credentials: hasExternalBase ? 'include' : 'same-origin',
    headers,
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    fetchOptions.body = JSON.stringify(body);
  }

  const response = await fetch(resolveApiUrl(url), fetchOptions);
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const err = new Error(data.error || `請求失敗 (${response.status})`);
    err.status = response.status;
    err.code = data.code;
    err.quota = data.quota;
    err.feedQuota = data.feedQuota;
    err.petQuota = data.petQuota;
    err.banReason = data.banReason;
    err.banCount = data.banCount;
    err.bannedUntil = data.bannedUntil;
    throw err;
  }

  return data;
}

export function apiGet(url) {
  return apiRequest(url, { method: 'GET' });
}

export function apiPost(url, body = {}) {
  return apiRequest(url, { method: 'POST', body });
}
