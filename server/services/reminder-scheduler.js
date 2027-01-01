import { sendWebPushNotification } from '../push/web-push.js';
import { getDayConfirmations } from '../repositories/meal-confirmation.repo.js';
import {
  countMealFeedActivity,
  deletePushSubscription,
  getMealReminderLog,
  getOwnerPreferences,
  listPushSubscriptions,
  recordMealReminderSent,
} from '../repositories/reminder.repo.js';
import { getActiveMeal, getTaipeiDayKey } from '../utils/time.js';

export function createReminderScheduler({
  db,
  eventBus,
  vapid,
  fetchImpl = fetch,
  nowFn = () => Date.now(),
  intervalMs = 60000,
  isAnytimeFeedEnabled = () => false,
}) {
  let timerId = null;
  let lastFeedPushAt = 0;

  async function broadcastWebPush(payload, role = 'admin') {
    const subs = listPushSubscriptions(db, role);
    let sent = 0;
    let removed = 0;
    const errors = [];

    for (const sub of subs) {
      const result = await sendWebPushNotification({
        subscription: sub,
        payload,
        vapid,
        fetchImpl,
      });
      if (result.ok) {
        sent += 1;
      } else {
        errors.push({ status: result.status, error: result.error || 'push_failed' });
        if (result.expired) {
          deletePushSubscription(db, sub.endpoint);
          removed += 1;
        }
      }
    }
    return { total: subs.length, sent, removed, errors };
  }

  async function sendViewerPush(payload) {
    return broadcastWebPush(payload, 'viewer');
  }

  async function notifyFeed(event) {
    const now = nowFn();
    const prefs = getOwnerPreferences(db);
    if (prefs.dndEnabled || !prefs.notifyOnFeed) {
      return { notified: false, reason: 'disabled' };
    }
    const mealId =
      event?.meal || getActiveMeal(now)?.id || (isAnytimeFeedEnabled() ? 'dinner' : null);
    if (mealId) {
      const confirmations = getDayConfirmations(db, getTaipeiDayKey(now));
      if (confirmations?.[mealId]?.confirmed) {
        return { notified: false, reason: 'already_confirmed' };
      }
    }
    const cooldownMs = isAnytimeFeedEnabled() ? 15000 : 60000;
    if (now - lastFeedPushAt < cooldownMs) {
      return { notified: false, reason: 'throttled' };
    }
    lastFeedPushAt = now;
    const payload = {
      title: `🥕 ${event?.nickname || '飼養員'} 投餵了 ${event?.food || '飼料'}`,
      body: event?.message ? `「${event.message}」` : '記得照顧自己喔 💗',
      url: '/avia/',
      createdAt: now,
    };
    const pushResult = await broadcastWebPush(payload, 'admin');
    return { notified: true, payload, pushResult };
  }

  async function handleFeedActivity(event) {
    const rem = await evaluateAndNotify();
    if (rem?.notified) return rem;
    return notifyFeed(event);
  }

  async function evaluateAndNotify() {
    const now = nowFn();
    const meal =
      getActiveMeal(now) ||
      (isAnytimeFeedEnabled()
        ? { id: 'dinner', label: '晚餐（預覽測試）', rangeLabel: '預覽全天開放' }
        : null);
    if (!meal) return { notified: false, reason: 'outside_meal_hours' };

    const prefs = getOwnerPreferences(db);
    if (prefs.dndEnabled) return { notified: false, reason: 'dnd_enabled' };

    const dayKey = getTaipeiDayKey(now);
    const confirmations = getDayConfirmations(db, dayKey);
    if (confirmations?.[meal.id]?.confirmed) {
      return { notified: false, reason: 'already_confirmed' };
    }

    const log = getMealReminderLog(db, { dayKey, mealId: meal.id });
    if (log && now - log.lastNotifiedAt < prefs.reminderIntervalMs) {
      return { notified: false, reason: 'throttled' };
    }

    const activity = countMealFeedActivity(db, { dayKey, mealId: meal.id });
    const title = `🍚 Avia，該吃${meal.label}囉！`;
    const body =
      activity.userCount > 0
        ? `已經有 ${activity.userCount} 位飼養員（共 ${activity.feedCount} 次投餵）提醒你吃${meal.label}囉！記得照顧自己 💗`
        : `現在是${meal.label}時間（${meal.rangeLabel}），記得吃飯並點擊回報喔 💗`;

    const payload = {
      dayKey,
      mealId: meal.id,
      mealLabel: meal.label,
      title,
      body,
      url: '/avia/',
      feedCount: activity.feedCount,
      userCount: activity.userCount,
      createdAt: now,
    };

    recordMealReminderSent(db, { dayKey, mealId: meal.id, now });
    eventBus.broadcast(['obs', 'desktop'], 'meal_reminder', payload);
    const pushResult = await broadcastWebPush(payload);

    return { notified: true, payload, pushResult };
  }

  async function sendTestPush() {
    const payload = {
      title: '💗 Avia 提醒測試成功！',
      body: '手機推播與桌寵通知皆已正常連線，用餐時間與觀眾提醒都會準時送到這裡。',
      url: '/avia/',
      createdAt: nowFn(),
    };
    const desktopNotified = eventBus.clientCount('desktop');
    eventBus.broadcast(['obs', 'desktop'], 'meal_reminder', {
      ...payload,
      mealId: null,
      mealLabel: '測試',
      isTest: true,
    });
    const pushResult = await broadcastWebPush(payload);
    return { ...pushResult, desktopNotified };
  }

  function start() {
    if (timerId || intervalMs <= 0) return;
    timerId = setInterval(() => {
      evaluateAndNotify().catch((err) => {
        console.warn('Reminder scheduler error:', err.message);
      });
    }, intervalMs);
    if (typeof timerId.unref === 'function') {
      timerId.unref();
    }
  }

  function stop() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  return {
    start,
    stop,
    evaluateAndNotify,
    sendTestPush,
    sendViewerPush,
    notifyFeed,
    handleFeedActivity,
  };
}
