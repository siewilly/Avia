import { apiGet } from '../core/api-client.js';

export async function fetchLeaderboard(limit = 5) {
  const data = await apiGet(`/api/affection/leaderboard?limit=${encodeURIComponent(limit)}`);
  return data.entries || [];
}
