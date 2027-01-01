import { apiGet, apiPost } from '../../../js/core/api-client.js';
import { $, escapeHtml } from '../../../js/core/dom.js';
import { formatTaipeiTime } from '../../../js/core/time.js';

export function createAdminModeration({ onChanged, onStatus } = {}) {
  const banModal = $('aviaBanModal');
  const banTargetLabel = $('banTargetLabel');
  const banStrikeInfo = $('banStrikeInfo');
  const banModalWarn = $('banModalWarn');
  const banDaysGroup = $('banDaysGroup');
  const banReasonInput = $('banReasonInput');
  const banCancelBtn = $('banCancelBtn');
  const banConfirmBtn = $('banConfirmBtn');
  const banModalStatus = $('banModalStatus');
  const banDayButtons = Array.from(document.querySelectorAll('[data-ban-days]'));

  const bansTabBtn = $('aviaBansTabBtn');
  const banListEl = $('aviaBanList');
  const banListSummary = $('aviaBanListSummary');
  const banListRefreshBtn = $('aviaBanListRefreshBtn');

  let pendingBanTarget = null;
  let selectedBanDays = 1;

  function renderBanList(entries = []) {
    const list = Array.isArray(entries) ? entries : [];
    if (bansTabBtn) {
      bansTabBtn.textContent = list.length ? `🚫 封禁名單 (${list.length})` : '🚫 封禁名單';
    }
    if (banListSummary) {
      const permCount = list.filter((u) => u.isPermanentlyBanned).length;
      banListSummary.textContent = list.length
        ? `目前共 ${list.length} 位（永久封禁 ${permCount} 位）`
        : '目前沒有封禁中的帳號';
    }
    if (!banListEl) return;
    if (!list.length) {
      banListEl.innerHTML = '<div class="tiny">🎉 太棒了！目前封禁名單是空的。</div>';
      return;
    }

    banListEl.innerHTML = list
      .map((u) => {
        const pts = Number(u.totalPoints || 0);
        const ptsClass = pts < 0 ? 'avia-user-points negative' : 'avia-user-points';
        const statusBadge = u.isPermanentlyBanned
          ? '<span class="avia-perm-ban-tag">⛔ 永久封禁（禁止登入）</span>'
          : `<span class="avia-ban-tag">🚫 封禁至 ${escapeHtml(formatTaipeiTime(u.bannedUntil))}</span>`;
        const reasonText = u.banReason || '不當提醒或留言';
        return `
          <div class="avia-ban-card${u.isPermanentlyBanned ? ' permanent' : ''}">
            <div class="avia-user-main" style="flex:1">
              <div class="avia-user-name">
                ${escapeHtml(u.nickname)}
                ${statusBadge}
                <span class="avia-strike-tag">違規 ${Number(u.banCount || 1)}/3</span>
              </div>
              <div class="avia-user-meta">@${escapeHtml(u.username)} · ${escapeHtml(u.icon || '🌱')} Lv.${Number(u.level || 1)} ${escapeHtml(u.title || '')}</div>
              <div class="avia-ban-reason">封禁理由：${escapeHtml(reasonText)}</div>
            </div>
            <div style="display:flex;flex-direction:column;align-items:flex-end;gap:8px;flex-shrink:0">
              <div class="${ptsClass}">${pts} pt</div>
              <button class="avia-mini-unban" type="button" data-unban-id="${Number(u.id)}">🔓 移出封禁名單</button>
            </div>
          </div>`;
      })
      .join('');
  }

  async function loadBanList() {
    if (!banListEl) return;
    try {
      const data = await apiGet('/api/admin/bans');
      renderBanList(data.entries || []);
    } catch (err) {
      banListEl.textContent = `封禁名單讀取失敗：${err.message}`;
    }
  }

  function openBanModal({ userId, nickname, username, banCount = 0 }) {
    if (!banModal) return;
    const count = Number(banCount || 0);
    const willPermBan = count >= 2;
    pendingBanTarget = { userId, nickname, username, banCount: count, willPermBan };
    selectedBanDays = 1;
    banDayButtons.forEach((b) => b.classList.toggle('selected', Number(b.dataset.banDays) === 1));
    if (banTargetLabel) banTargetLabel.textContent = `對象：${nickname}（@${username}）`;
    if (banStrikeInfo) {
      banStrikeInfo.classList.toggle('danger', willPermBan);
      banStrikeInfo.textContent = willPermBan
        ? `⚠️ 目前已違規 ${count} / 3 次！此次將成為第 3 次封禁，帳號會永久封禁並禁止登入！`
        : `目前違規紀錄：${count} / 3 次（本次封禁後為 ${count + 1} / 3 次）`;
    }
    if (banModalWarn) {
      banModalWarn.innerHTML = willPermBan
        ? '確認後該帳號將立即<b>被永久封禁、強制登出且禁止登入</b>，並扣除 100 點好感度（登入頁將顯示「因為你多次違反規定，所以我們決定封禁你」）。'
        : '封禁期間該帳號將無法餵食與摸摸、畫面上會顯示封禁理由，並立即<b>扣除 100 點好感度（可為負數）</b>。';
    }
    if (banDaysGroup) banDaysGroup.style.display = willPermBan ? 'none' : 'block';
    if (banConfirmBtn) {
      banConfirmBtn.textContent = willPermBan ? '確認永久封禁並扣 100 點' : '確認封禁並扣 100 點';
    }
    if (banReasonInput) banReasonInput.value = '';
    if (banModalStatus) banModalStatus.textContent = '';
    banModal.classList.remove('hidden');
  }

  function closeBanModal() {
    if (!banModal) return;
    pendingBanTarget = null;
    banModal.classList.add('hidden');
  }

  if (banListRefreshBtn) {
    banListRefreshBtn.addEventListener('click', () => {
      banListRefreshBtn.disabled = true;
      loadBanList().finally(() => {
        banListRefreshBtn.disabled = false;
      });
    });
  }

  for (const btn of banDayButtons) {
    btn.addEventListener('click', () => {
      selectedBanDays = Number(btn.dataset.banDays) || 1;
      banDayButtons.forEach((b) => b.classList.toggle('selected', b === btn));
    });
  }

  if (banCancelBtn) banCancelBtn.addEventListener('click', closeBanModal);
  if (banModal) {
    banModal.addEventListener('click', (e) => {
      if (e.target === banModal) closeBanModal();
    });
  }

  if (banConfirmBtn) {
    banConfirmBtn.addEventListener('click', async () => {
      if (!pendingBanTarget) return;
      banConfirmBtn.disabled = true;
      banModalStatus.textContent = '處理中…';
      try {
        const res = await apiPost('/api/admin/users/ban', {
          userId: pendingBanTarget.userId,
          days: selectedBanDays,
          reason: banReasonInput ? banReasonInput.value.trim() : '',
        });
        closeBanModal();
        await onChanged?.();
        onStatus?.(
          res.result.isPermanentlyBanned
            ? `⛔ 已永久封禁 ${res.result.nickname}（累計 3/3 次），扣除 100 點（目前 ${res.result.totalPoints} pt）`
            : `🚫 已封禁 ${res.result.nickname} ${res.result.days} 天（違規 ${res.result.banCount}/3），扣除 100 點（目前 ${res.result.totalPoints} pt）`
        );
      } catch (err) {
        banModalStatus.textContent = `封禁失敗：${err.message}`;
      } finally {
        banConfirmBtn.disabled = false;
      }
    });
  }

  document.addEventListener('click', async (e) => {
    const banBtn = e.target.closest('[data-open-ban-id]');
    if (banBtn) {
      openBanModal({
        userId: Number(banBtn.dataset.openBanId),
        nickname: banBtn.dataset.openBanName || '',
        username: banBtn.dataset.openBanUser || '',
        banCount: Number(banBtn.dataset.openBanCount || 0),
      });
      return;
    }

    const unbanBtn = e.target.closest('[data-unban-id]');
    if (unbanBtn) {
      unbanBtn.disabled = true;
      try {
        const res = await apiPost('/api/admin/users/unban', {
          userId: Number(unbanBtn.dataset.unbanId),
        });
        await onChanged?.();
        if (res?.user?.nickname) {
          onStatus?.(`🔓 已將 ${res.user.nickname} 移出封禁名單！`);
        }
      } catch (err) {
        onStatus?.(`移出失敗：${err.message}`);
      } finally {
        unbanBtn.disabled = false;
      }
    }
  });

  return { renderBanList, loadBanList };
}
