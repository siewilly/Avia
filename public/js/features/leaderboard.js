import { $, escapeHtml } from '../core/dom.js';

const RANK_MEDALS = ['🥇', '🥈', '🥉'];

export function createLeaderboard() {
  const container = $('leaderboardList');

  function setEntries(entries) {
    if (!container) return;
    if (!Array.isArray(entries) || entries.length === 0) {
      container.innerHTML = '<div class="tiny">快來成為第一位上榜的鼠兔飼養員！</div>';
      return;
    }

    container.innerHTML = entries
      .map((entry, idx) => {
        const rank = entry.rank || idx + 1;
        const medal = RANK_MEDALS[rank - 1] || `${rank}.`;
        const icon = escapeHtml(entry.icon || '🌱');
        const level = Number(entry.level || 1);
        const title = escapeHtml(entry.title || '');
        const nickname = escapeHtml(entry.nickname || '鼠兔飼養員');
        const points = Number(entry.totalPoints || 0);
        return `
          <div class="leaderboard-item">
            <div class="leaderboard-main">
              <span class="rank-medal">${medal}</span>
              <span class="level-badge">${icon} Lv.${level}</span>
              <span class="leaderboard-name" title="${title}">${nickname}</span>
            </div>
            <span class="leaderboard-points">${points} 點</span>
          </div>
        `;
      })
      .join('');
  }

  return { setEntries };
}
