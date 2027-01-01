import { initAnalytics } from './core/analytics.js';
import { connectSse } from './core/sse-client.js';
import { createAffectionCard } from './features/affection-card.js';
import { createFeedbackBanner } from './features/feedback-banner.js';
import { initFeedForm } from './features/feed-form.js';
import { createFeedList } from './features/feed-list.js';
import { initFoodSelector } from './features/food-selector.js';
import { createLeaderboard } from './features/leaderboard.js';
import { renderMealSchedule } from './features/meal-schedule.js';
import { initPetAction } from './features/pet-action.js';
import { createQuotaBanner } from './features/quota-banner.js';
import { initUserAuth } from './features/user-auth.js';
import { initViewerPush } from './features/viewer-push.js';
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

let currentUserId = null;
let lastSeenFeedId = null;
let fallbackPollInFlight = false;

const affectionCard = createAffectionCard();
const leaderboard = createLeaderboard();
const feedList = createFeedList();

let feedbackBanner = null;
const viewerPush = initViewerPush({
  onToast: (text, durationMs) => feedbackBanner?.showToast(text, durationMs),
});
feedbackBanner = createFeedbackBanner({
  notifyFallback: viewerPush.notifyFallback,
});

const quotaBanner = createQuotaBanner({
  onQuotaSync: (data) => {
    if (redirectIfAdmin(data.user)) return;
    currentUserId = data.authenticated && data.user?.id ? Number(data.user.id) : null;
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
    currentUserId = user?.id ? Number(user.id) : null;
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
    feedbackBanner.handleNewFeedback(data.latestFeedback, { notify: false });
    feedbackBanner.handleNewBroadcast(data.latestBroadcast, { notify: false });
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
      if (feedbackBanner.getLastSeenConfirmedAt() === null) {
        feedbackBanner.setLastSeenConfirmedAt(confirmedAt);
        feedbackBanner.renderFeedback(confirmData.latestFeedback);
      } else if (confirmedAt > feedbackBanner.getLastSeenConfirmedAt()) {
        feedbackBanner.handleNewFeedback(confirmData.latestFeedback);
      }

      const broadcastId = Number(confirmData.latestBroadcast?.id || 0);
      if (feedbackBanner.getLastSeenBroadcastId() === null) {
        feedbackBanner.setLastSeenBroadcastId(broadcastId);
      } else if (broadcastId > feedbackBanner.getLastSeenBroadcastId()) {
        feedbackBanner.handleNewBroadcast(confirmData.latestBroadcast);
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
      feedbackBanner.handleNewFeedback(payload.latestFeedback);
    }
  },
  admin_broadcast: (payload) => {
    if (payload?.message) {
      feedbackBanner.handleNewBroadcast(payload);
    }
  },
  user_moderation: (payload) => {
    if (!currentUserId || Number(payload?.userId) !== currentUserId) return;
    if (payload.action === 'permanent_ban') {
      feedbackBanner.showPermanentBanBanner(payload.banReason || '');
      userAuth.applyUser(null);
      feedbackBanner.showToast('⛔ 因為你多次違反規定，所以我們決定封禁你', 12000);
    } else if (payload.action === 'ban') {
      quotaBanner.syncFromServer();
      const reasonText = payload.banReason || '不當提醒或留言';
      const strikeText = payload.banCount ? `（累計違規 ${payload.banCount}/3 次）` : '';
      feedbackBanner.showToast(`🚫 你的帳號已被暫停互動：${reasonText}${strikeText}`, 10000);
    } else if (payload.action === 'unban') {
      feedbackBanner.hidePermanentBanBanner();
      quotaBanner.syncFromServer();
      feedbackBanner.showToast('🔓 管理員已將你移出封禁名單，現在可以重新互動了！', 7000);
    }
  },
});
