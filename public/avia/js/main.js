import { apiGet, apiPost } from '../../js/core/api-client.js';
import { $ } from '../../js/core/dom.js';
import { fetchAdminSession, loginAdmin, logoutAdmin } from '../../js/services/admin-auth.service.js';
import { fetchTodayConfirmations } from '../../js/services/meal-confirmation.service.js';

const MEAL_LABELS = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
};

const loginCard = $('aviaLoginCard');
const mainArea = $('aviaMainArea');
const backHomeLink = $('aviaBackHomeLink');
const usernameInput = $('aviaUsername');
const passwordInput = $('aviaPassword');
const loginBtn = $('aviaLoginBtn');
const loginStatus = $('aviaLoginStatus');
const logoutBtn = $('aviaLogoutBtn');
const accountPill = $('aviaAccountPill');

const noteInput = $('aviaNoteInput');
const confirmStatus = $('aviaConfirmStatus');
const confirmButtons = Array.from(document.querySelectorAll('[data-avia-confirm]'));

const pushStatusText = $('pushStatusText');
const pushEnableBtn = $('pushEnableBtn');
const pushDisableBtn = $('pushDisableBtn');
const pushTestBtn = $('pushTestBtn');

const dndToggle = $('dndToggle');
const dndLabel = $('dndLabel');
const intervalSelect = $('intervalSelect');
const prefStatus = $('prefStatus');

let swRegistration = null;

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

function applyConfirmations(confirmations = {}) {
  for (const btn of confirmButtons) {
    const mealId = btn.dataset.aviaConfirm;
    const label = MEAL_LABELS[mealId] || mealId;
    const info = confirmations?.[mealId];
    const done = Boolean(info?.confirmed);
    btn.classList.toggle('confirmed', done);
    btn.textContent = done
      ? `✓ ${label}已回報${info.note ? `（${info.note}）` : ''}`
      : `我吃${label}了！`;
  }
}

function applyPreferences(prefs = {}) {
  const dnd = Boolean(prefs.dndEnabled);
  dndToggle.checked = dnd;
  dndLabel.textContent = dnd ? '已開啟' : '關閉';
  if (prefs.reminderIntervalMs) {
    intervalSelect.value = String(prefs.reminderIntervalMs);
  }
}

async function refreshPushState(subscriptionCount = 0) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    pushStatusText.textContent = '此瀏覽器不支援 Web Push（iPhone 請先加入主畫面）';
    pushEnableBtn.disabled = true;
    pushDisableBtn.style.display = 'none';
    return;
  }

  try {
    swRegistration = await navigator.serviceWorker.register('/sw.js');
    const sub = await swRegistration.pushManager.getSubscription();
    if (sub) {
      pushStatusText.textContent = `✅ 本機已開啟推播（目前已訂閱裝置數：${subscriptionCount}）`;
      pushEnableBtn.style.display = 'none';
      pushDisableBtn.style.display = 'inline-block';
    } else {
      pushStatusText.textContent = `目前本機尚未開啟推播（已訂閱裝置數：${subscriptionCount}）`;
      pushEnableBtn.style.display = 'inline-block';
      pushDisableBtn.style.display = 'none';
    }
  } catch (err) {
    pushStatusText.textContent = `推播初始化失敗：${err.message}`;
  }
}

async function loadDashboard() {
  const [confirmData, settingsData] = await Promise.all([
    fetchTodayConfirmations(),
    apiGet('/api/admin/reminder-settings'),
  ]);
  applyConfirmations(confirmData.confirmations || {});
  applyPreferences(settingsData.preferences || {});
  await refreshPushState(settingsData.subscriptionCount || 0);
}

function showLoggedIn(admin) {
  loginCard.style.display = 'none';
  mainArea.style.display = 'flex';
  if (backHomeLink) backHomeLink.style.display = 'none';
  accountPill.textContent = admin?.username
    ? `💗 @${admin.username}（${admin.nickname || '管理員'}）`
    : '💗 管理員已登入';
  loadDashboard().catch((err) => {
    confirmStatus.textContent = `資料載入失敗：${err.message}`;
  });
}

function showLogin(nonAdminUser = null) {
  loginCard.style.display = 'block';
  mainArea.style.display = 'none';
  if (backHomeLink) backHomeLink.style.display = '';
  if (nonAdminUser?.username) {
    loginStatus.textContent = `目前登入的帳號 @${nonAdminUser.username} 尚未取得管理員權限，請由伺服器端手動授權，或切換其他管理員帳號登入。`;
  }
}

async function handleLogin() {
  if (loginBtn.disabled) return;
  loginBtn.disabled = true;
  loginStatus.textContent = '登入中…';
  try {
    const res = await loginAdmin(usernameInput.value.trim(), passwordInput.value);
    passwordInput.value = '';
    loginStatus.textContent = '';
    showLoggedIn(res.admin);
  } catch (err) {
    loginStatus.textContent = err.message || '登入失敗，請確認帳號密碼與管理員權限';
  } finally {
    loginBtn.disabled = false;
  }
}

loginBtn.addEventListener('click', handleLogin);
passwordInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleLogin();
});

logoutBtn.addEventListener('click', async () => {
  await logoutAdmin().catch(() => {});
  showLogin();
});

document.querySelectorAll('[data-quick-note]').forEach((chip) => {
  chip.addEventListener('click', () => {
    noteInput.value = chip.dataset.quickNote;
  });
});

for (const btn of confirmButtons) {
  btn.addEventListener('click', async () => {
    const mealId = btn.dataset.aviaConfirm;
    const label = MEAL_LABELS[mealId] || mealId;
    btn.disabled = true;
    try {
      const res = await apiPost('/api/admin/confirmations', {
        mealId,
        note: noteInput.value.trim(),
      });
      applyConfirmations(res.confirmations || {});
      confirmStatus.textContent = `✅ 已回報${label}！提醒已停止並回饋給所有觀眾與桌寵 💗`;
      noteInput.value = '';
    } catch (err) {
      confirmStatus.textContent = `回報失敗：${err.message}`;
    } finally {
      btn.disabled = false;
    }
  });
}

pushEnableBtn.addEventListener('click', async () => {
  if (!swRegistration) return;
  pushEnableBtn.disabled = true;
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      pushStatusText.textContent = '尚未授權通知權限，請在瀏覽器設定開啟';
      return;
    }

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
    await refreshPushState(res.subscriptionCount || 1);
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
      await refreshPushState(res.subscriptionCount || 0);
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
    pushStatusText.textContent =
      total === 0
        ? `已發送測試通知（已連線桌寵：${desktopNotified} 台；手機推播尚未開啟）`
        : `已發送測試通知（已連線桌寵：${desktopNotified} 台；手機推播成功 ${sent}/${total} 台）`;
  } catch (err) {
    pushStatusText.textContent = `測試通知失敗：${err.message}`;
  } finally {
    pushTestBtn.disabled = false;
  }
});

async function savePreferences() {
  prefStatus.textContent = '儲存中…';
  try {
    const res = await apiPost('/api/admin/reminder-settings', {
      dndEnabled: dndToggle.checked,
      reminderIntervalMs: Number(intervalSelect.value),
    });
    applyPreferences(res.preferences || {});
    prefStatus.textContent = '已儲存設定！';
  } catch (err) {
    prefStatus.textContent = `儲存失敗：${err.message}`;
  }
}

dndToggle.addEventListener('change', savePreferences);
intervalSelect.addEventListener('change', savePreferences);

fetchAdminSession()
  .then((data) => {
    if (data.authenticated) showLoggedIn(data.admin);
    else showLogin(data.user || null);
  })
  .catch(() => showLogin());
