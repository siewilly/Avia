import { apiGet, apiPost } from '../core/api-client.js';

export async function fetchTodayConfirmations() {
  return apiGet('/api/confirmations/today');
}

export async function confirmMeal(mealId, note = '') {
  return apiPost('/api/admin/confirmations', { mealId, note });
}
