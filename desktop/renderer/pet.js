const FRAME_COUNTS = {
  walk: 6,
  idle: 6,
  sleep: 6,
  eat: 8,
  happy: 9,
};

const FRAME_INTERVAL_MS = {
  walk: 130,
  idle: 260,
  sleep: 520,
  eat: 340,
  happy: 160,
};

const STATE_DURATION_MS = {
  walk: [4000, 7500],
  idle: [2600, 5200],
  sleep: [14000, 20000],
  eat: 2880,
  happy: 1600,
};

const MEAL_LABELS = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
};

const FOOD_ICONS = {
  日常飼料: '🥣',
  胡蘿蔔: '🥕',
  小點心: '🍓',
};

const petImg = document.getElementById('petImg');
const petStage = document.getElementById('petStage');
const heartsLayer = document.getElementById('heartsLayer');
const statusDot = document.getElementById('statusDot');
const modeBadge = document.getElementById('modeBadge');
const actionToggleBtn = document.getElementById('actionToggleBtn');
const settingsBtn = document.getElementById('settingsBtn');

const actionPanel = document.getElementById('actionPanel');
const actionPanelTitle = document.getElementById('actionPanelTitle');
const actionPanelClose = document.getElementById('actionPanelClose');

const viewerFeedSection = document.getElementById('viewerFeedSection');
const viewerLoginBox = document.getElementById('viewerLoginBox');
const viewerUsername = document.getElementById('viewerUsername');
const viewerPassword = document.getElementById('viewerPassword');
const viewerLoginBtn = document.getElementById('viewerLoginBtn');
const viewerRegisterLink = document.getElementById('viewerRegisterLink');
const viewerLoginStatus = document.getElementById('viewerLoginStatus');

const viewerFeedBox = document.getElementById('viewerFeedBox');
const viewerUserSummary = document.getElementById('viewerUserSummary');
const viewerLogoutBtn = document.getElementById('viewerLogoutBtn');
const viewerFoodChips = Array.from(document.querySelectorAll('.food-chip[data-food]'));
const viewerFeedMsg = document.getElementById('viewerFeedMsg');
const viewerFeedSubmitBtn = document.getElementById('viewerFeedSubmitBtn');
const viewerPetBtn = document.getElementById('viewerPetBtn');
const viewerFeedStatus = document.getElementById('viewerFeedStatus');

const ownerReplySection = document.getElementById('ownerReplySection');
const ownerNeedLoginBox = document.getElementById('ownerNeedLoginBox');
const ownerUsername = document.getElementById('ownerUsername');
const ownerPassword = document.getElementById('ownerPassword');
const ownerLoginBtn = document.getElementById('ownerLoginBtn');
const ownerLoginStatus = document.getElementById('ownerLoginStatus');

const ownerReplyBox = document.getElementById('ownerReplyBox');
const ownerAdminSummary = document.getElementById('ownerAdminSummary');
const ownerOpenMobileBtn = document.getElementById('ownerOpenMobileBtn');
const ownerChips = Array.from(document.querySelectorAll('.owner-chip[data-reply-note]'));
const ownerReplyNote = document.getElementById('ownerReplyNote');
const ownerBroadcastBtn = document.getElementById('ownerBroadcastBtn');
const ownerMealBtns = Array.from(document.querySelectorAll('[data-owner-meal]'));
const ownerReplyStatus = document.getElementById('ownerReplyStatus');

const bubble = document.getElementById('bubble');
const bubbleTitle = document.getElementById('bubbleTitle');
const bubbleBody = document.getElementById('bubbleBody');
const bubbleClose = document.getElementById('bubbleClose');
const bubbleActions = document.getElementById('bubbleActions');
const confirmMealBtn = document.getElementById('confirmMealBtn');
const noteChips = Array.from(document.querySelectorAll('.chip[data-note]'));

let config = null;
let frameSets = {};
let audio = null;

let mode = 'idle';
let frame = 0;
let modeUntil = 0;
let lastFrameAt = 0;
let pendingFeeds = 0;
let pendingCelebrations = 0;

let bubbleTimer = null;
let activeReminderMealId = null;
let selectedNote = '我去吃飯囉！';
let selectedFood = '日常飼料';
let favoriteFoodId = null;

function randomRange([min, max]) {
  return min + Math.random() * (max - min);
}

