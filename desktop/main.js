const path = require('node:path');
const fs = require('node:fs');
const { execFile } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  Notification,
  screen,
  shell,
  Tray,
  nativeImage,
} = require('electron');

// Improve transparent window compositing on Linux X11/Wayland
app.commandLine.appendSwitch('enable-transparent-visuals');

const DEFAULT_CONFIG = {
  serverUrl: 'http://localhost:5000',
  mode: 'viewer', // 'viewer' | 'owner'
  volume: 0.7,
  autoStart: false,
  desktopNotifications: true,
  notifyOnFeed: true,
  windowPos: null,
};

let petWindow = null;
let settingsWindow = null;
let tray = null;
let isQuitting = false;
let clickThroughLocked = false;
let dndEnabled = false;
let adminInfo = null;
let userInfo = null;
let pendingReminderMealId = null;
let lastFeedNotifyAt = 0;
let lastSeenFeedId = null;
let lastSeenConfirmedAt = null;
let lastSeenBroadcastId = null;
let todayConfirmations = {};
let fallbackPollTimer = null;
let fallbackPollInFlight = false;

// Per-origin cookie jar in memory so file:// renderer never drops HttpOnly admin cookies
const cookieJar = new Map();
let sseAbortController = null;
let sseReconnectTimer = null;
let sseRetryDelayMs = 1500;
let sseStatus = 'connecting';

function getConfigPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function normalizeServerUrl(raw) {
  const value = String(raw || '').trim().replace(/\/+$/, '');
  if (!value) return DEFAULT_CONFIG.serverUrl;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return DEFAULT_CONFIG.serverUrl;
    }
    return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
  } catch {
    return DEFAULT_CONFIG.serverUrl;
  }
}

function loadConfig() {
  try {
    const raw = fs.readFileSync(getConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      serverUrl: normalizeServerUrl(parsed.serverUrl),
      mode: parsed.mode === 'owner' ? 'owner' : 'viewer',
      volume:
        typeof parsed.volume === 'number' && Number.isFinite(parsed.volume)
          ? Math.min(1, Math.max(0, parsed.volume))
          : DEFAULT_CONFIG.volume,
      autoStart: Boolean(parsed.autoStart),
      desktopNotifications:
        typeof parsed.desktopNotifications === 'boolean' ? parsed.desktopNotifications : true,
      notifyOnFeed: typeof parsed.notifyOnFeed === 'boolean' ? parsed.notifyOnFeed : true,
      windowPos:
        parsed.windowPos &&
        typeof parsed.windowPos.x === 'number' &&
        typeof parsed.windowPos.y === 'number'
          ? { x: Math.round(parsed.windowPos.x), y: Math.round(parsed.windowPos.y) }
          : null,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

let config = { ...DEFAULT_CONFIG };

function saveConfigToDisk() {
  try {
    fs.mkdirSync(path.dirname(getConfigPath()), { recursive: true });
    fs.writeFileSync(getConfigPath(), JSON.stringify(config, null, 2), 'utf8');
  } catch (err) {
    console.warn('Failed to save desktop config:', err.message);
  }
}

function getAssetsDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'assets');
  }
  const standaloneDir = path.join(__dirname, 'assets');
  if (fs.existsSync(standaloneDir)) {
    return standaloneDir;
  }
  return path.join(__dirname, '..', 'public', 'obs', 'assets');
}

function getAssetBaseUrl() {
  return pathToFileURL(getAssetsDir()).href.replace(/\/+$/, '');
}

function getPublicConfig() {
  return {
    ...config,
    assetBaseUrl: getAssetBaseUrl(),
    platform: process.platform,
    supportsDynamicClickThrough: process.platform === 'win32' || process.platform === 'darwin',
    sseStatus,
    dndEnabled,
    admin: adminInfo,
    user: userInfo,
  };
}

function getOriginCookies(urlStr) {
  const origin = new URL(urlStr).origin;
  let jar = cookieJar.get(origin);
  if (!jar) {
    jar = new Map();
    cookieJar.set(origin, jar);
  }
  return jar;
}

