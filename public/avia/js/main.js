import { apiGet, apiPost } from '../../js/core/api-client.js';
import { $, escapeHtml } from '../../js/core/dom.js';
import { formatTaipeiTime } from '../../js/core/time.js';
import { fetchAdminSession, loginAdmin, logoutAdmin } from '../../js/services/admin-auth.service.js';
import { fetchTodayConfirmations } from '../../js/services/meal-confirmation.service.js';

const MEAL_LABELS = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
};

const FOOD_EMOJIS = {
  日常飼料: '🥣',
  胡蘿蔔: '🥕',
  小點心: '🍓',
};

const RANK_MEDALS = {
  1: '🥇',
  2: '🥈',
  3: '🥉',
};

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

const statMealsDone = $('statMealsDone');
const statUsersCount = $('statUsersCount');
const statPushCount = $('statPushCount');

const tabButtons = Array.from(document.querySelectorAll('[data-avia-tab]'));
const tabPanes = Array.from(document.querySelectorAll('[data-avia-pane]'));

const noteInput = $('aviaNoteInput');
const confirmStatus = $('aviaConfirmStatus');
const confirmButtons = Array.from(document.querySelectorAll('[data-avia-confirm]'));
const resetConfirmBtn = $('aviaResetConfirmBtn');

const broadcastInput = $('aviaBroadcastInput');
const broadcastBtn = $('aviaBroadcastBtn');
const broadcastStatus = $('aviaBroadcastStatus');

const leaderboardList = $('aviaLeaderboardList');
const affectionSearch = $('aviaAffectionSearch');
const affectionRefreshBtn = $('aviaAffectionRefreshBtn');
const affectionSummary = $('aviaAffectionSummary');
const affectionList = $('aviaAffectionList');

const feedSearchInput = $('aviaFeedSearch');
const feedOnlyMsgCheck = $('aviaFeedOnlyMsg');
const feedRefreshBtn = $('aviaFeedRefreshBtn');
const feedSummary = $('aviaFeedSummary');
const feedHistoryList = $('aviaFeedHistoryList');
const feedLoadMoreBtn = $('aviaFeedLoadMoreBtn');

const pushStatusText = $('pushStatusText');
const pushEnableBtn = $('pushEnableBtn');
const pushDisableBtn = $('pushDisableBtn');
const pushTestBtn = $('pushTestBtn');

const dndToggle = $('dndToggle');
const dndLabel = $('dndLabel');
const notifyOnFeedToggle = $('notifyOnFeedToggle');
const notifyOnFeedLabel = $('notifyOnFeedLabel');
const intervalSelect = $('intervalSelect');
const prefStatus = $('prefStatus');

let swRegistration = null;
let allUsersAffection = [];
let feedHistoryEntries = [];
let feedHistoryOffset = 0;
let feedHistoryTotal = 0;
let feedSearchTimer = null;
const FEED_HISTORY_PAGE_SIZE = 50;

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

function applyConfirmations(confirmations = {}) {
  let doneCount = 0;
  for (const btn of confirmButtons) {
    const mealId = btn.dataset.aviaConfirm;
    const label = MEAL_LABELS[mealId] || mealId;
    const info = confirmations?.[mealId];
    const done = Boolean(info?.confirmed);
    if (done) doneCount += 1;
    btn.classList.toggle('confirmed', done);
    btn.textContent = done
      ? `✓ ${label}已回報${info.note ? `（${info.note}）` : ''}`
      : `我吃${label}了！`;
  }
  if (statMealsDone) {
    statMealsDone.textContent = `${doneCount} / 3 餐`;
  }
}

function applyPreferences(prefs = {}) {
  const dnd = Boolean(prefs.dndEnabled);
  dndToggle.checked = dnd;
  dndLabel.textContent = dnd ? '已開啟' : '關閉';
  const notifyOnFeed = prefs.notifyOnFeed !== false;
  if (notifyOnFeedToggle) {
    notifyOnFeedToggle.checked = notifyOnFeed;
  }
  if (notifyOnFeedLabel) {
    notifyOnFeedLabel.textContent = notifyOnFeed ? '已開啟' : '關閉';
  }
  if (prefs.reminderIntervalMs) {
    intervalSelect.value = String(prefs.reminderIntervalMs);
  }
}

let lastAdminSubCount = 0;
let lastViewerSubCount = 0;