function buildFrameSets(assetBaseUrl) {
  const sets = {};
  for (const [state, count] of Object.entries(FRAME_COUNTS)) {
    sets[state] = Array.from({ length: count }, (_, idx) => {
      const src = `${assetBaseUrl}/${state}_${String(idx + 1).padStart(2, '0')}.png`;
      const img = new Image();
      img.src = src;
      return src;
    });
  }
  return sets;
}

function playSound() {
  if (!audio || !config || config.volume <= 0) return;
  try {
    audio.volume = config.volume;
    audio.pause();
    audio.currentTime = 0;
    audio.play().catch(() => {});
  } catch {
    // Ignore playback errors
  }
}

function setMode(nextMode, now = performance.now()) {
  mode = nextMode;
  frame = 0;
  lastFrameAt = now;

  petImg.classList.toggle('happy', mode === 'happy');
  const frames = frameSets[mode] || frameSets.idle;
  if (frames && frames.length) {
    petImg.src = frames[0];
  }

  const dur = STATE_DURATION_MS[mode] ?? STATE_DURATION_MS.idle;
  modeUntil = now + (Array.isArray(dur) ? randomRange(dur) : dur);
}

function tick(now) {
  const frames = frameSets[mode] || frameSets.idle;
  if (frames && frames.length) {
    if (!modeUntil) setMode('idle', now);
    const frameMs = FRAME_INTERVAL_MS[mode] || FRAME_INTERVAL_MS.idle;
    if (now - lastFrameAt >= frameMs) {
      if (mode === 'sleep') {
        frame = frame < 2 ? frame + 1 : 3 + ((frame - 2) % 3);
      } else if (mode === 'eat' || mode === 'happy') {
        frame = Math.min(frame + 1, frames.length - 1);
      } else {
        frame = (frame + 1) % frames.length;
      }
      petImg.src = frames[frame];
      lastFrameAt = now;
    }

    if (now >= modeUntil) {
      if (mode === 'eat') {
        if (pendingFeeds > 0) {
          pendingFeeds -= 1;
          setMode('eat', now);
          playSound();
        } else {
          setMode('happy', now);
        }
      } else if (mode === 'happy' && pendingFeeds > 0) {
        pendingFeeds -= 1;
        setMode('eat', now);
        playSound();
      } else if (mode === 'happy' && pendingCelebrations > 0) {
        pendingCelebrations -= 1;
        setMode('happy', now);
      } else if (mode === 'walk') {
        setMode(Math.random() < 0.28 ? 'sleep' : 'idle', now);
      } else if (mode === 'sleep' || mode === 'happy') {
        setMode('idle', now);
      } else {
        setMode('walk', now);
      }
    }
  }
  requestAnimationFrame(tick);
}

function triggerFeed() {
  if (mode === 'eat') {
    pendingFeeds = Math.min(pendingFeeds + 1, 5);
    return;
  }
  setMode('eat');
  playSound();
}

function triggerHappy() {
  if (mode === 'eat') return;
  setMode('happy');
}

function triggerCelebration() {
  if (mode === 'eat' || mode === 'happy') {
    pendingCelebrations = Math.min(pendingCelebrations + 1, 3);
    return;
  }
  setMode('happy');
}

function spawnHeart(clientX, clientY) {
  const heart = document.createElement('span');
  heart.className = 'heart';
  heart.textContent = Math.random() < 0.3 ? '✨' : '💗';
  heart.style.left = `${clientX + (Math.random() * 24 - 12)}px`;
  heart.style.top = `${clientY - 6}px`;
  heartsLayer.appendChild(heart);
  setTimeout(() => heart.remove(), 950);
}

function hideBubble() {
  bubble.classList.add('hidden');
  bubbleActions.classList.add('hidden');
  activeReminderMealId = null;
  if (bubbleTimer) {
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
  }
}

function showBubble({ title, body, durationMs = 7000, reminderMealId = null }) {
  if (!actionPanel.classList.contains('hidden')) return;
  if (bubbleTimer) {
    clearTimeout(bubbleTimer);
    bubbleTimer = null;
  }
  bubbleTitle.textContent = title || '';
  bubbleBody.textContent = body || '';
  activeReminderMealId = reminderMealId;
  bubbleActions.classList.toggle('hidden', !reminderMealId);
  bubble.classList.remove('hidden');

  if (durationMs > 0) {
    bubbleTimer = setTimeout(() => {
      hideBubble();
    }, durationMs);
  }
}