function storeResponseCookies(urlStr, headers) {
  const jar = getOriginCookies(urlStr);
  const setCookies =
    typeof headers.getSetCookie === 'function'
      ? headers.getSetCookie()
      : headers.get('set-cookie')
        ? [headers.get('set-cookie')]
        : [];

  for (const raw of setCookies) {
    const first = String(raw || '').split(';')[0];
    const eq = first.indexOf('=');
    if (eq <= 0) continue;
    const name = first.slice(0, eq).trim();
    const val = first.slice(eq + 1).trim();
    if (!val || /max-age=0/i.test(raw)) {
      jar.delete(name);
    } else {
      jar.set(name, val);
    }
  }
}

function buildCookieHeader(urlStr) {
  const jar = getOriginCookies(urlStr);
  if (!jar.size) return '';
  return Array.from(jar.entries())
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

async function apiRequest(apiPath, { method = 'GET', body } = {}) {
  const url = `${config.serverUrl}${apiPath}`;
  const headers = {};
  const cookieHeader = buildCookieHeader(url);
  if (cookieHeader) headers.Cookie = cookieHeader;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let res;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    return { ok: false, status: 0, error: `無法連線到伺服器：${err.message}` };
  }

  storeResponseCookies(url, res.headers);
  const text = await res.text();
  let data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: data.error || `請求失敗 (${res.status})`,
      code: data.code,
      data,
    };
  }
  return { ok: true, status: res.status, data };
}

function sendToPet(channel, payload) {
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send(channel, payload);
  }
}

function sendToSettings(channel, payload) {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send(channel, payload);
  }
}

function broadcastStatus() {
  const state = getPublicConfig();
  sendToPet('config-updated', state);
  sendToSettings('config-updated', state);
  rebuildTrayMenu();
}

function setSseStatus(nextStatus) {
  sseStatus = nextStatus;
  sendToPet('sse-status', { status: nextStatus });
  sendToSettings('sse-status', { status: nextStatus });
}

function stopSse() {
  if (sseReconnectTimer) {
    clearTimeout(sseReconnectTimer);
    sseReconnectTimer = null;
  }
  if (sseAbortController) {
    sseAbortController.abort();
    sseAbortController = null;
  }
}

function scheduleSseReconnect() {
  if (isQuitting) return;
  if (sseReconnectTimer) clearTimeout(sseReconnectTimer);
  const delay = sseRetryDelayMs;
  sseRetryDelayMs = Math.min(sseRetryDelayMs * 1.6, 15000);
  sseReconnectTimer = setTimeout(() => {
    sseReconnectTimer = null;
    startSse();
  }, delay);
}

function handleFeedEvent(feed) {
  if (!feed) return;
  if (typeof feed.id === 'number') {
    if (lastSeenFeedId !== null && feed.id <= lastSeenFeedId) return;
    lastSeenFeedId = Math.max(lastSeenFeedId || 0, feed.id);
  }
  console.log(`[Avia Pet] feed event: #${feed.id ?? '?'} ${feed.nickname || '飼養員'} -> ${feed.food || '飼料'}`);
  const mealConfirmed = Boolean(feed.meal && todayConfirmations?.[feed.meal]?.confirmed);
  if (config.mode === 'owner' && !dndEnabled && config.notifyOnFeed && !mealConfirmed) {
    if (Date.now() - lastFeedNotifyAt >= 60000) {
      lastFeedNotifyAt = Date.now();
      const who = feed.nickname || '飼養員';
      const food = feed.food || '飼料';
      const body = feed.message ? `「${feed.message}」` : '記得按時吃飯喔 💗';
      showNativeNotification({ title: `🥕 ${who} 投餵了 ${food}`, body });
    }
  }
  sendToPet('sse-event', { event: 'feed', data: feed });
}

