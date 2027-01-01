const serverUrlInput = document.getElementById('serverUrl');
const modeInputs = Array.from(document.querySelectorAll('input[name="mode"]'));
const volumeInput = document.getElementById('volume');
const volumeText = document.getElementById('volumeText');
const autoStartInput = document.getElementById('autoStart');
const desktopNotificationsInput = document.getElementById('desktopNotifications');
const notifyOnFeedInput = document.getElementById('notifyOnFeed');
const saveBtn = document.getElementById('saveBtn');
const reconnectBtn = document.getElementById('reconnectBtn');
const testDesktopNotifBtn = document.getElementById('testDesktopNotifBtn');
const saveStatus = document.getElementById('saveStatus');

const ownerCard = document.getElementById('ownerCard');
const adminLoginArea = document.getElementById('adminLoginArea');
const adminLoggedInArea = document.getElementById('adminLoggedInArea');
const adminUsernameInput = document.getElementById('adminUsername');
const adminPasswordInput = document.getElementById('adminPassword');
const adminLoginBtn = document.getElementById('adminLoginBtn');
const adminLogoutBtn = document.getElementById('adminLogoutBtn');
const adminPill = document.getElementById('adminPill');
const dndToggle = document.getElementById('dndToggle');
const openAviaMobileBtn = document.getElementById('openAviaMobileBtn');
const adminStatus = document.getElementById('adminStatus');

function selectedMode() {
  const checked = modeInputs.find((i) => i.checked);
  return checked ? checked.value : 'viewer';
}

function renderConfig(cfg) {
  serverUrlInput.value = cfg.serverUrl || 'http://localhost:5000';
  modeInputs.forEach((i) => {
    i.checked = i.value === (cfg.mode === 'owner' ? 'owner' : 'viewer');
  });
  const volPct = Math.round((cfg.volume ?? 0.7) * 100);
  volumeInput.value = String(volPct);
  volumeText.textContent = `${volPct}%`;
  autoStartInput.checked = Boolean(cfg.autoStart);
  desktopNotificationsInput.checked = cfg.desktopNotifications !== false;
  notifyOnFeedInput.checked = cfg.notifyOnFeed !== false;
  ownerCard.classList.toggle('hidden', cfg.mode !== 'owner');

  if (cfg.admin) {
    adminLoginArea.classList.add('hidden');
    adminLoggedInArea.classList.remove('hidden');
    adminPill.textContent = cfg.admin.username
      ? `已登入：@${cfg.admin.username}（${cfg.admin.nickname || '管理員'}）`
      : '已登入管理員';
    dndToggle.checked = Boolean(cfg.dndEnabled);
  } else {
    adminLoginArea.classList.remove('hidden');
    adminLoggedInArea.classList.add('hidden');
  }
}

modeInputs.forEach((input) => {
  input.addEventListener('change', async () => {
    const mode = selectedMode();
    ownerCard.classList.toggle('hidden', mode !== 'owner');
    const next = await window.aviaDesktop.saveConfig({ mode });
    renderConfig(next);
    saveStatus.textContent =
      next.mode === 'owner'
        ? '已切換為「Avia 主播端」（將接收餵食與吃飯提醒通知）'
        : '已切換為「觀眾端」';
  });
});

for (const checkbox of [desktopNotificationsInput, notifyOnFeedInput]) {
  checkbox.addEventListener('change', async () => {
    const next = await window.aviaDesktop.saveConfig({
      desktopNotifications: desktopNotificationsInput.checked,
      notifyOnFeed: notifyOnFeedInput.checked,
    });
    renderConfig(next);
    saveStatus.textContent = '已自動儲存通知設定！';
  });
}

volumeInput.addEventListener('input', () => {
  volumeText.textContent = `${volumeInput.value}%`;
});

saveBtn.addEventListener('click', async () => {
  saveBtn.disabled = true;
  saveStatus.textContent = '儲存中…';
  try {
    const next = await window.aviaDesktop.saveConfig({
      serverUrl: serverUrlInput.value.trim(),
      mode: selectedMode(),
      volume: Number(volumeInput.value) / 100,
      autoStart: autoStartInput.checked,
      desktopNotifications: desktopNotificationsInput.checked,
      notifyOnFeed: notifyOnFeedInput.checked,
    });
    renderConfig(next);
    saveStatus.textContent = `已儲存！（連線狀態：${next.sseStatus}）`;
  } catch (err) {
    saveStatus.textContent = `儲存失敗：${err.message}`;
  } finally {
    saveBtn.disabled = false;
  }
});

reconnectBtn.addEventListener('click', async () => {
  await window.aviaDesktop.reconnectSse();
  saveStatus.textContent = '已送出重新連線請求！';
});

testDesktopNotifBtn.addEventListener('click', async () => {
  testDesktopNotifBtn.disabled = true;
  try {
    const res = await window.aviaDesktop.testDesktopNotification();
    saveStatus.textContent = res.supported
      ? '🔔 已發送測試通知與桌寵氣泡！'
      : '⚠️ 此系統不支援原生通知，已顯示桌寵氣泡。';
  } catch (err) {
    saveStatus.textContent = `測試通知失敗：${err.message}`;
  } finally {
    testDesktopNotifBtn.disabled = false;
  }
});

adminLoginBtn.addEventListener('click', async () => {
  adminLoginBtn.disabled = true;
  adminStatus.textContent = '登入中…';
  const res = await window.aviaDesktop.adminLogin(
    adminUsernameInput.value.trim(),
    adminPasswordInput.value
  );
  adminLoginBtn.disabled = false;
  if (res.ok) {
    adminPasswordInput.value = '';
    const next = await window.aviaDesktop.saveConfig({ mode: 'owner' });
    adminStatus.textContent = '✅ 登入成功！已切換為主播端並同步吃飯提醒設定。';
    renderConfig(next);
  } else {
    adminStatus.textContent = res.error || '登入失敗，請確認帳密。';
  }
});

adminLogoutBtn.addEventListener('click', async () => {
  await window.aviaDesktop.adminLogout();
  adminStatus.textContent = '已登出主播帳號。';
  renderConfig(await window.aviaDesktop.getConfig());
});

dndToggle.addEventListener('change', async () => {
  adminStatus.textContent = '更新勿擾設定中…';
  const res = await window.aviaDesktop.setDnd(dndToggle.checked);
  if (res.ok) {
    adminStatus.textContent = dndToggle.checked ? '🌙 已開啟勿擾模式' : '🔔 已恢復提醒通知';
  } else {
    adminStatus.textContent = res.error || '更新失敗';
    dndToggle.checked = !dndToggle.checked;
  }
});

openAviaMobileBtn.addEventListener('click', () => {
  window.aviaDesktop.openExternal('/avia/');
});

window.aviaDesktop.onConfigUpdated(renderConfig);
window.aviaDesktop.onSseStatus(({ status }) => {
  if (!saveStatus.textContent.includes('儲存失敗')) {
    saveStatus.textContent = `連線狀態：${status}`;
  }
});

window.aviaDesktop.getConfig().then(renderConfig);