function updateModeBadge(currentMode) {
  const isOwner = currentMode === 'owner';
  if (modeBadge) modeBadge.textContent = isOwner ? '主播' : '觀眾';
  if (actionToggleBtn) actionToggleBtn.textContent = isOwner ? '🍚 回覆' : '🥣 餵食';
  if (actionPanelTitle) actionPanelTitle.textContent = isOwner ? '🍚 Avia 吃飯回覆' : '🥣 餵食 Avia';
}

function renderFoodChips() {
  for (const chip of viewerFoodChips) {
    const food = chip.dataset.food;
    const isFav = food === favoriteFoodId;
    chip.textContent = `${FOOD_ICONS[food] || '🥣'} ${food}${isFav ? ' ⭐' : ''}`;
    chip.classList.toggle('selected', food === selectedFood);
  }
}

function renderActionPanelState() {
  if (!config) return;
  const isOwner = config.mode === 'owner';
  updateModeBadge(config.mode);

  viewerFeedSection.classList.toggle('hidden', isOwner);
  ownerReplySection.classList.toggle('hidden', !isOwner);

  if (isOwner) {
    const loggedInAdmin = Boolean(config.admin);
    ownerNeedLoginBox.classList.toggle('hidden', loggedInAdmin);
    ownerReplyBox.classList.toggle('hidden', !loggedInAdmin);
    if (loggedInAdmin) {
      ownerAdminSummary.textContent = `💗 @${config.admin.username}（${config.admin.nickname || '管理員'}）`;
    }
  } else {
    const loggedInUser = Boolean(config.user);
    viewerLoginBox.classList.toggle('hidden', loggedInUser);
    viewerFeedBox.classList.toggle('hidden', !loggedInUser);
    if (loggedInUser) {
      viewerUserSummary.textContent = `👤 ${config.user.nickname}（@${config.user.username}）`;
    }
  }
  renderFoodChips();
}

function applyConfirmationsToOwnerPanel(confirmations = {}) {
  for (const btn of ownerMealBtns) {
    const mealId = btn.dataset.ownerMeal;
    const label = MEAL_LABELS[mealId] || mealId;
    const done = Boolean(confirmations?.[mealId]?.confirmed);
    btn.classList.toggle('confirmed', done);
    btn.textContent = done ? `✓ ${label}` : label;
  }
}

function formatQuotaHint(quotaData) {
  if (!quotaData) return '';
  if (!quotaData.authenticated) return '';
  const feed = quotaData.feed;
  const pet = quotaData.pet;
  const parts = [];
  if (feed?.unlimited) {
    parts.push('預覽無限餵食');
  } else if (feed?.meal) {
    parts.push(`${feed.meal.label} ${feed.remaining}/${feed.maxPerMeal}`);
  } else {
    parts.push('目前非餵食時段');
  }
  if (pet) {
    parts.push(`摸摸 ${pet.remaining}/${pet.maxPerDay}`);
  }
  return parts.join(' · ');
}

async function refreshPanelData() {
  if (!config) return;
  if (config.mode === 'owner') {
    const res = await window.aviaDesktop.getConfirmations();
    if (res.ok && res.data?.confirmations) {
      applyConfirmationsToOwnerPanel(res.data.confirmations);
    }
  } else {
    const res = await window.aviaDesktop.getQuota();
    if (res.ok && res.data) {
      favoriteFoodId = res.data.favoriteFoodId || null;
      renderFoodChips();
      const hint = formatQuotaHint(res.data);
      if (hint && !viewerFeedStatus.dataset.sticky) {
        viewerFeedStatus.textContent = hint;
      }
    }
  }
}

function openActionPanel() {
  hideBubble();
  renderActionPanelState();
  actionPanel.classList.remove('hidden');
  refreshPanelData();
}

function closeActionPanel() {
  actionPanel.classList.add('hidden');
}

function updateSseDot(status) {
  statusDot.className = `status-dot ${status}`;
  const labels = {
    connected: '已連線至伺服器',
    connecting: '連線中…',
    disconnected: '連線中斷，自動重連中',
  };
  statusDot.title = labels[status] || status;
}