function handleMealConfirmedEvent(payload) {
  if (!payload) return;
  if (payload?.confirmations) {
    todayConfirmations = payload.confirmations;
  }
  const confirmedAt = Number(payload?.latestFeedback?.confirmedAt || payload?.confirmedAt || 0);
  if (confirmedAt) {
    if (lastSeenConfirmedAt !== null && confirmedAt <= lastSeenConfirmedAt) return;
    lastSeenConfirmedAt = Math.max(lastSeenConfirmedAt || 0, confirmedAt);
  }
  console.log(`[Avia Pet] meal_confirmed event: ${payload?.latestFeedback?.mealLabel || payload?.mealId || ''}`);
  if (config.mode === 'viewer') {
    const fb = payload?.latestFeedback;
    showNativeNotification({
      title: `💗 Avia 已確認${fb?.mealLabel || '用餐'}`,
      body: fb?.note ? `「${fb.note}」` : '已經去吃飯囉！',
    });
  }
  sendToPet('sse-event', { event: 'meal_confirmed', data: payload });
}

function handleBroadcastEvent(broadcast) {
  if (!broadcast || !broadcast.message) return;
  const id = Number(broadcast.id || 0);
  if (id) {
    if (lastSeenBroadcastId !== null && id <= lastSeenBroadcastId) return;
    lastSeenBroadcastId = Math.max(lastSeenBroadcastId || 0, id);
  }
  console.log(`[Avia Pet] admin_broadcast event: #${id || '?'} ${broadcast.adminNickname || 'Avia'} -> ${broadcast.message}`);
  if (config.mode === 'viewer') {
    showNativeNotification({
      title: `📣 ${broadcast.adminNickname || 'Avia'} 廣播！`,
      body: broadcast.message,
    });
  }
  sendToPet('sse-event', { event: 'admin_broadcast', data: broadcast });
}

function stopFallbackPoller() {
  if (fallbackPollTimer) {
    clearInterval(fallbackPollTimer);
    fallbackPollTimer = null;
  }
}

async function runFallbackPoll() {
  if (isQuitting || fallbackPollInFlight) return;
  fallbackPollInFlight = true;
  try {
    const [feedsRes, confirmRes] = await Promise.all([
      apiRequest('/api/feeds?limit=5'),
      apiRequest('/api/confirmations/today'),
    ]);

    const entries = feedsRes.ok && Array.isArray(feedsRes.data?.entries) ? feedsRes.data.entries : [];
    if (confirmRes.ok && confirmRes.data?.confirmations) {
      todayConfirmations = confirmRes.data.confirmations;
    }
    const latestFeedback = confirmRes.ok ? confirmRes.data?.latestFeedback || null : null;
    const latestBroadcast = confirmRes.ok ? confirmRes.data?.latestBroadcast || null : null;

    if (lastSeenFeedId === null) {
      lastSeenFeedId = entries.reduce((max, item) => Math.max(max, Number(item?.id) || 0), 0);
      lastSeenConfirmedAt = Number(latestFeedback?.confirmedAt || 0);
      lastSeenBroadcastId = Number(latestBroadcast?.id || 0);
      return;
    }

    const newFeeds = entries
      .filter((item) => typeof item?.id === 'number' && item.id > lastSeenFeedId)
      .sort((a, b) => a.id - b.id);
    for (const feed of newFeeds) {
      handleFeedEvent(feed);
    }

    const confirmedAt = Number(latestFeedback?.confirmedAt || 0);
    if (confirmedAt > (lastSeenConfirmedAt || 0)) {
      handleMealConfirmedEvent({
        dayKey: confirmRes.data?.dayKey,
        confirmations: confirmRes.data?.confirmations,
        latestFeedback,
      });
    }

    const broadcastId = Number(latestBroadcast?.id || 0);
    if (broadcastId > (lastSeenBroadcastId || 0)) {
      handleBroadcastEvent(latestBroadcast);
    }
  } catch (err) {
    console.warn('[Avia Pet] fallback poll error:', err.message);
  } finally {
    fallbackPollInFlight = false;
  }
}

function startFallbackPoller({ resetBaseline = false } = {}) {
  stopFallbackPoller();
  if (resetBaseline) {
    lastSeenFeedId = null;
    lastSeenConfirmedAt = null;
    lastSeenBroadcastId = null;
    todayConfirmations = {};
  }
  runFallbackPoll();
  fallbackPollTimer = setInterval(runFallbackPoll, 5000);
}

