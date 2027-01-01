import { $, escapeHtml } from '../core/dom.js';

export function createAffectionCard() {
  const container = $('affectionCard');

  function clear() {
    if (container) container.innerHTML = '';
  }

  function render(status) {
    if (!container) return;
    if (!status || typeof status !== 'object') {
      clear();
      return;
    }

    const level = status.level ?? 1;
    const icon = escapeHtml(status.icon || '🌱');
    const title = escapeHtml(status.title || '初來乍到');
    const total = Number(status.totalPoints || 0);
    const pct = Math.max(0, Math.min(100, Number(status.progressPercent || 0)));
    const daily = Number(status.dailyPoints || 0);
    const dailyMax = Number(status.dailyMaxPoints || 60);
    const streak = Number(status.streakDays || 0);

    const progressLabel = status.isMaxLevel
      ? `${total} 點（已達最高等級 👑）`
      : `${total} / ${status.nextLevelPoints} 點`;
    const streakLabel = streak > 0 ? ` · 連續 ${streak} 天 🔥` : '';
    const capLabel = status.dailyCapReached
      ? `今日好感度已滿 ${daily}/${dailyMax}`
      : `今日 +${daily}/${dailyMax}`;

    container.innerHTML = `
      <div class="affection-meta">
        <span class="affection-title">${icon} Lv.${level} ${title}${streakLabel}</span>
        <span>${progressLabel}</span>
      </div>
      <div class="affection-bar">
        <div class="affection-fill" style="width:${pct}%"></div>
      </div>
      <div class="affection-sub">
        <span>${capLabel}</span>
        <span>${status.isMaxLevel ? '永久羈絆' : `下一級：${escapeHtml(status.nextLevelTitle || '')}`}</span>
      </div>
    `;
  }

  return { render, clear };
}