// Dynamic hover click-through (enabled on Windows/macOS via main.js guard)
function setupClickThrough() {
  let lastIgnore = null;
  const setIgnore = (ignore) => {
    if (!config?.supportsDynamicClickThrough) return;
    if (ignore === lastIgnore) return;
    lastIgnore = ignore;
    window.aviaDesktop.setIgnoreMouse(ignore);
  };

  document.addEventListener('mousemove', (e) => {
    const target = document.elementFromPoint(e.clientX, e.clientY);
    const hitInteractive = Boolean(target && target.closest('.interactive'));
    setIgnore(!hitInteractive);
  });
  document.addEventListener('mouseleave', () => setIgnore(true));
}

// Drag window with left button; rub back-and-forth on hover to pet Avia
let isDragging = false;
let dragMoved = false;
let lastScreenX = 0;
let lastScreenY = 0;
let lastRubX = null;
let rubDistance = 0;
let rubResetTimer = null;
let lastPetAt = 0;

petStage.addEventListener('mousedown', (e) => {
  if (e.button === 2) {
    window.aviaDesktop.openSettings();
    return;
  }
  if (e.button !== 0) return;
  isDragging = true;
  dragMoved = false;
  lastScreenX = e.screenX;
  lastScreenY = e.screenY;
  petStage.classList.add('dragging');
});

window.addEventListener('mousemove', (e) => {
  if (!isDragging) return;
  const dx = e.screenX - lastScreenX;
  const dy = e.screenY - lastScreenY;
  if (Math.abs(dx) > 0 || Math.abs(dy) > 0) {
    dragMoved = true;
    lastScreenX = e.screenX;
    lastScreenY = e.screenY;
    window.aviaDesktop.moveWindowBy(dx, dy);
  }
});

window.addEventListener('mouseup', (e) => {
  if (!isDragging) return;
  isDragging = false;
  petStage.classList.remove('dragging');
  if (!dragMoved && e.button === 0) {
    triggerHappy();
    spawnHeart(e.clientX, e.clientY);
  }
});

petStage.addEventListener('mousemove', (e) => {
  if (isDragging) return;
  if (lastRubX === null) {
    lastRubX = e.clientX;
    return;
  }
  const delta = Math.abs(e.clientX - lastRubX);
  lastRubX = e.clientX;
  if (delta < 2 || delta > 60) return;
  rubDistance += delta;
  clearTimeout(rubResetTimer);
  rubResetTimer = setTimeout(() => {
    rubDistance = 0;
  }, 800);

  if (rubDistance >= 90 && performance.now() - lastPetAt > 650) {
    rubDistance = 0;
    lastPetAt = performance.now();
    triggerHappy();
    spawnHeart(e.clientX, e.clientY);
  }
});

petStage.addEventListener('mouseleave', () => {
  lastRubX = null;
});

settingsBtn.addEventListener('click', () => window.aviaDesktop.openSettings());
bubbleClose.addEventListener('click', hideBubble);
actionPanelClose.addEventListener('click', closeActionPanel);
actionToggleBtn.addEventListener('click', () => {
  if (actionPanel.classList.contains('hidden')) openActionPanel();
  else closeActionPanel();
});

// Viewer food & login controls
for (const chip of viewerFoodChips) {
  chip.addEventListener('click', () => {
    selectedFood = chip.dataset.food;
    renderFoodChips();
  });
}

viewerRegisterLink.addEventListener('click', () => {
  window.aviaDesktop.openExternal('/auth/?mode=register');
});

async function handleViewerLogin() {
  viewerLoginBtn.disabled = true;
  viewerLoginStatus.textContent = '登入中…';
  const res = await window.aviaDesktop.userLogin(
    viewerUsername.value.trim(),
    viewerPassword.value
  );
  viewerLoginBtn.disabled = false;
  if (res.ok) {
    viewerPassword.value = '';
    viewerLoginStatus.textContent = '';
    config = await window.aviaDesktop.getConfig();
    renderActionPanelState();
    viewerFeedStatus.dataset.sticky = '';
    refreshPanelData();
  } else {
    viewerLoginStatus.textContent = res.error || '帳號或密碼錯誤';
  }
}

viewerLoginBtn.addEventListener('click', handleViewerLogin);
viewerPassword.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleViewerLogin();
});

viewerLogoutBtn.addEventListener('click', async () => {
  await window.aviaDesktop.userLogout();
  config = await window.aviaDesktop.getConfig();
  renderActionPanelState();
});