async function startSse() {
  stopSse();
  if (isQuitting) return;

  const controller = new AbortController();
  sseAbortController = controller;
  const streamUrl = `${config.serverUrl}/api/events/stream?channel=desktop`;
  setSseStatus('connecting');

  try {
    const res = await fetch(streamUrl, {
      headers: { Accept: 'text/event-stream' },
      signal: controller.signal,
    });
    if (!res.ok || !res.body) {
      throw new Error(`HTTP ${res.status}`);
    }

    sseRetryDelayMs = 1500;
    setSseStatus('connected');
    console.log(`[Avia Pet] SSE connected: ${streamUrl}`);

    const reader = res.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      while (buffer.includes('\n\n')) {
        const boundary = buffer.indexOf('\n\n');
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);

        let eventName = 'message';
        const dataLines = [];
        for (const rawLine of block.split('\n')) {
          const line = rawLine.trimEnd();
          if (!line || line.startsWith(':')) continue;
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        }
        if (!dataLines.length) continue;

        let parsed = null;
        try {
          parsed = JSON.parse(dataLines.join('\n'));
        } catch {
          continue;
        }

        if (eventName === 'owner_preferences' && typeof parsed?.dndEnabled === 'boolean') {
          dndEnabled = parsed.dndEnabled;
          broadcastStatus();
        }
        if (eventName === 'meal_reminder') {
          console.log(`[Avia Pet] meal_reminder event: ${parsed?.title || ''}`);
          if (config.mode === 'owner' && (parsed?.isTest || !dndEnabled)) {
            showNativeNotification({
              title: parsed?.title || '🍚 Avia，該吃飯囉！',
              body: parsed?.body || '記得照顧自己喔 💗',
              mealId: parsed?.mealId,
            });
            if (petWindow && !petWindow.isDestroyed() && !petWindow.isVisible()) {
              if (typeof petWindow.showInactive === 'function') petWindow.showInactive();
              else petWindow.show();
              rebuildTrayMenu();
            }
          }
          sendToPet('sse-event', { event: eventName, data: parsed });
        } else if (eventName === 'feed') {
          handleFeedEvent(parsed);
        } else if (eventName === 'meal_confirmed') {
          handleMealConfirmedEvent(parsed);
        } else if (eventName === 'admin_broadcast') {
          handleBroadcastEvent(parsed);
        } else {
          sendToPet('sse-event', { event: eventName, data: parsed });
        }
      }
    }

    if (!controller.signal.aborted) {
      console.log('[Avia Pet] SSE stream closed, reconnecting...');
      setSseStatus('disconnected');
      scheduleSseReconnect();
    }
  } catch (err) {
    if (!controller.signal.aborted) {
      console.warn('[Avia Pet] SSE stream disconnected:', err.message);
      setSseStatus('disconnected');
      scheduleSseReconnect();
    }
  }
}

async function refreshAdminState() {
  const meRes = await apiRequest('/api/auth/me');
  if (meRes.ok && meRes.data?.authenticated && meRes.data?.user) {
    userInfo = meRes.data.user;
    if (userInfo.isAdmin) {
      adminInfo = {
        id: userInfo.id,
        username: userInfo.username,
        nickname: userInfo.nickname,
      };
      const settingsRes = await apiRequest('/api/admin/reminder-settings');
      if (settingsRes.ok && settingsRes.data?.preferences) {
        dndEnabled = Boolean(settingsRes.data.preferences.dndEnabled);
      }
    } else {
      adminInfo = null;
    }
  } else {
    userInfo = null;
    adminInfo = null;
  }
  broadcastStatus();
  return { authenticated: Boolean(adminInfo), admin: adminInfo, user: userInfo, dndEnabled };
}

function getDefaultWindowPos(width, height) {
  const area = screen.getPrimaryDisplay().workArea;
  return {
    x: area.x + area.width - width - 20,
    y: area.y + area.height - height - 20,
  };
}

function clampWindowPos(pos, width, height) {
  const displays = screen.getAllDisplays();
  const visible = displays.some(({ workArea }) => {
    return (
      pos.x + width > workArea.x + 40 &&
      pos.x < workArea.x + workArea.width - 40 &&
      pos.y + height > workArea.y + 40 &&
      pos.y < workArea.y + workArea.height - 40
    );
  });
  return visible ? pos : getDefaultWindowPos(width, height);
}

