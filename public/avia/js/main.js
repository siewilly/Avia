import { apiGet } from '../../js/core/api-client.js';
import { $ } from '../../js/core/dom.js';
import { fetchAdminSession, loginAdmin, logoutAdmin } from '../../js/services/admin-auth.service.js';
import { fetchTodayConfirmations } from '../../js/services/meal-confirmation.service.js';
import { createAdminActions } from './features/actions.js';
import { createAdminAffection } from './features/affection.js';
import { createAdminHistory } from './features/history.js';
import { createAdminModeration } from './features/moderation.js';
import { createAdminPush } from './features/push.js';

const loginCard = $('aviaLoginCard');
const mainArea = $('aviaMainArea');
const backHomeLink = $('aviaBackHomeLink');
const pageRefreshBtn = $('aviaPageRefreshBtn');
const usernameInput = $('aviaUsername');
const passwordInput = $('aviaPassword');
const loginBtn = $('aviaLoginBtn');
const loginStatus = $('aviaLoginStatus');
const logoutBtn = $('aviaLogoutBtn');
const accountPill = $('aviaAccountPill');

const tabButtons = Array.from(document.querySelectorAll('[data-avia-tab]'));
const tabPanes = Array.from(document.querySelectorAll('[data-avia-pane]'));

function switchTab(targetTab) {
  for (const btn of tabButtons) {
    btn.classList.toggle('active', btn.dataset.aviaTab === targetTab);
  }
  for (const pane of tabPanes) {
    pane.classList.toggle('active', pane.dataset.aviaPane === targetTab);
  }
}

for (const btn of tabButtons) {
  btn.addEventListener('click', () => switchTab(btn.dataset.aviaTab));
}

document.querySelectorAll('[data-jump-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    switchTab(btn.dataset.jumpTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
});

const actions = createAdminActions();
const history = createAdminHistory();
const push = createAdminPush();

let moderation = null;
const affection = createAdminAffection({
  onBannedUsers: (list) => moderation?.renderBanList(list),
});
moderation = createAdminModeration({
  onChanged: () => Promise.all([affection.loadOverview(), history.load({ append: false })]),
  onStatus: (text) => actions.setConfirmStatus(text),
});

async function loadDashboard() {
  const [confirmData, settingsData] = await Promise.all([
    fetchTodayConfirmations(),
    apiGet('/api/admin/reminder-settings'),
    affection.loadOverview(),
    history.load({ append: false }),
  ]);
  actions.applyConfirmations(confirmData.confirmations || {});
  actions.applyPreferences(settingsData.preferences || {});
  await push.refreshState(
    settingsData.subscriptionCount || 0,
    settingsData.viewerSubscriptionCount || 0
  );
}

function showLoggedIn(admin) {
  loginCard.style.display = 'none';
  mainArea.style.display = 'flex';
  if (backHomeLink) backHomeLink.style.display = 'none';
  if (pageRefreshBtn) pageRefreshBtn.style.display = 'inline-flex';
  accountPill.textContent = admin?.username
    ? `💗 @${admin.username}（${admin.nickname || '管理員'}）`
    : '💗 管理員已登入';
  loadDashboard().catch((err) => {
    actions.setConfirmStatus(`資料載入失敗：${err.message}`);
  });
}

function showLogin(nonAdminUser = null) {
  loginCard.style.display = 'block';
  mainArea.style.display = 'none';
  if (backHomeLink) backHomeLink.style.display = '';
  if (pageRefreshBtn) pageRefreshBtn.style.display = 'none';
  if (nonAdminUser?.username) {
    loginStatus.textContent = `目前登入的帳號 @${nonAdminUser.username} 尚未取得管理員權限，請由伺服器端手動授權，或切換其他管理員帳號登入。`;
  }
}

if (pageRefreshBtn) {
  pageRefreshBtn.addEventListener('click', () => {
    pageRefreshBtn.disabled = true;
    const prev = pageRefreshBtn.textContent;
    pageRefreshBtn.textContent = '🔄 更新中…';
    loadDashboard().finally(() => {
      pageRefreshBtn.disabled = false;
      pageRefreshBtn.textContent = prev;
    });
  });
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

fetchAdminSession()
  .then((data) => {
    if (data.authenticated) showLoggedIn(data.admin);
    else showLogin(data.user || null);
  })
  .catch(() => showLogin());