viewerFeedSubmitBtn.addEventListener('click', async () => {
  viewerFeedSubmitBtn.disabled = true;
  viewerFeedStatus.dataset.sticky = '1';
  const res = await window.aviaDesktop.submitFeed(selectedFood, viewerFeedMsg.value.trim());
  viewerFeedSubmitBtn.disabled = false;
  if (res.ok) {
    viewerFeedMsg.value = '';
    triggerFeed();
    const aff = res.data?.affection;
    let msg = `✅ 已餵食 ${selectedFood}！`;
    if (aff?.leveledUp) {
      msg = `🎉 升級 Lv.${aff.status.level}「${aff.status.title}」！`;
    } else if (aff?.gainedPoints > 0) {
      msg += ` 好感 +${aff.gainedPoints}`;
    }
    viewerFeedStatus.textContent = msg;
    setTimeout(() => {
      viewerFeedStatus.dataset.sticky = '';
      refreshPanelData();
    }, 3500);
  } else {
    viewerFeedStatus.textContent = res.error || '餵食失敗，請稍後再試';
    setTimeout(() => {
      viewerFeedStatus.dataset.sticky = '';
    }, 3500);
  }
});

viewerPetBtn.addEventListener('click', async () => {
  viewerPetBtn.disabled = true;
  viewerFeedStatus.dataset.sticky = '1';
  const res = await window.aviaDesktop.submitPet();
  viewerPetBtn.disabled = false;
  if (res.ok) {
    triggerHappy();
    const rect = petStage.getBoundingClientRect();
    spawnHeart(rect.left + rect.width / 2, rect.top + 30);
    const pts = res.data?.affection?.gainedPoints || 0;
    viewerFeedStatus.textContent = pts > 0 ? `💗 摸摸成功！好感 +${pts}` : '💗 Avia 開心晃晃～';
  } else {
    viewerFeedStatus.textContent = res.error || '摸摸冷卻中';
  }
  setTimeout(() => {
    viewerFeedStatus.dataset.sticky = '';
  }, 3000);
});

// Owner reply controls
async function handleOwnerLogin() {
  ownerLoginBtn.disabled = true;
  ownerLoginStatus.textContent = '登入中…';
  const res = await window.aviaDesktop.adminLogin(
    ownerUsername.value.trim(),
    ownerPassword.value
  );
  ownerLoginBtn.disabled = false;
  if (res.ok) {
    ownerPassword.value = '';
    ownerLoginStatus.textContent = '';
    config = await window.aviaDesktop.getConfig();
    renderActionPanelState();
    refreshPanelData();
  } else {
    ownerLoginStatus.textContent = res.error || '登入失敗，請確認管理員權限';
  }
}

ownerLoginBtn.addEventListener('click', handleOwnerLogin);
ownerPassword.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleOwnerLogin();
});

ownerOpenMobileBtn.addEventListener('click', () => {
  window.aviaDesktop.openExternal('/avia/');
});

for (const chip of ownerChips) {
  chip.addEventListener('click', () => {
    ownerReplyNote.value = chip.dataset.replyNote;
  });
}

for (const btn of ownerMealBtns) {
  btn.addEventListener('click', async () => {
    const mealId = btn.dataset.ownerMeal;
    const label = MEAL_LABELS[mealId] || mealId;
    btn.disabled = true;
    const res = await window.aviaDesktop.confirmMeal(mealId, ownerReplyNote.value.trim());
    btn.disabled = false;
    if (res.ok) {
      ownerReplyNote.value = '';
      applyConfirmationsToOwnerPanel(res.data?.confirmations || {});
      triggerCelebration();
      ownerReplyStatus.textContent = `✅ 已回覆${label}！所有觀眾與桌寵已同步收到 💗`;
    } else {
      ownerReplyStatus.textContent = res.error || '回覆失敗，請確認管理員登入狀態';
    }
  });
}

if (ownerBroadcastBtn) {
  ownerBroadcastBtn.addEventListener('click', async () => {
    const message = ownerReplyNote.value.trim();
    if (!message) {
      ownerReplyStatus.textContent = '請先輸入要廣播給飼養員的話！';
      return;
    }
    ownerBroadcastBtn.disabled = true;
    const res = await window.aviaDesktop.sendBroadcast(message);
    ownerBroadcastBtn.disabled = false;
    if (res.ok) {
      ownerReplyNote.value = '';
      triggerCelebration();
      ownerReplyStatus.textContent = '📣 已廣播給所有飼養員與桌寵！';
    } else {
      ownerReplyStatus.textContent = res.error || '廣播失敗，請確認管理員登入狀態';
    }
  });
}