function createPetWindow() {
  const width = 360;
  const height = 450;
  const pos = config.windowPos
    ? clampWindowPos(config.windowPos, width, height)
    : getDefaultWindowPos(width, height);

  petWindow = new BrowserWindow({
    width,
    height,
    x: pos.x,
    y: pos.y,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  petWindow.setAlwaysOnTop(true, 'floating');
  petWindow.loadFile(path.join(__dirname, 'renderer', 'pet.html'));

  petWindow.on('moved', () => {
    if (!petWindow || petWindow.isDestroyed()) return;
    const [x, y] = petWindow.getPosition();
    config.windowPos = { x, y };
    saveConfigToDisk();
  });

  petWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      petWindow.hide();
      rebuildTrayMenu();
    }
  });
}

function openSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
    settingsWindow.focus();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 440,
    height: 680,
    title: 'Avia 桌寵設定',
    resizable: false,
    autoHideMenuBar: true,
    backgroundColor: '#fff5fa',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  settingsWindow.loadFile(path.join(__dirname, 'renderer', 'settings.html'));
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });
}

function togglePetVisibility() {
  if (!petWindow || petWindow.isDestroyed()) {
    createPetWindow();
    return;
  }
  if (petWindow.isVisible()) petWindow.hide();
  else {
    petWindow.show();
    petWindow.focus();
  }
  rebuildTrayMenu();
}

function openPetActionPanel() {
  if (!petWindow || petWindow.isDestroyed()) {
    createPetWindow();
  }
  petWindow.show();
  petWindow.focus();
  sendToPet('open-action-panel', {});
  rebuildTrayMenu();
}

function rebuildTrayMenu() {
  if (!tray) return;
  const visible = Boolean(petWindow && !petWindow.isDestroyed() && petWindow.isVisible());
  const template = [
    {
      label: visible ? '🙈 隱藏桌寵' : '👀 顯示桌寵',
      click: togglePetVisibility,
    },
    {
      label: `模式：${config.mode === 'owner' ? 'Avia 主播端' : '觀眾端'}`,
      enabled: false,
    },
    {
      label: clickThroughLocked ? '🖱️ 解除點擊穿透' : '🖱️ 鎖定點擊穿透',
      type: 'checkbox',
      checked: clickThroughLocked,
      click: (item) => {
        clickThroughLocked = item.checked;
        if (petWindow && !petWindow.isDestroyed()) {
          petWindow.setIgnoreMouseEvents(clickThroughLocked, { forward: true });
        }
        rebuildTrayMenu();
      },
    },
    { type: 'separator' },
  ];

  if (config.mode === 'owner') {
    template.push({
      label: '🌙 勿擾模式（暫停提醒）',
      type: 'checkbox',
      checked: dndEnabled,
      enabled: Boolean(adminInfo),
      click: async (item) => {
        const res = await apiRequest('/api/admin/reminder-settings', {
          method: 'POST',
          body: { dndEnabled: item.checked },
        });
        if (res.ok) {
          dndEnabled = Boolean(res.data?.preferences?.dndEnabled);
          broadcastStatus();
        } else {
          rebuildTrayMenu();
          openSettingsWindow();
        }
      },
    });
    template.push({
      label: '🍚 開啟吃飯回覆欄位',
      click: () => openPetActionPanel(),
    });
    template.push({
      label: '📱 開啟手機回報頁',
      click: () => shell.openExternal(`${config.serverUrl}/avia/`),
    });
  } else {
    template.push({
      label: '🥣 開啟餵食欄位',
      click: () => openPetActionPanel(),
    });
    template.push({
      label: '🥕 開啟餵食網站',
      click: () => shell.openExternal(`${config.serverUrl}/`),
    });
  }

  template.push(
    { type: 'separator' },
    {
      label: '🔔 測試桌面通知',
      click: () => triggerTestDesktopNotification(),
    },
    {
      label: '⚙ 設定…',
      click: openSettingsWindow,
    },
    {
      label: '🔄 重新連線',
      click: () => startSse(),
    },
    {
      label: '❌ 退出 Avia 桌寵',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    }
  );

  tray.setContextMenu(Menu.buildFromTemplate(template));
}