function updatePushStat(subCount, viewerCount) {
  if (typeof subCount === 'number') lastAdminSubCount = subCount;
  if (typeof viewerCount === 'number') lastViewerSubCount = viewerCount;
  if (statPushCount) {
    statPushCount.textContent = `管理 ${lastAdminSubCount} · 觀眾 ${lastViewerSubCount}`;
  }
}

async function refreshPushState(subscriptionCount = lastAdminSubCount, viewerSubscriptionCount = lastViewerSubCount) {
  updatePushStat(subscriptionCount, viewerSubscriptionCount);
  if (isIosDevice() && !isStandaloneMode()) {
    pushStatusText.textContent = 'iPhone / iPad 請先用 Safari 點「分享 → 加入主畫面」，再從主畫面圖示打開開啟推播';
    pushEnableBtn.disabled = true;
    pushDisableBtn.style.display = 'none';
    return;
  }

  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    pushStatusText.textContent = '此瀏覽器不支援 Web Push（iPhone 請先加入主畫面）';
    pushEnableBtn.disabled = true;
    pushDisableBtn.style.display = 'none';
    return;
  }

  try {
    await navigator.serviceWorker.register('/sw.js');
    swRegistration = await navigator.serviceWorker.ready;
    const sub = await swRegistration.pushManager.getSubscription();
    const viewerNote = `｜觀眾訂閱：${viewerSubscriptionCount} 台`;
    if (sub) {
      pushStatusText.textContent = `✅ 本機已開啟推播（管理員訂閱：${subscriptionCount} 台${viewerNote}）`;
      pushEnableBtn.style.display = 'none';
      pushDisableBtn.style.display = 'inline-block';
    } else {
      pushStatusText.textContent = `目前本機尚未開啟推播（管理員訂閱：${subscriptionCount} 台${viewerNote}）`;
      pushEnableBtn.style.display = 'inline-block';
      pushDisableBtn.style.display = 'none';
    }
  } catch (err) {
    pushStatusText.textContent = `推播初始化失敗：${err.message}`;
  }
}

function renderLeaderboard(entries = []) {
  if (!leaderboardList) return;
  if (!entries.length) {
    leaderboardList.innerHTML = '<div class="tiny">目前還沒有人累積好感度。</div>';
    return;
  }
  leaderboardList.innerHTML = entries
    .map((entry) => {
      const rank = Number(entry.rank);
      const medal = RANK_MEDALS[rank] || rank;
      const rankClass = rank <= 3 ? ` rank-${rank}` : '';
      return `
      <div class="avia-rank-item${rankClass}">
        <div class="row" style="gap:10px;min-width:0">
          <span class="avia-rank-num">${medal}</span>
          <div class="avia-user-main">
            <div class="avia-user-name">${escapeHtml(entry.nickname)}</div>
            <div class="avia-user-meta">${escapeHtml(entry.icon || '🌱')} Lv.${Number(entry.level || 1)} ${escapeHtml(entry.title || '')}</div>
          </div>
        </div>
        <div class="avia-user-score">
          <div class="avia-user-points">${Number(entry.totalPoints || 0)} pt</div>
        </div>
      </div>`;
    })
    .join('');
}

function renderAllUsersAffection() {
  if (!affectionList) return;
  const keyword = String(affectionSearch?.value || '').trim().toLowerCase();
  const filtered = keyword
    ? allUsersAffection.filter(
        (u) =>
          String(u.nickname || '').toLowerCase().includes(keyword) ||
          String(u.username || '').toLowerCase().includes(keyword)
      )
    : allUsersAffection;

  if (affectionSummary) {
    affectionSummary.textContent = `共 ${allUsersAffection.length} 位註冊帳號${keyword ? `（符合條件 ${filtered.length} 位）` : ''}`;
  }

  if (!filtered.length) {
    affectionList.innerHTML = '<div class="tiny">找不到符合條件的帳號。</div>';
    return;
  }

  affectionList.innerHTML = filtered
    .map(
      (u) => `
      <div class="avia-user-row">
        <div class="avia-user-main">
          <div class="avia-user-name">
            ${escapeHtml(u.nickname)}${u.isAdmin ? '<span class="avia-role-tag">管理員</span>' : ''}
          </div>
          <div class="avia-user-meta">@${escapeHtml(u.username)} · ${escapeHtml(u.icon || '🌱')} Lv.${Number(u.level || 1)} ${escapeHtml(u.title || '')}</div>
          <div class="avia-user-meta">今日 +${Number(u.dailyPoints || 0)} pt · 連續 ${Number(u.streakDays || 0)} 天</div>
        </div>
        <div class="avia-user-score">
          <div class="avia-user-points">${Number(u.totalPoints || 0)} pt</div>
          <div class="avia-user-meta">#${Number(u.rank || 0)}</div>
        </div>
      </div>`
    )
    .join('');
}

