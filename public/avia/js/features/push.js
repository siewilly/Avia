import { apiGet, apiPost } from '../../../js/core/api-client.js';
import { $ } from '../../../js/core/dom.js';
import {
  getReadyServiceWorker,
  isIosDevice,
  isStandaloneMode,
  supportsWebPush,
  urlBase64ToUint8Array,
} from '../../../js/core/web-push.js';

export function createAdminPush() {
  const statPushCount = $('statPushCount');
  const pushStatusText = $('pushStatusText');
  const pushEnableBtn = $('pushEnableBtn');
  const pushDisableBtn = $('pushDisableBtn');
  const pushTestBtn = $('pushTestBtn');

  let swRegistration = null;
  let lastAdminSubCount = 0;
  let lastViewerSubCount = 0;

  function updateStat(subCount, viewerCount) {
    if (typeof subCount === 'number') lastAdminSubCount = subCount;
    if (typeof viewerCount === 'number') lastViewerSubCount = viewerCount;
    if (statPushCount) {
      statPushCount.textContent = `管理 ${lastAdminSubCount} · 觀眾 ${lastViewerSubCount}`;
    }
  }

  async function refreshState(
    subscriptionCount = lastAdminSubCount,
    viewerSubscriptionCount = lastViewerSubCount
  ) {
    updateStat(subscriptionCount, viewerSubscriptionCount);
    if (isIosDevice() && !isStandaloneMode()) {
      pushStatusText.textContent =
        'iPhone / iPad 請先用 Safari 點「分享 → 加入主畫面」，再從主畫面圖示打開開啟推播';
      pushEnableBtn.disabled = true;
      pushDisableBtn.style.display = 'none';
      return;
    }

    if (!supportsWebPush()) {
      pushStatusText.textContent = '此瀏覽器不支援 Web Push（iPhone 請先加入主畫面）';
      pushEnableBtn.disabled = true;
      pushDisableBtn.style.display = 'none';
      return;
    }

    try {
      swRegistration = await getReadyServiceWorker('/sw.js');
      const sub = await swRegistration.pushManager.getSubscription();
      const viewerNote = `｜觀眾訂閱：${lastViewerSubCount} 台`;
      if (sub) {
        pushStatusText.textContent = `✅ 本機已開啟推播（管理員訂閱：${lastAdminSubCount} 台${viewerNote}）`;
        pushEnableBtn.style.display = 'none';
        pushDisableBtn.style.display = 'inline-block';
      } else {
        pushStatusText.textContent = `目前本機尚未開啟推播（管理員訂閱：${lastAdminSubCount} 台${viewerNote}）`;
        pushEnableBtn.style.display = 'inline-block';
        pushDisableBtn.style.display = 'none';
      }
    } catch (err) {
      pushStatusText.textContent = `推播初始化失敗：${err.message}`;
    }
  }

  pushEnableBtn.addEventListener('click', async () => {
    if (!supportsWebPush()) return;
    pushEnableBtn.disabled = true;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        pushStatusText.textContent = '尚未授權通知權限，請在瀏覽器設定開啟';
        return;
      }

      swRegistration = await getReadyServiceWorker('/sw.js');
      const { publicKey } = await apiGet('/api/push/vapid-public-key');
      if (!publicKey) throw new Error('伺服器未設定 VAPID 公鑰');

      const subscription = await swRegistration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      const res = await apiPost('/api/admin/push/subscribe', {
        subscription: subscription.toJSON(),
        deviceLabel: navigator.userAgent.slice(0, 60),
      });
      await refreshState(res.subscriptionCount || 1);
    } catch (err) {
      pushStatusText.textContent = `開啟推播失敗：${err.message}`;
    } finally {
      pushEnableBtn.disabled = false;
    }
  });

  pushDisableBtn.addEventListener('click', async () => {
    if (!swRegistration) return;
    pushDisableBtn.disabled = true;
    try {
      const sub = await swRegistration.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        const res = await apiPost('/api/admin/push/unsubscribe', { endpoint });
        await refreshState(res.subscriptionCount || 0);
      }
    } catch (err) {
      pushStatusText.textContent = `關閉推播失敗：${err.message}`;
    } finally {
      pushDisableBtn.disabled = false;
    }
  });

  pushTestBtn.addEventListener('click', async () => {
    pushTestBtn.disabled = true;
    try {
      const res = await apiPost('/api/admin/push/test');
      const sent = res.result?.sent ?? 0;
      const total = res.result?.total ?? 0;
      const desktopNotified = res.result?.desktopNotified ?? 0;
      const errors = Array.isArray(res.result?.errors) ? res.result.errors : [];
      let msg =
        total === 0
          ? `已發送測試通知（已連線桌寵：${desktopNotified} 台；手機推播尚未開啟）`
          : `已發送測試通知（已連線桌寵：${desktopNotified} 台；手機推播成功 ${sent}/${total} 台）`;
      if (errors.length) {
        msg += `｜失敗原因：HTTP ${errors[0].status} ${errors[0].error || ''}`;
      }
      pushStatusText.textContent = msg;
    } catch (err) {
      pushStatusText.textContent = `測試通知失敗：${err.message}`;
    } finally {
      pushTestBtn.disabled = false;
    }
  });

  return { refreshState };
}