function createTray() {
  const iconPath = path.join(getAssetsDir(), 'happy_01.png');
  let icon = nativeImage.createFromPath(iconPath);
  if (!icon.isEmpty()) {
    icon = icon.resize({ width: 24, height: 24 });
  }
  tray = new Tray(icon);
  tray.setToolTip('Avia Desktop Pet');
  tray.on('click', () => {
    togglePetVisibility();
  });
  rebuildTrayMenu();
}

function applyAutoStart(enabled) {
  try {
    app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
  } catch (err) {
    console.warn('setLoginItemSettings not supported on this platform:', err.message);
  }
}

function sendNotifySendFallback(title, body, iconPath) {
  if (process.platform !== 'linux') return;
  const args = ['-a', 'Avia Desktop Pet'];
  if (iconPath && fs.existsSync(iconPath)) {
    args.push('-i', iconPath);
  }
  args.push(String(title || 'Avia 吃飯提醒'), String(body || ''));
  execFile('notify-send', args, () => {});
}

function showNativeNotification({ title, body, mealId = null, force = false } = {}) {
  if (!force && !config.desktopNotifications) return false;
  const safeTitle = String(title || 'Avia 吃飯提醒');
  const safeBody = String(body || '');
  const iconPath = path.join(getAssetsDir(), 'happy_01.png');
  console.log(`[Avia Pet] notify: ${safeTitle} - ${safeBody}`);
  pendingReminderMealId = mealId || null;

  if (!Notification.isSupported()) {
    sendNotifySendFallback(safeTitle, safeBody, iconPath);
    return process.platform === 'linux';
  }

  const options = {
    title: safeTitle,
    body: safeBody,
  };
  if (fs.existsSync(iconPath)) {
    options.icon = iconPath;
  }
  const n = new Notification(options);
  n.on('failed', (_event, err) => {
    console.warn('[Avia Pet] Notification failed, falling back to notify-send:', err);
    sendNotifySendFallback(safeTitle, safeBody, iconPath);
  });
  n.on('click', () => {
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.show();
      petWindow.focus();
      if (pendingReminderMealId) {
        sendToPet('open-reminder-action', { mealId: pendingReminderMealId });
      }
    }
  });
  n.show();
  return true;
}

function triggerTestDesktopNotification() {
  const shown = showNativeNotification({
    title: '🔔 Avia 桌寵通知測試',
    body: '電腦桌面通知與桌寵氣泡皆正常運作！',
    force: true,
  });
  if (petWindow && !petWindow.isDestroyed() && !petWindow.isVisible()) {
    if (typeof petWindow.showInactive === 'function') petWindow.showInactive();
    else petWindow.show();
    rebuildTrayMenu();
  }
  sendToPet('sse-event', {
    event: 'meal_reminder',
    data: {
      title: '🔔 桌寵通知測試成功！',
      body: '之後用餐提醒與觀眾餵食都會像這樣通知你 💗',
      mealId: null,
      isTest: true,
      forceBubble: true,
    },
  });
  return { ok: true, supported: Notification.isSupported(), shown };
}