async function loadAffectionOverview() {
  try {
    const data = await apiGet('/api/admin/affection');
    renderLeaderboard(data.leaderboard || []);
    allUsersAffection = Array.isArray(data.users) ? data.users : [];
    if (statUsersCount) {
      statUsersCount.textContent = `${allUsersAffection.length} 位`;
    }
    renderAllUsersAffection();
  } catch (err) {
    if (leaderboardList) leaderboardList.textContent = `排行榜讀取失敗：${err.message}`;
    if (affectionList) affectionList.textContent = `好感度讀取失敗：${err.message}`;
  }
}

function renderFeedHistory() {
  if (!feedHistoryList) return;
  if (feedSummary) {
    feedSummary.textContent = `共 ${feedHistoryTotal} 筆（顯示 ${feedHistoryEntries.length} 筆）`;
  }
  if (feedLoadMoreBtn) {
    feedLoadMoreBtn.style.display =
      feedHistoryEntries.length < feedHistoryTotal ? 'block' : 'none';
  }
  if (!feedHistoryEntries.length) {
    feedHistoryList.innerHTML = '<div class="tiny">目前沒有符合條件的餵食紀錄。</div>';
    return;
  }

  feedHistoryList.innerHTML = feedHistoryEntries
    .map((item) => {
      const timeText = formatTaipeiTime(item.createdAt);
      const foodEmoji = FOOD_EMOJIS[item.food] || '🥣';
      const msgHtml = item.message
        ? `<div class="avia-feed-msg">💬 「${escapeHtml(item.message)}」</div>`
        : '<div class="avia-feed-empty-msg">（未留言）</div>';
      return `
        <div class="avia-feed-item">
          <div class="avia-feed-header">
            <div class="avia-user-name">${escapeHtml(item.nickname)}<span class="avia-food-tag">${foodEmoji} ${escapeHtml(item.food)}</span></div>
            <span class="tiny">${escapeHtml(item.dayKey || '')} ${escapeHtml(timeText)}</span>
          </div>
          <div class="avia-user-meta">@${escapeHtml(item.username || '')} · ${escapeHtml(item.levelIcon || '🌱')} Lv.${Number(item.level || 1)} ${escapeHtml(item.levelTitle || '')} · ${escapeHtml(item.mealLabel || '')}</div>
          ${msgHtml}
        </div>`;
    })
    .join('');
}

async function loadFeedHistory({ append = false } = {}) {
  if (!feedHistoryList) return;
  const nextOffset = append ? feedHistoryOffset : 0;
  const q = String(feedSearchInput?.value || '').trim();
  const onlyMsg = Boolean(feedOnlyMsgCheck?.checked);
  const params = new URLSearchParams({
    limit: String(FEED_HISTORY_PAGE_SIZE),
    offset: String(nextOffset),
  });
  if (q) params.set('q', q);
  if (onlyMsg) params.set('onlyWithMessage', '1');

  try {
    const data = await apiGet(`/api/admin/feeds?${params.toString()}`);
    const entries = Array.isArray(data.entries) ? data.entries : [];
    feedHistoryTotal = Number(data.total || 0);
    feedHistoryEntries = append ? [...feedHistoryEntries, ...entries] : entries;
    feedHistoryOffset = feedHistoryEntries.length;
    renderFeedHistory();
  } catch (err) {
    feedHistoryList.textContent = `歷史餵食讀取失敗：${err.message}`;
  }
}

