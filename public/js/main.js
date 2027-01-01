import { apiGet, apiPost } from './core/api-client.js';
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
let lastSeenBroadcastId = null;
let lastSeenFeedId = null;
let replyToastTimer = null;
let fallbackPollInFlight = false;
let viewerSwReg = null;
let viewerPushSubscribed = false;

const VIEWER_NOTIFY_KEY = 'aviaViewerNotify';
const viewerNotifyBtn = $('viewerNotifyBtn');
const replyToastEl = $('aviaReplyToast');
const replyToastTextEl = $('aviaReplyToastText');
const replyToastCloseEl = $('aviaReplyToastClose');

function isIosDevice() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isStandaloneMode() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function urlBase64ToUint8Array(base64UrlString) {
  const padding = '='.repeat((4 - (base64UrlString.length % 4)) % 4);
  const base64 = (base64UrlString + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

let viewerNotifyEnabled =
  typeof Notification !== 'undefined' &&
  Notification.permission === 'granted' &&
  safeGetItem(VIEWER_NOTIFY_KEY) === '1';

function updateViewerNotifyButton() {
  if (!viewerNotifyBtn) return;
  if (isIosDevice() && !isStandaloneMode()) {
    viewerNotifyBtn.classList.remove('enabled');
    viewerNotifyBtn.textContent = '📱 iPhone 請先加入主畫面';
    return;
  }
  if (typeof Notification === 'undefined') {
    viewerNotifyBtn.style.display = 'none';
    return;
  }
  const canWebPush = 'serviceWorker' in navigator && 'PushManager' in window;
  const active = canWebPush
    ? viewerPushSubscribed
    : viewerNotifyEnabled && Notification.permission === 'granted';
  viewerNotifyBtn.classList.toggle('enabled', active);
  viewerNotifyBtn.textContent = active ? '🔔 已開啟背景推播' : '🔔 開啟 Avia 回覆通知';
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

async function syncViewerSubscriptionToServer(sub) {
  await apiPost('/api/push/subscribe', {
    subscription: sub.toJSON(),
    deviceLabel: navigator.userAgent.slice(0, 60),
  });
}

async function ensureViewerWebPushSubscription() {
  await navigator.serviceWorker.register('/sw.js');
  viewerSwReg = await navigator.serviceWorker.ready;
  let sub = await viewerSwReg.pushManager.getSubscription();
  if (!sub) {
    const { publicKey } = await apiGet('/api/push/vapid-public-key');
    if (!publicKey) throw new Error('伺服器未設定 VAPID 公鑰');
    sub = await viewerSwReg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }
  await syncViewerSubscriptionToServer(sub);
  viewerPushSubscribed = true;
  return sub;
}

async function initViewerPushState() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    await navigator.serviceWorker.register('/sw.js');
    viewerSwReg = await navigator.serviceWorker.ready;
    const sub = await viewerSwReg.pushManager.getSubscription();
    if (sub) {
      await syncViewerSubscriptionToServer(sub).catch(() => {});
      viewerPushSubscribed = true;
    } else if (
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      safeGetItem(VIEWER_NOTIFY_KEY) === '1'
    ) {
      // Auto-heal legacy devices that granted permission before Web Push was added
      await ensureViewerWebPushSubscription();
    } else {
      viewerPushSubscribed = false;
    }
    updateViewerNotifyButton();
  } catch {
    viewerPushSubscribed = false;
    updateViewerNotifyButton();
  }
}

if (replyToastCloseEl) {
  replyToastCloseEl.addEventListener('click', hideReplyToast);
}

if (viewerNotifyBtn) {
  updateViewerNotifyButton();
  initViewerPushState();
  viewerNotifyBtn.addEventListener('click', async () => {
    if (isIosDevice() && !isStandaloneMode()) {
      showReplyToast('📱 iPhone 請用 Safari 點底部「分享 → 加入主畫面」，從桌面圖示打開後即可開啟通知！', 7000);
      return;
    }
    if (typeof Notification === 'undefined') return;

    viewerNotifyBtn.disabled = true;
    try {
      const canWebPush = 'serviceWorker' in navigator && 'PushManager' in window;
      if (viewerPushSubscribed && viewerSwReg) {
        const sub = await viewerSwReg.pushManager.getSubscription();
        if (sub) {
          const endpoint = sub.endpoint;
          await sub.unsubscribe();
          await apiPost('/api/push/unsubscribe', { endpoint }).catch(() => {});
        }
        viewerPushSubscribed = false;
        viewerNotifyEnabled = false;
        safeSetItem(VIEWER_NOTIFY_KEY, '0');
        updateViewerNotifyButton();
        showReplyToast('已關閉背景推播（頁面頂端仍會顯示即時提示）。', 4500);
        return;
      }

      const permission =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();
      if (permission !== 'granted') {
        viewerNotifyEnabled = false;
        safeSetItem(VIEWER_NOTIFY_KEY, '0');
        updateViewerNotifyButton();
        showReplyToast('瀏覽器未授權通知，但頁面頂端仍會顯示即時回覆提示 💗', 5000);
        return;
      }

      if (canWebPush) {
        await ensureViewerWebPushSubscription();
      }
      viewerNotifyEnabled = true;
      safeSetItem(VIEWER_NOTIFY_KEY, '1');
      updateViewerNotifyButton();
      showReplyToast(
        canWebPush
          ? '✅ 已開啟背景推播！即使關閉瀏覽器也能收到 Avia 回覆與廣播 💗'
          : '🔔 已開啟 Avia 回覆與廣播通知！有新消息會即時通知你。',
        5500
      );
    } catch (err) {
      showReplyToast(`開啟推播失敗：${err.message}`, 6000);
    } finally {
      viewerNotifyBtn.disabled = false;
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

function renderBroadcastBanner(broadcast) {
  const banner = $('aviaFeedbackBanner');
  if (!banner || !broadcast?.message) return;
  const timeText = formatTaipeiTime(broadcast.createdAt);
  banner.textContent = `📣 ${broadcast.adminNickname || 'Avia'} 廣播：「${broadcast.message}」${timeText ? `（${timeText}）` : ''}`;
  banner.style.display = 'block';
  banner.classList.remove('pulse');
  void banner.offsetWidth;
  banner.classList.add('pulse');
}

function showFallbackSwOrPageNotification(title, body) {
  if (viewerPushSubscribed) return; // Avoid double notification when Web Push is active
  if (!viewerNotifyEnabled || typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return;
  }
  if (viewerSwReg && typeof viewerSwReg.showNotification === 'function') {
    viewerSwReg.showNotification(title, { body, icon: '/obs/assets/happy_01.png' }).catch(() => {});
  } else if (!isIosDevice()) {
    try {
      new Notification(title, { body, icon: '/obs/assets/happy_01.png' });
    } catch {
      // Ignore Notification constructor errors on restricted browsers
    }
  }
}

function handleNewBroadcast(broadcast, { notify = true } = {}) {
  const id = Number(broadcast?.id || 0);
  if (!notify) {
    lastSeenBroadcastId = id;
    return;
  }
  if (!broadcast || !broadcast.message) return;
  if (id && lastSeenBroadcastId !== null && id <= lastSeenBroadcastId) return;
  if (id) lastSeenBroadcastId = Math.max(lastSeenBroadcastId || 0, id);

  renderBroadcastBanner(broadcast);
  notifyPreviewCelebrate();
  const who = broadcast.adminNickname || 'Avia';
  showReplyToast(`📣 ${who} 廣播：「${broadcast.message}」`, 10000);
  showFallbackSwOrPageNotification(`📣 ${who} 廣播！`, broadcast.message);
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
  showFallbackSwOrPageNotification(
    `💗 Avia 已確認${feedback.mealLabel}`,
    feedback.note || '我已經去吃飯囉！謝謝大家提醒 💗'
  );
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
    handleNewBroadcast(data.latestBroadcast, { notify: false });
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

      const broadcastId = Number(confirmData.latestBroadcast?.id || 0);
      if (lastSeenBroadcastId === null) {
        lastSeenBroadcastId = broadcastId;
      } else if (broadcastId > lastSeenBroadcastId) {
        handleNewBroadcast(confirmData.latestBroadcast);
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
  admin_broadcast: (payload) => {
    if (payload?.message) {
      handleNewBroadcast(payload);
    }
  },
});