function registerIpc() {
  ipcMain.handle('get-config', () => getPublicConfig());

  ipcMain.handle('save-config', async (_event, partial = {}) => {
    const prevServerUrl = config.serverUrl;
    if (partial.serverUrl !== undefined) {
      config.serverUrl = normalizeServerUrl(partial.serverUrl);
    }
    if (partial.mode === 'owner' || partial.mode === 'viewer') {
      config.mode = partial.mode;
    }
    if (typeof partial.volume === 'number' && Number.isFinite(partial.volume)) {
      config.volume = Math.min(1, Math.max(0, partial.volume));
    }
    if (typeof partial.autoStart === 'boolean') {
      config.autoStart = partial.autoStart;
      applyAutoStart(config.autoStart);
    }
    if (typeof partial.desktopNotifications === 'boolean') {
      config.desktopNotifications = partial.desktopNotifications;
    }
    if (typeof partial.notifyOnFeed === 'boolean') {
      config.notifyOnFeed = partial.notifyOnFeed;
    }
    saveConfigToDisk();
    broadcastStatus();

    if (config.serverUrl !== prevServerUrl) {
      await refreshAdminState();
      startSse();
      startFallbackPoller({ resetBaseline: true });
    }
    return getPublicConfig();
  });

  ipcMain.handle('admin-status', () => refreshAdminState());

  ipcMain.handle('admin-login', async (_event, { username, password } = {}) => {
    const res = await apiRequest('/api/admin/login', {
      method: 'POST',
      body: { username, password },
    });
    if (res.ok && res.data?.authenticated) {
      await refreshAdminState();
    }
    return res;
  });

  ipcMain.handle('admin-logout', async () => {
    const res = await apiRequest('/api/admin/logout', { method: 'POST' });
    adminInfo = null;
    userInfo = null;
    broadcastStatus();
    return res;
  });

  ipcMain.handle('user-login', async (_event, { username, password } = {}) => {
    const res = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { username, password },
    });
    if (res.ok && res.data?.authenticated) {
      await refreshAdminState();
    }
    return res;
  });

  ipcMain.handle('user-logout', async () => {
    const res = await apiRequest('/api/auth/logout', { method: 'POST' });
    userInfo = null;
    adminInfo = null;
    broadcastStatus();
    return res;
  });

  ipcMain.handle('get-quota', () => apiRequest('/api/quota'));

  ipcMain.handle('submit-feed', (_event, { food, message } = {}) => {
    return apiRequest('/api/feeds', {
      method: 'POST',
      body: { food, message: message || '' },
    });
  });

  ipcMain.handle('submit-pet', () => apiRequest('/api/pets', { method: 'POST' }));

  ipcMain.handle('get-confirmations', () => apiRequest('/api/confirmations/today'));

  ipcMain.handle('confirm-meal', async (_event, { mealId, note } = {}) => {
    return apiRequest('/api/admin/confirmations', {
      method: 'POST',
      body: { mealId, note: note || '' },
    });
  });

  ipcMain.handle('send-broadcast', async (_event, { message } = {}) => {
    return apiRequest('/api/admin/broadcast', {
      method: 'POST',
      body: { message: message || '' },
    });
  });

  ipcMain.handle('get-reminder-settings', () => apiRequest('/api/admin/reminder-settings'));

  ipcMain.handle('set-dnd', async (_event, enabled) => {
    const res = await apiRequest('/api/admin/reminder-settings', {
      method: 'POST',
      body: { dndEnabled: Boolean(enabled) },
    });
    if (res.ok && res.data?.preferences) {
      dndEnabled = Boolean(res.data.preferences.dndEnabled);
      broadcastStatus();
    }
    return res;
  });

  ipcMain.handle('open-settings', () => {
    openSettingsWindow();
    return { ok: true };
  });

  ipcMain.handle('open-external', (_event, targetPath) => {
    const safeUrl = targetPath ? `${config.serverUrl}${targetPath}` : `${config.serverUrl}/`;
    if (safeUrl.startsWith('http://') || safeUrl.startsWith('https://')) {
      shell.openExternal(safeUrl);
    }
    return { ok: true };
  });

  ipcMain.handle('reconnect-sse', () => {
    startSse();
    return { ok: true };
  });

  ipcMain.handle('test-desktop-notification', () => triggerTestDesktopNotification());

  ipcMain.on('move-window-by', (_event, { dx, dy } = {}) => {
    if (!petWindow || petWindow.isDestroyed()) return;
    const [x, y] = petWindow.getPosition();
    petWindow.setPosition(Math.round(x + (Number(dx) || 0)), Math.round(y + (Number(dy) || 0)));
  });

  ipcMain.on('set-ignore-mouse', (_event, ignore) => {
    if (clickThroughLocked) return;
    if (process.platform !== 'win32' && process.platform !== 'darwin') return;
    if (!petWindow || petWindow.isDestroyed()) return;
    petWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  });

  ipcMain.on('show-notification', (_event, payload = {}) => {
    showNativeNotification(payload);
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.show();
      petWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    config = loadConfig();
    registerIpc();
    createPetWindow();
    createTray();
    await refreshAdminState();
    startSse();
    startFallbackPoller({ resetBaseline: true });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    stopSse();
    stopFallbackPoller();
  });

  app.on('window-all-closed', () => {
    if (isQuitting) app.quit();
  });
}
