import { apiGet } from '../../../js/core/api-client.js';
import { $, escapeHtml } from '../../../js/core/dom.js';
import { formatTaipeiTime } from '../../../js/core/time.js';

const RANK_MEDALS = {
  1: '🥇',
  2: '🥈',
  3: '🥉',
};

export function createAdminAffection({ onBannedUsers } = {}) {
  const statUsersCount = $('statUsersCount');
  const leaderboardList = $('aviaLeaderboardList');
  const affectionSearch = $('aviaAffectionSearch');
  const affectionRefreshBtn = $('aviaAffectionRefreshBtn');
  const affectionSummary = $('aviaAffectionSummary');
  const affectionList = $('aviaAffectionList');

  let allUsersAffection = [];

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

  function renderAllUsers() {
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
      .map((u) => {
        const pts = Number(u.totalPoints || 0);
        const ptsClass = pts < 0 ? 'avia-user-points negative' : 'avia-user-points';
        const banCount = Number(u.banCount || 0);
        const strikeBadge =
          !u.isPermanentlyBanned && banCount > 0
            ? `<span class="avia-strike-tag">違規 ${banCount}/3</span>`
            : '';
        const banBadge = u.isPermanentlyBanned
          ? '<span class="avia-perm-ban-tag">⛔ 永久封禁 (3/3)</span>'
          : u.isBanned
            ? `<span class="avia-ban-tag">🚫 封禁至 ${escapeHtml(formatTaipeiTime(u.bannedUntil))}</span>`
            : '';
        const modBtns = u.isAdmin
          ? ''
          : u.isPermanentlyBanned
            ? `
              <div class="avia-user-actions">
                <button class="avia-mini-unban" type="button" data-unban-id="${Number(u.id)}">🔓 移出封禁名單</button>
              </div>`
            : `
              <div class="avia-user-actions">
                <button class="avia-mini-ban" type="button" data-open-ban-id="${Number(u.id)}" data-open-ban-name="${escapeHtml(u.nickname)}" data-open-ban-user="${escapeHtml(u.username)}" data-open-ban-count="${banCount}">🚫 ${banCount >= 2 ? '永久封禁' : '封禁'} (-100)</button>
                ${u.isBanned ? `<button class="avia-mini-unban" type="button" data-unban-id="${Number(u.id)}">🔓 移出封禁名單</button>` : ''}
              </div>`;
        return `
        <div class="avia-user-row">
          <div class="avia-user-main">
            <div class="avia-user-name">
              ${escapeHtml(u.nickname)}${u.isAdmin ? '<span class="avia-role-tag">管理員</span>' : ''}${banBadge}${strikeBadge}
            </div>
            <div class="avia-user-meta">@${escapeHtml(u.username)} · ${escapeHtml(u.icon || '🌱')} Lv.${Number(u.level || 1)} ${escapeHtml(u.title || '')}</div>
            <div class="avia-user-meta">今日 +${Number(u.dailyPoints || 0)} pt · 連續 ${Number(u.streakDays || 0)} 天</div>
            ${modBtns}
          </div>
          <div class="avia-user-score">
            <div class="${ptsClass}">${pts} pt</div>
            <div class="avia-user-meta">#${Number(u.rank || 0)}</div>
          </div>
        </div>`;
      })
      .join('');
  }

  async function loadOverview() {
    try {
      const data = await apiGet('/api/admin/affection');
      renderLeaderboard(data.leaderboard || []);
      allUsersAffection = Array.isArray(data.users) ? data.users : [];
      if (statUsersCount) {
        statUsersCount.textContent = `${allUsersAffection.length} 位`;
      }
      renderAllUsers();
      if (Array.isArray(data.bannedUsers)) {
        onBannedUsers?.(data.bannedUsers);
      }
    } catch (err) {
      if (leaderboardList) leaderboardList.textContent = `排行榜讀取失敗：${err.message}`;
      if (affectionList) affectionList.textContent = `好感度讀取失敗：${err.message}`;
    }
  }

  if (affectionSearch) {
    affectionSearch.addEventListener('input', renderAllUsers);
  }
  if (affectionRefreshBtn) {
    affectionRefreshBtn.addEventListener('click', () => {
      affectionRefreshBtn.disabled = true;
      loadOverview().finally(() => {
        affectionRefreshBtn.disabled = false;
      });
    });
  }

  return { loadOverview };
}
