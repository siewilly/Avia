import { RECENT_FEED_LIMIT } from '../config/meals.config.js';
import { apiGet, apiPost } from '../core/api-client.js';

export async function fetchQuota() {
  return apiGet('/api/quota');
}

export async function fetchRecentFeeds(limit = RECENT_FEED_LIMIT) {
  const data = await apiGet(`/api/feeds?limit=${encodeURIComponent(limit)}`);
  return data.entries || [];
}

export async function submitFeed({ food, message }) {
  return apiPost('/api/feeds', { food, message });
}
