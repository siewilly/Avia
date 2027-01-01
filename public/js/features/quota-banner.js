import {
  MAX_FEEDS_PER_MEAL,
  MAX_PETS_PER_DAY,
  MEALS,
} from '../config/meals.config.js';
import { apiPost } from '../core/api-client.js';
import { $ } from '../core/dom.js';
import { formatCountdown, getActiveMeal } from '../core/time.js';
import { fetchQuota } from '../services/feed.service.js';

const TICK_MS = 1000;
const SYNC_INTERVAL_MS = 30000;

export function createQuotaBanner() {
  const feedBtn = $('feedBtn');
  const petBtn = $('petBtn');
  const quotaEl = $('quota');
  const previewToggleBox = $('previewToggleBox');
  const previewAnytimeCheck = $('previewAnytimeCheck');
  const scheduleHint = MEALS.map((meal) => `${meal.label} ${meal.rangeLabel}`).join('、');

  let authenticated = false;
  let previewMode = false;
  let anytimeFeed = false;
  let feedSubmitting = false;
  let petSubmitting = false;
  let feedQuota = null;
  let petQuota = null;
  let serverOffsetMs = 0;
  let lastSyncedAt = 0;
  let syncInFlight = false;
  let lastMealId = null;
  let hadFeedCooldown = false;
  let hadPetCooldown = false;

  if (previewAnytimeCheck) {
    previewAnytimeCheck.addEventListener('change', async () => {
      previewAnytimeCheck.disabled = true;
      try {
        await apiPost('/api/preview/anytime', { enabled: previewAnytimeCheck.checked });
        await syncFromServer();
      } catch (err) {
        previewAnytimeCheck.checked = anytimeFeed;
        console.warn('Preview toggle failed:', err);
      } finally {
        previewAnytimeCheck.disabled = false;
      }
    });
  }

  function getNow() {
    return Date.now() + serverOffsetMs;
  }

  function applyFullQuota(data) {
    if (!data || typeof data !== 'object') return;
    authenticated = Boolean(data.authenticated);
    previewMode = Boolean(data.previewMode);
    anytimeFeed = Boolean(data.anytimeFeed);
    if (previewToggleBox && previewAnytimeCheck) {
      previewToggleBox.style.display = previewMode ? 'inline-flex' : 'none';
      previewAnytimeCheck.checked = anytimeFeed;
    }
    if (typeof data.serverNow === 'number') {
      serverOffsetMs = data.serverNow - Date.now();
    }
    feedQuota = data.feed || null;
    petQuota = data.pet || null;
    lastMealId = data.meal?.id || null;
    lastSyncedAt = Date.now();
    render();
  }

  function applyFeedQuota(nextFeed) {
    if (!nextFeed || typeof nextFeed !== 'object') return;
    feedQuota = nextFeed;
    if (typeof nextFeed.serverNow === 'number') {
      serverOffsetMs = nextFeed.serverNow - Date.now();
    }
    lastMealId = nextFeed.meal?.id || null;
    lastSyncedAt = Date.now();
    render();
  }

  function applyPetQuota(nextPet) {
    if (!nextPet || typeof nextPet !== 'object') return;
    petQuota = nextPet;
    if (typeof nextPet.serverNow === 'number') {
      serverOffsetMs = nextPet.serverNow - Date.now();
    }
    lastSyncedAt = Date.now();
    render();
  }

  async function syncFromServer() {
    if (syncInFlight) return;
    syncInFlight = true;
    try {
      const data = await fetchQuota();
      applyFullQuota(data);
    } catch (err) {
      console.warn('Quota sync failed:', err);
    } finally {
      syncInFlight = false;
    }
  }

  function render() {
    const now = getNow();
    const realMeal = getActiveMeal(now);
    const activeMeal =
      realMeal ||
      (previewMode && anytimeFeed
        ? feedQuota?.meal || { id: 'dinner', label: '預覽測試', rangeLabel: '預覽全天開放' }
        : null);
    const activeMealId = activeMeal?.id || null;

    if (authenticated && lastSyncedAt > 0 && activeMealId !== lastMealId) {
      lastMealId = activeMealId;
      syncFromServer();
    }

    if (!authenticated) {
      if (!feedSubmitting) {
        feedBtn.disabled = true;
        feedBtn.textContent = '🥣 請先登入後餵食';
      }
      if (!petSubmitting) {
        petBtn.disabled = true;
        petBtn.textContent = '💗 請先登入後摸摸';
      }
      quotaEl.textContent = `請先註冊或登入帳號，即可在 ${scheduleHint} 餵食，以及每日摸摸 Avia！`;
      return;
    }

    const parts = [];

    // Feed button & summary
    if (!feedSubmitting) {
      if (!activeMeal) {
        hadFeedCooldown = false;
        feedBtn.disabled = true;
        feedBtn.textContent = '🥣 目前非餵食時段';
        parts.push(`餵食時段：${scheduleHint}`);
      } else {
        const maxPerMeal = feedQuota?.maxPerMeal ?? MAX_FEEDS_PER_MEAL;
        const sameMeal = feedQuota?.meal?.id === activeMeal.id;
        const remaining = sameMeal ? feedQuota.remaining : maxPerMeal;
        const nextFeedAt = sameMeal ? feedQuota.nextFeedAt : null;

        if (remaining <= 0) {
          hadFeedCooldown = false;
          feedBtn.disabled = true;
          feedBtn.textContent = `🥣 本餐已用完 (0/${maxPerMeal})`;
          parts.push(`${activeMeal.label}剩餘 0/${maxPerMeal} 次`);
        } else if (nextFeedAt && now < nextFeedAt) {
          hadFeedCooldown = true;
          const cd = formatCountdown(nextFeedAt - now);
          feedBtn.disabled = true;
          feedBtn.textContent = `⏳ 冷卻中 ${cd}`;
          parts.push(`${activeMeal.label}剩餘 ${remaining}/${maxPerMeal} 次（冷卻 ${cd}）`);
        } else {
          if (hadFeedCooldown) {
            hadFeedCooldown = false;
            syncFromServer();
          }
          feedBtn.disabled = false;
          feedBtn.textContent = `🥣 餵食 Avia (${remaining}/${maxPerMeal})`;
          parts.push(`${activeMeal.label}剩餘 ${remaining}/${maxPerMeal} 次`);
        }
      }
    }

    // Pet button & summary
    if (!petSubmitting) {
      const maxPerDay = petQuota?.maxPerDay ?? MAX_PETS_PER_DAY;
      const petRemaining = petQuota ? petQuota.remaining : maxPerDay;
      const nextPetAt = petQuota?.nextPetAt || null;

      if (petRemaining <= 0) {
        hadPetCooldown = false;
        petBtn.disabled = true;
        petBtn.textContent = `💗 今日已達上限 (0/${maxPerDay})`;
        parts.push(`今日摸摸 0/${maxPerDay} 次`);
      } else if (nextPetAt && now < nextPetAt) {
        hadPetCooldown = true;
        const cd = formatCountdown(nextPetAt - now);
        petBtn.disabled = true;
        petBtn.textContent = `⏳ 摸摸冷卻 ${cd}`;
        parts.push(`今日摸摸 ${petRemaining}/${maxPerDay} 次（冷卻 ${cd}）`);
      } else {
        if (hadPetCooldown) {
          hadPetCooldown = false;
          syncFromServer();
        }
        petBtn.disabled = false;
        petBtn.textContent = `💗 摸摸 Avia (${petRemaining}/${maxPerDay})`;
        parts.push(`今日摸摸 ${petRemaining}/${maxPerDay} 次`);
      }
    }

    if (parts.length) {
      quotaEl.textContent = parts.join(' · ');
    }
  }

  function setFeedSubmitting(isSubmitting) {
    feedSubmitting = Boolean(isSubmitting);
    if (feedSubmitting) {
      feedBtn.disabled = true;
      feedBtn.textContent = '正在餵食…';
    } else {
      render();
    }
  }

  function setPetSubmitting(isSubmitting) {
    petSubmitting = Boolean(isSubmitting);
    if (petSubmitting) {
      petBtn.disabled = true;
      petBtn.textContent = '正在摸摸…';
    } else {
      render();
    }
  }

  render();

  const timerId = setInterval(() => {
    render();
    if (authenticated && Date.now() - lastSyncedAt >= SYNC_INTERVAL_MS) {
      syncFromServer();
    }
  }, TICK_MS);

  return {
    applyFullQuota,
    applyFeedQuota,
    applyPetQuota,
    syncFromServer,
    setAuthenticated: (flag) => {
      authenticated = Boolean(flag);
      if (!authenticated) {
        feedQuota = null;
        petQuota = null;
      }
      render();
    },
    refresh: render,
    setFeedSubmitting,
    setPetSubmitting,
    stop: () => clearInterval(timerId),
  };
}
