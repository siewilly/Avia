import {
  MAX_FEEDS_PER_MEAL,
  MAX_PETS_PER_DAY,
  MEALS,
} from '../config/meals.config.js';
import { apiPost } from '../core/api-client.js';
import { $, escapeHtml } from '../core/dom.js';
import { formatCountdown, formatTaipeiTime, getActiveMeal } from '../core/time.js';
import { fetchQuota } from '../services/feed.service.js';

const TICK_MS = 1000;
const SYNC_INTERVAL_MS = 30000;

export function createQuotaBanner({ onQuotaSync } = {}) {
  const feedBtn = $('feedBtn');
  const petQuotaBadge = $('petQuotaBadge');
  const quotaEl = $('quota');
  const userBanNotice = $('userBanNotice');
  const previewToggleBox = $('previewToggleBox');
  const previewAnytimeCheck = $('previewAnytimeCheck');
  const scheduleHint = MEALS.map((meal) => `${meal.label} ${meal.rangeLabel}`).join('、');

  let authenticated = false;
  let previewMode = false;
  let anytimeFeed = false;
  let feedSubmitting = false;
  let feedQuota = null;
  let petQuota = null;
  let banInfo = null;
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
    banInfo = data.ban || null;
    lastMealId = data.meal?.id || null;
    lastSyncedAt = Date.now();
    if (typeof onQuotaSync === 'function') {
      onQuotaSync(data);
    }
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

  function getPetAvailability() {
    const now = getNow();
    if (!authenticated) {
      return { authenticated: false, canPet: false, reason: 'unauthenticated', remaining: 0, countdown: '' };
    }
    if (banInfo && banInfo.bannedUntil > now) {
      return { authenticated: true, canPet: false, reason: 'user_banned', ban: banInfo, remaining: 0, countdown: '' };
    }
    const maxPerDay = petQuota?.maxPerDay ?? MAX_PETS_PER_DAY;
    const remaining = petQuota ? petQuota.remaining : maxPerDay;
    const nextPetAt = petQuota?.nextPetAt || null;

    if (remaining <= 0) {
      return { authenticated: true, canPet: false, reason: 'pet_quota_exhausted', remaining: 0, maxPerDay, countdown: '' };
    }
    if (nextPetAt && now < nextPetAt) {
      return {
        authenticated: true,
        canPet: false,
        reason: 'pet_cooldown',
        remaining,
        maxPerDay,
        countdown: formatCountdown(nextPetAt - now),
      };
    }
    return { authenticated: true, canPet: true, reason: null, remaining, maxPerDay, countdown: '' };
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
      if (userBanNotice) userBanNotice.style.display = 'none';
      if (!feedSubmitting) {
        feedBtn.disabled = true;
        feedBtn.textContent = '🥣 請先登入後餵食';
      }
      if (petQuotaBadge) {
        petQuotaBadge.textContent = '🔒 登入後撫摸可累積好感度並同步實況';
      }
      quotaEl.textContent = `請先註冊或登入帳號，即可在 ${scheduleHint} 餵食，以及每日撫摸 Avia！`;
      return;
    }

    if (banInfo && banInfo.bannedUntil > now) {
      const untilText = formatTaipeiTime(banInfo.bannedUntil);
      const reasonText = banInfo.reason || '不當提醒或留言';
      const strikeCount = Number(banInfo.banCount || 1);
      if (userBanNotice) {
        userBanNotice.innerHTML = `
          <strong>🚫 你的帳號已被暫停互動至 ${escapeHtml(untilText)}</strong>
          <div><b>封禁理由：</b>${escapeHtml(reasonText)}</div>
          <div>違規次數：${strikeCount} / 3 次（累計達 3 次將永久封禁並禁止登入）</div>
        `;
        userBanNotice.style.display = 'block';
      }
      if (!feedSubmitting) {
        feedBtn.disabled = true;
        feedBtn.textContent = '🚫 帳號已被暫停互動';
      }
      if (petQuotaBadge) {
        petQuotaBadge.textContent = `🚫 暫停互動至 ${untilText}`;
      }
      quotaEl.textContent = `你的帳號已被管理員暫停互動至 ${untilText}（理由：${reasonText}，累計違規 ${strikeCount}/3 次），暫時無法餵食與摸摸。`;
      return;
    }

    if (userBanNotice) userBanNotice.style.display = 'none';

    const parts = [];

    if (!feedSubmitting) {
      if (!activeMeal) {
        hadFeedCooldown = false;
        feedBtn.disabled = true;
        feedBtn.textContent = '🥣 目前非餵食時段';
        parts.push(`餵食時段：${scheduleHint}`);
      } else {
        const isUnlimited = Boolean(feedQuota?.unlimited || (previewMode && anytimeFeed));
        if (isUnlimited) {
          hadFeedCooldown = false;
          feedBtn.disabled = false;
          feedBtn.textContent = '🥣 餵食 Avia（無限預覽）';
          parts.push(`${activeMeal.label}無限次開放`);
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
    }

    const petAvail = getPetAvailability();
    if (petAvail.reason === 'pet_quota_exhausted') {
      hadPetCooldown = false;
      if (petQuotaBadge) {
        petQuotaBadge.textContent = `💗 今日摸摸已滿 (0/${petAvail.maxPerDay}) · 仍可自由撫摸`;
      }
      parts.push(`今日摸摸 0/${petAvail.maxPerDay} 次`);
    } else if (petAvail.reason === 'pet_cooldown') {
      hadPetCooldown = true;
      if (petQuotaBadge) {
        petQuotaBadge.textContent = `⏳ 摸摸冷卻 ${petAvail.countdown}（剩餘 ${petAvail.remaining}/${petAvail.maxPerDay}）`;
      }
      parts.push(`今日摸摸 ${petAvail.remaining}/${petAvail.maxPerDay} 次（冷卻 ${petAvail.countdown}）`);
    } else {
      if (hadPetCooldown) {
        hadPetCooldown = false;
        syncFromServer();
      }
      if (petQuotaBadge) {
        petQuotaBadge.textContent = `💗 今日摸摸剩餘 ${petAvail.remaining}/${petAvail.maxPerDay} 次`;
      }
      parts.push(`今日摸摸 ${petAvail.remaining}/${petAvail.maxPerDay} 次`);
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
    getPetAvailability,
    syncFromServer,
    setAuthenticated: (flag) => {
      authenticated = Boolean(flag);
      if (!authenticated) {
        feedQuota = null;
        petQuota = null;
        banInfo = null;
      }
      render();
    },
    refresh: render,
    setFeedSubmitting,
    stop: () => clearInterval(timerId),
  };
}