// Reminder bubble quick actions
for (const chip of noteChips) {
  chip.addEventListener('click', () => {
    selectedNote = chip.dataset.note;
    noteChips.forEach((c) => c.classList.toggle('selected', c === chip));
  });
}
if (noteChips[0]) noteChips[0].classList.add('selected');

confirmMealBtn.addEventListener('click', async () => {
  if (!activeReminderMealId) return;
  confirmMealBtn.disabled = true;
  const res = await window.aviaDesktop.confirmMeal(activeReminderMealId, selectedNote);
  confirmMealBtn.disabled = false;
  if (res.ok) {
    triggerCelebration();
    showBubble({
      title: '💗 已回報吃飯！',
      body: '提醒已停止，也同步回饋給所有觀眾囉！',
      durationMs: 4500,
    });
  } else {
    showBubble({
      title: '需要登入主播帳號',
      body: res.error || '請先點上方「🍚 回覆」登入管理員帳號。',
      durationMs: 5000,
    });
  }
});

function handleSseEvent({ event, data }) {
  if (!data) return;

  if (event === 'feed') {
    triggerFeed();
    const who = data.nickname || '飼養員';
    const msg = data.message ? `：「${data.message}」` : '！';
    showBubble({
      title: `🥕 ${who} 投餵了 ${data.food || '飼料'}`,
      body: msg,
      durationMs: 5500,
    });
  } else if (event === 'pet') {
    triggerHappy();
    const rect = petStage.getBoundingClientRect();
    spawnHeart(rect.left + rect.width / 2, rect.top + 36);
  } else if (event === 'level_up') {
    triggerCelebration();
    showBubble({
      title: `🎉 羈絆升級 Lv.${data.level}！`,
      body: `解鎖稱號「${data.title || ''}」`,
      durationMs: 6500,
    });
  } else if (event === 'meal_confirmed') {
    triggerCelebration();
    if (data.confirmations) {
      applyConfirmationsToOwnerPanel(data.confirmations);
    }
    const feedback = data.latestFeedback;
    const noteText = feedback?.note ? `「${feedback.note}」` : '已經去吃飯囉！';
    showBubble({
      title: `💗 Avia 已確認${feedback?.mealLabel || '用餐'}`,
      body: noteText,
      durationMs: 8000,
    });
  } else if (event === 'admin_broadcast') {
    playSound();
    triggerCelebration();
    showBubble({
      title: `📣 ${data.adminNickname || 'Avia'} 廣播！`,
      body: data.message || '',
      durationMs: 9000,
    });
  } else if (event === 'meal_reminder') {
    // Allow bubble/sound for Avia owner mode or forced test notifications
    if (!data.forceBubble && config?.mode !== 'owner') return;
    playSound();
    triggerCelebration();
    const title = data.title || '🍚 Avia，該吃飯囉！';
    const body = data.body || '記得照顧自己喔 💗';
    showBubble({
      title,
      body,
      durationMs: data.isTest ? 7000 : 0,
      reminderMealId: data.mealId || null,
    });
  }
}

window.aviaDesktop.onConfigUpdated((next) => {
  config = next;
  if (audio) audio.volume = config.volume;
  updateSseDot(config.sseStatus);
  renderActionPanelState();
});

window.aviaDesktop.onSseStatus(({ status }) => updateSseDot(status));
window.aviaDesktop.onSseEvent(handleSseEvent);
window.aviaDesktop.onOpenActionPanel(() => openActionPanel());
window.aviaDesktop.onOpenReminderAction(({ mealId }) => {
  if (config?.mode !== 'owner' || !mealId) return;
  closeActionPanel();
  showBubble({
    title: '🍚 記得吃飯喔！',
    body: '吃完或準備去吃都可以按下方回報給大家 💗',
    durationMs: 0,
    reminderMealId: mealId,
  });
});

(async () => {
  config = await window.aviaDesktop.getConfig();
  frameSets = buildFrameSets(config.assetBaseUrl);
  audio = new Audio(`${config.assetBaseUrl}/feed-notification.wav`);
  audio.preload = 'auto';
  audio.volume = config.volume;

  updateSseDot(config.sseStatus);
  renderActionPanelState();
  setupClickThrough();
  requestAnimationFrame(tick);
})();