async function loadDashboard() {
  const [confirmData, settingsData] = await Promise.all([
    fetchTodayConfirmations(),
    apiGet('/api/admin/reminder-settings'),
    loadAffectionOverview(),
    loadFeedHistory({ append: false }),
  ]);
  applyConfirmations(confirmData.confirmations || {});
  applyPreferences(settingsData.preferences || {});
  await refreshPushState(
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
    confirmStatus.textContent = `資料載入失敗：${err.message}`;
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

async function handleBroadcast() {
  if (!broadcastBtn || broadcastBtn.disabled) return;
  const message = String(broadcastInput?.value || '').trim();
  if (!message) {
    broadcastStatus.textContent = '請先輸入想跟飼養員說的話！';
    return;
  }
  broadcastBtn.disabled = true;
  broadcastStatus.textContent = '發送廣播中…';
  try {
    const res = await apiPost('/api/admin/broadcast', { message });
    broadcastInput.value = '';
    const sent = res.pushResult?.sent ?? 0;
    const total = res.pushResult?.total ?? 0;
    broadcastStatus.textContent =
      total > 0
        ? `✅ 已廣播給所有網頁／OBS／桌寵（觀眾推播成功 ${sent}/${total} 台）`
        : '✅ 已廣播給所有打開網頁、OBS 與桌寵的飼養員！';
  } catch (err) {
    broadcastStatus.textContent = `廣播失敗：${err.message}`;
  } finally {
    broadcastBtn.disabled = false;
  }
}

if (broadcastBtn) {
  broadcastBtn.addEventListener('click', handleBroadcast);
}
if (broadcastInput) {
  broadcastInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleBroadcast();
  });
}
if (affectionSearch) {
  affectionSearch.addEventListener('input', renderAllUsersAffection);
}
if (affectionRefreshBtn) {
  affectionRefreshBtn.addEventListener('click', () => {
    affectionRefreshBtn.disabled = true;
    loadAffectionOverview().finally(() => {
      affectionRefreshBtn.disabled = false;
    });
  });
}
if (feedSearchInput) {
  feedSearchInput.addEventListener('input', () => {
    if (feedSearchTimer) clearTimeout(feedSearchTimer);
    feedSearchTimer = setTimeout(() => {
      loadFeedHistory({ append: false });
    }, 250);
  });
}
if (feedOnlyMsgCheck) {
  feedOnlyMsgCheck.addEventListener('change', () => {
    loadFeedHistory({ append: false });
  });
}
if (feedRefreshBtn) {
  feedRefreshBtn.addEventListener('click', () => {
    feedRefreshBtn.disabled = true;
    loadFeedHistory({ append: false }).finally(() => {
      feedRefreshBtn.disabled = false;
    });
  });
}
if (feedLoadMoreBtn) {
  feedLoadMoreBtn.addEventListener('click', () => {
    feedLoadMoreBtn.disabled = true;
    loadFeedHistory({ append: true }).finally(() => {
      feedLoadMoreBtn.disabled = false;
    });
  });
}

pushEnableBtn.addEventListener('click', async () => {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  pushEnableBtn.disabled = true;
  try {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      pushStatusText.textContent = '尚未授權通知權限，請在瀏覽器設定開啟';
      return;
    }

    await navigator.serviceWorker.register('/sw.js');
    swRegistration = await navigator.serviceWorker.ready;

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

if (resetConfirmBtn) {
  resetConfirmBtn.addEventListener('click', async () => {
    resetConfirmBtn.disabled = true;
    try {
      const res = await apiPost('/api/admin/confirmations/reset', {});
      applyConfirmations(res.confirmations || {});
      confirmStatus.textContent = '🔄 已重設今日用餐確認狀態，提醒與測試可重新開始。';
    } catch (err) {
      confirmStatus.textContent = `重設失敗：${err.message}`;
    } finally {
      resetConfirmBtn.disabled = false;
    }
  });
}

async function savePreferences() {
  prefStatus.textContent = '儲存中…';
  try {
    const res = await apiPost('/api/admin/reminder-settings', {
      dndEnabled: dndToggle.checked,
      notifyOnFeed: notifyOnFeedToggle ? notifyOnFeedToggle.checked : true,
      reminderIntervalMs: Number(intervalSelect.value),
    });
    applyPreferences(res.preferences || {});
    prefStatus.textContent = '已儲存設定！';
  } catch (err) {
    prefStatus.textContent = `儲存失敗：${err.message}`;
  }
}

dndToggle.addEventListener('change', savePreferences);
if (notifyOnFeedToggle) {
  notifyOnFeedToggle.addEventListener('change', savePreferences);
}
intervalSelect.addEventListener('change', savePreferences);

fetchAdminSession()
  .then((data) => {
    if (data.authenticated) showLoggedIn(data.admin);
    else showLogin(data.user || null);
  })
  .catch(() => showLogin());
