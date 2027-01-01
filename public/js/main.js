import { $ } from './core/dom.js';
import { initAnalytics } from './core/analytics.js';
import { connectSse } from './core/sse-client.js';
import { safeGetItem, safeSetItem } from './core/storage.js';
import { formatTaipeiTime } from './core/time.js';
import { createAffectionCard } from './features/affection-card.js';
import { initFeedForm } from './features/feed-form.js';
import { createFeedList } from './features/feed-list.js';
import { initFoodSelector } from './features/food-selector.js';
import { createLeaderboard } from './features/leaderboard.js';
import { renderMealSchedule } from './features/meal-schedule.js';
import { initPetAction } from './features/pet-action.js';
import { notifyPreviewCelebrate } from './features/preview-bridge.js';
import { createQuotaBanner } from './features/quota-banner.js';
import { initUserAuth } from './features/user-auth.js';
import { fetchLeaderboard } from './services/affection.service.js';
import { fetchRecentFeeds } from './services/feed.service.js';
import { fetchTodayConfirmations } from './services/meal-confirmation.service.js';

initAnalytics();
const foodSelector = initFoodSelector();
renderMealSchedule();

function redirectIfAdmin(user) {
  if (user?.isAdmin) {
    window.location.replace('avia/');
    return true;
  }
  return false;
}

const affectionCard = createAffectionCard();
const leaderboard = createLeaderboard();
const quotaBanner = createQuotaBanner({
  onQuotaSync: (data) => {
    if (redirectIfAdmin(data.user)) return;
    if (data.favoriteFoodId) {
      foodSelector.setFavoriteFood(data.favoriteFoodId);
    }
    if (data.authenticated && data.affection) {
      affectionCard.render(data.affection);
    } else {
      affectionCard.clear();
    }
  },
});
const feedList = createFeedList();
let lastSeenConfirmedAt = null;
let lastSeenFeedId = null;
let replyToastTimer = null;
let fallbackPollInFlight = false;

const VIEWER_NOTIFY_KEY = 'aviaViewerNotify';
const viewerNotifyBtn = $('viewerNotifyBtn');
const replyToastEl = $('aviaReplyToast');
const replyToastTextEl = $('aviaReplyToastText');
const replyToastCloseEl = $('aviaReplyToastClose');

let viewerNotifyEnabled =
  typeof Notification !== 'undefined' &&
  Notification.permission === 'granted' &&
  safeGetItem(VIEWER_NOTIFY_KEY) === '1';

function updateViewerNotifyButton() {
  if (!viewerNotifyBtn) return;
  if (typeof Notification === 'undefined') {
    viewerNotifyBtn.style.display = 'none';
    return;
  }
  const active = viewerNotifyEnabled && Notification.permission === 'granted';
  viewerNotifyBtn.classList.toggle('enabled', active);
  viewerNotifyBtn.textContent = active ? '🔔 已開啟回覆通知' : '🔔 開啟 Avia 回覆通知';
}

function hideReplyToast() {
  if (replyToastTimer) {
    clearTimeout(replyToastTimer);
    replyToastTimer = null;
  }
  if (!replyToastEl) return;
  replyToastEl.classList.remove('show');
  replyToastEl.setAttribute('aria-hidden', 'true');
}

function showReplyToast(text, durationMs = 9000) {
  if (!replyToastEl || !replyToastTextEl) return;
  replyToastTextEl.textContent = text;
  replyToastEl.classList.add('show');
  replyToastEl.setAttribute('aria-hidden', 'false');
  if (replyToastTimer) clearTimeout(replyToastTimer);
  replyToastTimer = setTimeout(hideReplyToast, durationMs);
}

if (replyToastCloseEl) {
  replyToastCloseEl.addEventListener('click', hideReplyToast);
}

if (viewerNotifyBtn) {
  updateViewerNotifyButton();
  viewerNotifyBtn.addEventListener('click', async () => {
    if (typeof Notification === 'undefined') return;
    if (Notification.permission === 'granted') {
      viewerNotifyEnabled = !viewerNotifyEnabled;
      safeSetItem(VIEWER_NOTIFY_KEY, viewerNotifyEnabled ? '1' : '0');
      updateViewerNotifyButton();
      showReplyToast(
        viewerNotifyEnabled
          ? '🔔 已開啟 Avia 回覆通知！Avia 回報吃飯時會即時通知你。'
          : '已暫停瀏覽器系統通知（頁面頂端仍會顯示即時提示）。',
        4500
      );
      return;
    }

    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      viewerNotifyEnabled = true;
      safeSetItem(VIEWER_NOTIFY_KEY, '1');
      updateViewerNotifyButton();
      showReplyToast('🔔 已開啟 Avia 回覆通知！Avia 回報吃飯時會即時通知你。', 5000);
    } else {
      viewerNotifyEnabled = false;
      safeSetItem(VIEWER_NOTIFY_KEY, '0');
      updateViewerNotifyButton();
      showReplyToast('瀏覽器未授權通知，但頁面頂端仍會顯示即時回覆提示 💗', 5000);
    }
  });
}

