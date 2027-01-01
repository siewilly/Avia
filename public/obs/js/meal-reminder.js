import { safeGetItem, safeSetItem } from '../../js/core/storage.js';
import { getActiveMeal, getTaipeiDayKey } from '../../js/core/time.js';
import { fetchTodayConfirmations } from '../../js/services/meal-confirmation.service.js';
import { OBS_TIMING } from './config/pet.config.js';

export function createMealReminder({ reminderEl }) {
  let activeDayKey = '';
  let todayConfirmations = {};
  let serverOffsetMs = 0;
  let checkTimerId = null;
  let hideTimerId = null;
  let lastShownAt = 0;
  let syncInFlight = false;

  function getNow() {
    return Date.now() + serverOffsetMs;
  }

  function hideBanner() {
    if (hideTimerId) {
      clearTimeout(hideTimerId);
      hideTimerId = null;
    }
    reminderEl.style.display = 'none';
  }

  function applyConfirmations(dayKey, confirmations = {}) {
    if (dayKey && activeDayKey && dayKey !== activeDayKey) return;
    if (dayKey && !activeDayKey) activeDayKey = dayKey;
    todayConfirmations = confirmations || {};
    const meal = getActiveMeal(getNow());
    if (meal && todayConfirmations?.[meal.id]?.confirmed) {
      hideBanner();
    }
  }

  async function syncConfirmations() {
    if (syncInFlight) return;
    syncInFlight = true;
    try {
      const data = await fetchTodayConfirmations();
      if (typeof data.serverNow === 'number') {
        serverOffsetMs = data.serverNow - Date.now();
      }
      activeDayKey = data.dayKey || getTaipeiDayKey(getNow());
      todayConfirmations = data.confirmations || {};
      const meal = getActiveMeal(getNow());
      if (meal && todayConfirmations?.[meal.id]?.confirmed) {
        hideBanner();
      }
    } catch (err) {
      console.warn('Failed to fetch meal confirmations:', err);
    } finally {
      syncInFlight = false;
    }
  }

  function checkReminder() {
    const nowMs = getNow();
    const dayKey = getTaipeiDayKey(nowMs);
    if (dayKey !== activeDayKey) {
      activeDayKey = dayKey;
      todayConfirmations = {};
      syncConfirmations();
    }

    const meal = getActiveMeal(nowMs);
    if (!meal || todayConfirmations?.[meal.id]?.confirmed) {
      hideBanner();
      return;
    }

    const storageKey = `aviaReminder:${dayKey}:${meal.id}`;
    const lastNotified = Number(safeGetItem(storageKey) || 0);
    if (
      nowMs - lastNotified >= OBS_TIMING.REMINDER_COOLDOWN_MS &&
      nowMs - lastShownAt >= OBS_TIMING.REMINDER_LOCAL_GAP_MS
    ) {
      reminderEl.textContent = `🍚 Avia，該吃${meal.label}囉！記得照顧自己 💗`;
      reminderEl.style.display = 'block';
      safeSetItem(storageKey, nowMs);
      lastShownAt = nowMs;

      if (hideTimerId) clearTimeout(hideTimerId);
      hideTimerId = setTimeout(() => {
        reminderEl.style.display = 'none';
        hideTimerId = null;
      }, OBS_TIMING.REMINDER_VISIBLE_MS);
    }
  }

  async function start() {
    if (checkTimerId) return;
    await syncConfirmations();
    checkReminder();
    checkTimerId = setInterval(checkReminder, OBS_TIMING.REMINDER_CHECK_MS);
  }

  function showExternalReminder(text) {
    if (!reminderEl) return;
    reminderEl.textContent = text;
    reminderEl.style.display = 'block';
    if (hideTimerId) clearTimeout(hideTimerId);
    hideTimerId = setTimeout(() => {
      reminderEl.style.display = 'none';
      hideTimerId = null;
    }, OBS_TIMING.REMINDER_VISIBLE_MS);
  }

  function stop() {
    if (checkTimerId) {
      clearInterval(checkTimerId);
      checkTimerId = null;
    }
    activeDayKey = '';
    hideBanner();
  }

  return { start, stop, applyConfirmations, showExternalReminder };
}
