import { apiPost } from '../../../js/core/api-client.js';
import { $ } from '../../../js/core/dom.js';

const MEAL_LABELS = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
};

export function createAdminActions() {
  const statMealsDone = $('statMealsDone');
  const noteInput = $('aviaNoteInput');
  const confirmStatus = $('aviaConfirmStatus');
  const confirmButtons = Array.from(document.querySelectorAll('[data-avia-confirm]'));
  const resetConfirmBtn = $('aviaResetConfirmBtn');

  const broadcastInput = $('aviaBroadcastInput');
  const broadcastBtn = $('aviaBroadcastBtn');
  const broadcastStatus = $('aviaBroadcastStatus');

  const dndToggle = $('dndToggle');
  const dndLabel = $('dndLabel');
  const notifyOnFeedToggle = $('notifyOnFeedToggle');
  const notifyOnFeedLabel = $('notifyOnFeedLabel');
  const intervalSelect = $('intervalSelect');
  const prefStatus = $('prefStatus');

  function setConfirmStatus(text) {
    if (confirmStatus) confirmStatus.textContent = text;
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
        setConfirmStatus(`✅ 已回報${label}！提醒已停止並回饋給所有觀眾與桌寵 💗`);
        noteInput.value = '';
      } catch (err) {
        setConfirmStatus(`回報失敗：${err.message}`);
      } finally {
        btn.disabled = false;
      }
    });
  }

  if (resetConfirmBtn) {
    resetConfirmBtn.addEventListener('click', async () => {
      resetConfirmBtn.disabled = true;
      try {
        const res = await apiPost('/api/admin/confirmations/reset', {});
        applyConfirmations(res.confirmations || {});
        setConfirmStatus('🔄 已重設今日用餐確認狀態，提醒與測試可重新開始。');
      } catch (err) {
        setConfirmStatus(`重設失敗：${err.message}`);
      } finally {
        resetConfirmBtn.disabled = false;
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

  if (broadcastBtn) broadcastBtn.addEventListener('click', handleBroadcast);
  if (broadcastInput) {
    broadcastInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleBroadcast();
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
  if (notifyOnFeedToggle) notifyOnFeedToggle.addEventListener('change', savePreferences);
  intervalSelect.addEventListener('change', savePreferences);

  return { applyConfirmations, applyPreferences, setConfirmStatus };
}