function renderAviaFeedback(feedback) {
  const banner = $('aviaFeedbackBanner');
  if (!banner) return;
  if (!feedback || !feedback.mealLabel) {
    banner.style.display = 'none';
    return;
  }
  const timeText = formatTaipeiTime(feedback.confirmedAt);
  const noteText = feedback.note ? `：「${feedback.note}」` : '！';
  banner.textContent = `💗 Avia 已回報吃過${feedback.mealLabel}${noteText}${timeText ? `（${timeText}）` : ''}`;
  banner.style.display = 'block';
}

function handleNewFeedback(feedback, { notify = true } = {}) {
  renderAviaFeedback(feedback);
  const confirmedAt = Number(feedback?.confirmedAt || 0);
  if (!notify) {
    lastSeenConfirmedAt = confirmedAt;
    return;
  }
  if (!feedback || !feedback.mealLabel) return;
  if (confirmedAt && lastSeenConfirmedAt !== null && confirmedAt <= lastSeenConfirmedAt) {
    return;
  }
  if (confirmedAt) {
    lastSeenConfirmedAt = Math.max(lastSeenConfirmedAt || 0, confirmedAt);
  }

  const banner = $('aviaFeedbackBanner');
  if (banner) {
    banner.classList.remove('pulse');
    void banner.offsetWidth;
    banner.classList.add('pulse');
  }
  notifyPreviewCelebrate();

  const msg = `💗 Avia 回覆大家：我吃過${feedback.mealLabel}囉${feedback.note ? `「${feedback.note}」` : '！'}`;
  showReplyToast(msg);

  if (
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted' &&
    viewerNotifyEnabled
  ) {
    try {
      new Notification(`💗 Avia 已確認${feedback.mealLabel}`, {
        body: feedback.note || '我已經去吃飯囉！謝謝大家提醒 💗',
        icon: '/obs/assets/happy_01.png',
      });
    } catch {
      // Ignore Notification constructor errors on restricted browsers
    }
  }
}

initFeedForm({
  getSelectedFood: foodSelector.getSelectedFood,
  quotaBanner,
  affectionCard,
  onFeedSuccess: (event) => {
    if (typeof event?.id === 'number') {
      lastSeenFeedId = Math.max(lastSeenFeedId || 0, event.id);
    }
    feedList.prependEntry(event);
  },
});
initPetAction({ quotaBanner, affectionCard });

const userAuth = initUserAuth({
  onAuthChange: (user) => {
    if (redirectIfAdmin(user)) return;
    quotaBanner.setAuthenticated(Boolean(user));
    if (user) {
      quotaBanner.syncFromServer();
    } else {
      affectionCard.clear();
    }
  },
});

async function loadInitialFeeds() {
  try {
    const entries = await fetchRecentFeeds();
    lastSeenFeedId = entries.reduce((max, item) => Math.max(max, Number(item?.id) || 0), 0);
    feedList.setEntries(entries);
  } catch (err) {
    feedList.renderError(err.message);
  }
}

async function loadInitialLeaderboard() {
  try {
    const entries = await fetchLeaderboard();
    leaderboard.setEntries(entries);
  } catch (err) {
    console.warn('Leaderboard load failed:', err);
  }
}

async function loadInitialFeedback() {
  try {
    const data = await fetchTodayConfirmations();
    handleNewFeedback(data.latestFeedback, { notify: false });
  } catch {
    // Non-fatal
  }
}

async function runFallbackPoll() {
  if (fallbackPollInFlight) return;
  fallbackPollInFlight = true;
  try {
    const [confirmData, feeds] = await Promise.all([
      fetchTodayConfirmations().catch(() => null),
      fetchRecentFeeds().catch(() => null),
    ]);

    if (confirmData) {
      const confirmedAt = Number(confirmData.latestFeedback?.confirmedAt || 0);
      if (lastSeenConfirmedAt === null) {
        lastSeenConfirmedAt = confirmedAt;
        renderAviaFeedback(confirmData.latestFeedback);
      } else if (confirmedAt > lastSeenConfirmedAt) {
        handleNewFeedback(confirmData.latestFeedback);
      }
    }

    if (Array.isArray(feeds)) {
      if (lastSeenFeedId === null) {
        lastSeenFeedId = feeds.reduce((max, item) => Math.max(max, Number(item?.id) || 0), 0);
      } else {
        const newFeeds = feeds
          .filter((item) => typeof item?.id === 'number' && item.id > lastSeenFeedId)
          .sort((a, b) => a.id - b.id);
        for (const item of newFeeds) {
          lastSeenFeedId = Math.max(lastSeenFeedId, item.id);
          feedList.prependEntry(item);
        }
      }
    }
  } finally {
    fallbackPollInFlight = false;
  }
}

loadInitialFeeds();
loadInitialLeaderboard();
loadInitialFeedback();
quotaBanner.syncFromServer();
userAuth.restoreSession();
setInterval(runFallbackPoll, 5000);

connectSse('public', {
  feed: (event) => {
    if (typeof event?.id === 'number') {
      if (lastSeenFeedId !== null && event.id <= lastSeenFeedId) return;
      lastSeenFeedId = Math.max(lastSeenFeedId || 0, event.id);
    }
    feedList.prependEntry(event);
  },
  leaderboard: (payload) => {
    if (Array.isArray(payload?.entries)) {
      leaderboard.setEntries(payload.entries);
    }
  },
  meal_confirmed: (payload) => {
    if (payload?.latestFeedback) {
      handleNewFeedback(payload.latestFeedback);
    }
  },
});
