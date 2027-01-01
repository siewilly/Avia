import { apiGet, apiPost } from '../core/api-client.js';
import { $ } from '../core/dom.js';
import { safeGetItem, safeSetItem } from '../core/storage.js';
import {
  getReadyServiceWorker,
  isIosDevice,
  isStandaloneMode,
  supportsWebPush,
  urlBase64ToUint8Array,
} from '../core/web-push.js';

const VIEWER_NOTIFY_KEY = 'aviaViewerNotify';

export function initViewerPush({ onToast }) {
  const viewerNotifyBtn = $('viewerNotifyBtn');
  let viewerSwReg = null;
  let viewerPushSubscribed = false;
  let viewerNotifyEnabled =
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted' &&
    safeGetItem(VIEWER_NOTIFY_KEY) === '1';

  function updateButton() {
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
    const active = supportsWebPush()
      ? viewerPushSubscribed
      : viewerNotifyEnabled && Notification.permission === 'granted';
    viewerNotifyBtn.classList.toggle('enabled', active);
    viewerNotifyBtn.textContent = active ? '🔔 已開啟背景推播' : '🔔 開啟 Avia 回覆通知';
  }

  async function syncSubscriptionToServer(sub) {
    await apiPost('/api/push/subscribe', {
      subscription: sub.toJSON(),
      deviceLabel: navigator.userAgent.slice(0, 60),
    });
  }

  async function ensureSubscription() {
    viewerSwReg = await getReadyServiceWorker('/sw.js');
    let sub = await viewerSwReg.pushManager.getSubscription();
    if (!sub) {
      const { publicKey } = await apiGet('/api/push/vapid-public-key');
      if (!publicKey) throw new Error('伺服器未設定 VAPID 公鑰');
      sub = await viewerSwReg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }
    await syncSubscriptionToServer(sub);
    viewerPushSubscribed = true;
    return sub;
  }

  async function initState() {
    if (!supportsWebPush()) return;
    try {
      viewerSwReg = await getReadyServiceWorker('/sw.js');
      const sub = await viewerSwReg.pushManager.getSubscription();
      if (sub) {
        await syncSubscriptionToServer(sub).catch(() => {});
        viewerPushSubscribed = true;
      } else if (
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        safeGetItem(VIEWER_NOTIFY_KEY) === '1'
      ) {
        // Auto-heal legacy devices that granted permission before Web Push was added
        await ensureSubscription();
      } else {
        viewerPushSubscribed = false;
      }
      updateButton();
    } catch {
      viewerPushSubscribed = false;
      updateButton();
    }
  }

  if (viewerNotifyBtn) {
    updateButton();
    initState();
    viewerNotifyBtn.addEventListener('click', async () => {
      if (isIosDevice() && !isStandaloneMode()) {
        onToast?.('📱 iPhone 請用 Safari 點底部「分享 → 加入主畫面」，從桌面圖示打開後即可開啟通知！', 7000);
        return;
      }
      if (typeof Notification === 'undefined') return;

      viewerNotifyBtn.disabled = true;
      try {
        const canWebPush = supportsWebPush();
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
          updateButton();
          onToast?.('已關閉背景推播（頁面頂端仍會顯示即時提示）。', 4500);
          return;
        }

        const permission =
          Notification.permission === 'granted'
            ? 'granted'
            : await Notification.requestPermission();
        if (permission !== 'granted') {
          viewerNotifyEnabled = false;
          safeSetItem(VIEWER_NOTIFY_KEY, '0');
          updateButton();
          onToast?.('瀏覽器未授權通知，但頁面頂端仍會顯示即時回覆提示 💗', 5000);
          return;
        }

        if (canWebPush) {
          await ensureSubscription();
        }
        viewerNotifyEnabled = true;
        safeSetItem(VIEWER_NOTIFY_KEY, '1');
        updateButton();
        onToast?.(
          canWebPush
            ? '✅ 已開啟背景推播！即使關閉瀏覽器也能收到 Avia 回覆與廣播 💗'
            : '🔔 已開啟 Avia 回覆與廣播通知！有新消息會即時通知你。',
          5500
        );
      } catch (err) {
        onToast?.(`開啟推播失敗：${err.message}`, 6000);
      } finally {
        viewerNotifyBtn.disabled = false;
      }
    });
  }

  function notifyFallback(title, body) {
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

  return { notifyFallback };
}
