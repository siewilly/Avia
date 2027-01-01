import { MEALS } from '../config/meals.config.js';
import { $ } from '../core/dom.js';
import {
  confirmMeal,
  fetchTodayConfirmations,
} from '../services/meal-confirmation.service.js';

export function createAdminConfirmations() {
  const statusEl = $('confirmStatus');
  const buttons = Array.from(document.querySelectorAll('[data-confirm]'));
  const mealById = new Map(MEALS.map((meal) => [meal.id, meal]));

  let active = false;

  function applyConfirmations(confirmations = {}) {
    for (const btn of buttons) {
      const mealId = btn.dataset.confirm;
      const meal = mealById.get(mealId);
      const label = meal ? meal.label : mealId;
      const isConfirmed = Boolean(confirmations?.[mealId]?.confirmed);

      btn.classList.toggle('confirmed', isConfirmed);
      btn.textContent = isConfirmed ? `✓ ${label}已確認` : `我吃${label}了！`;
    }
  }

  async function refresh() {
    if (!active) return;
    try {
      const data = await fetchTodayConfirmations();
      applyConfirmations(data.confirmations || {});
    } catch (err) {
      statusEl.textContent = `無法讀取今日確認狀態：${err.message}`;
    }
  }

  buttons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!active) return;
      const mealId = btn.dataset.confirm;
      const meal = mealById.get(mealId);
      const label = meal ? meal.label : mealId;

      btn.disabled = true;
      try {
        const result = await confirmMeal(mealId);
        applyConfirmations(result.confirmations || {});
        statusEl.textContent = `已記錄${label}！OBS 會停止這個餐次的提醒。`;
      } catch (err) {
        statusEl.textContent = `紀錄失敗：${err.message}`;
      } finally {
        btn.disabled = false;
      }
    });
  });

  function start() {
    active = true;
    refresh();
  }

  function stop() {
    active = false;
    applyConfirmations({});
  }

  return { start, stop, refresh, applyConfirmations };
}
