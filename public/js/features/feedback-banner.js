import { $ } from '../core/dom.js';
import { formatTaipeiTime } from '../core/time.js';
import { notifyPreviewCelebrate } from './preview-bridge.js';

export function createFeedbackBanner({ notifyFallback } = {}) {
  const replyToastEl = $('aviaReplyToast');
  const replyToastTextEl = $('aviaReplyToastText');
  const replyToastCloseEl = $('aviaReplyToastClose');
  const feedbackBanner = $('aviaFeedbackBanner');
  const permBanBanner = $('permBanBanner');
  const permBanBannerDetail = $('permBanBannerDetail');

  let replyToastTimer = null;
  let lastSeenConfirmedAt = null;
  let lastSeenBroadcastId = null;

  function hideToast() {
    if (replyToastTimer) {
      clearTimeout(replyToastTimer);
      replyToastTimer = null;
    }
    if (!replyToastEl) return;
    replyToastEl.classList.remove('show');
    replyToastEl.setAttribute('aria-hidden', 'true');
  }

  function showToast(text, durationMs = 9000) {
    if (!replyToastEl || !replyToastTextEl) return;
    replyToastTextEl.textContent = text;
    replyToastEl.classList.add('show');
    replyToastEl.setAttribute('aria-hidden', 'false');
    if (replyToastTimer) clearTimeout(replyToastTimer);
    replyToastTimer = setTimeout(hideToast, durationMs);
  }

  if (replyToastCloseEl) {
    replyToastCloseEl.addEventListener('click', hideToast);
  }

  function showPermanentBanBanner(reason = '') {
    if (!permBanBanner) return;
    if (permBanBannerDetail) {
      permBanBannerDetail.textContent = reason
        ? `最後一次封禁理由：${reason}（此帳號已累計 3 次違規，已被永久封禁且無法登入。）`
        : '此帳號已累計 3 次違規，已被永久封禁且無法登入。';
    }
    permBanBanner.style.display = 'block';
  }

  function hidePermanentBanBanner() {
    if (permBanBanner) permBanBanner.style.display = 'none';
  }

  function renderFeedback(feedback) {
    if (!feedbackBanner) return;
    if (!feedback || !feedback.mealLabel) {
      feedbackBanner.style.display = 'none';
      return;
    }
    const timeText = formatTaipeiTime(feedback.confirmedAt);
    const noteText = feedback.note ? `：「${feedback.note}」` : '！';
    feedbackBanner.textContent = `💗 Avia 已回報吃過${feedback.mealLabel}${noteText}${timeText ? `（${timeText}）` : ''}`;
    feedbackBanner.style.display = 'block';
  }

  function renderBroadcast(broadcast) {
    if (!feedbackBanner || !broadcast?.message) return;
    const timeText = formatTaipeiTime(broadcast.createdAt);
    feedbackBanner.textContent = `📣 ${broadcast.adminNickname || 'Avia'} 廣播：「${broadcast.message}」${timeText ? `（${timeText}）` : ''}`;
    feedbackBanner.style.display = 'block';
    feedbackBanner.classList.remove('pulse');
    void feedbackBanner.offsetWidth;
    feedbackBanner.classList.add('pulse');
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

    renderBroadcast(broadcast);
    notifyPreviewCelebrate();
    const who = broadcast.adminNickname || 'Avia';
    showToast(`📣 ${who} 廣播：「${broadcast.message}」`, 10000);
    notifyFallback?.(`📣 ${who} 廣播！`, broadcast.message);
  }

  function handleNewFeedback(feedback, { notify = true } = {}) {
    renderFeedback(feedback);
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

    if (feedbackBanner) {
      feedbackBanner.classList.remove('pulse');
      void feedbackBanner.offsetWidth;
      feedbackBanner.classList.add('pulse');
    }
    notifyPreviewCelebrate();

    const msg = `💗 Avia 回覆大家：我吃過${feedback.mealLabel}囉${feedback.note ? `「${feedback.note}」` : '！'}`;
    showToast(msg);
    notifyFallback?.(
      `💗 Avia 已確認${feedback.mealLabel}`,
      feedback.note || '我已經去吃飯囉！謝謝大家提醒 💗'
    );
  }

  return {
    showToast,
    hideToast,
    showPermanentBanBanner,
    hidePermanentBanBanner,
    renderFeedback,
    handleNewBroadcast,
    handleNewFeedback,
    getLastSeenConfirmedAt: () => lastSeenConfirmedAt,
    setLastSeenConfirmedAt: (val) => {
      lastSeenConfirmedAt = val;
    },
    getLastSeenBroadcastId: () => lastSeenBroadcastId,
    setLastSeenBroadcastId: (val) => {
      lastSeenBroadcastId = val;
    },
  };
}
