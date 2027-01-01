import { RECENT_FEED_LIMIT } from '../config/meals.config.js';
import { $, escapeHtml } from '../core/dom.js';
import { formatTaipeiTime } from '../core/time.js';

export function createFeedList({ limit = RECENT_FEED_LIMIT } = {}) {
  const publicListEl = $('publicList');
  const adminListEl = $('adminFeedList');
  let entries = [];
  let latestHtml = '等待大家來餵鼠兔…';
  let adminVisible = false;

  function renderHtml() {
    latestHtml = entries.length
      ? entries
          .map((entry) => {
            const nickname = escapeHtml(entry.nickname || '鼠兔飼養員');
            const food = escapeHtml(entry.food || '點心');
            const mealLabel = escapeHtml(entry.mealLabel || '');
            const timeText = formatTaipeiTime(entry.createdAt);
            const message = escapeHtml(entry.message || '');
            const metaParts = [mealLabel, timeText, message].filter(Boolean);
            const badge = entry.levelTitle
              ? `<span class="level-badge">${escapeHtml(entry.levelIcon || '🌱')} Lv.${Number(entry.level || 1)} ${escapeHtml(entry.levelTitle)}</span>`
              : '';
            return `<div class="item">${badge}<b>${nickname}</b> 餵了 Avia <b>${food}</b><div class="tiny">${metaParts.join(' · ')}</div></div>`;
          })
          .join('')
      : '等待大家來餵鼠兔…';

    publicListEl.innerHTML = latestHtml;
    if (adminVisible && adminListEl) {
      adminListEl.innerHTML = latestHtml;
    }
  }

  function syncToAdmin(isAdmin) {
    adminVisible = Boolean(isAdmin);
    if (adminVisible && adminListEl) {
      adminListEl.innerHTML = latestHtml;
    }
  }

  function setEntries(nextEntries) {
    entries = Array.isArray(nextEntries) ? nextEntries.slice(0, limit) : [];
    renderHtml();
  }

  function prependEntry(entry) {
    if (!entry || typeof entry !== 'object') return;
    if (entry.id !== undefined && entries.some((item) => item.id === entry.id)) {
      return;
    }
    entries = [entry, ...entries].slice(0, limit);
    renderHtml();
  }

  function renderError(message) {
    latestHtml = `餵食紀錄讀取失敗：${escapeHtml(message)}`;
    publicListEl.textContent = `餵食紀錄讀取失敗：${message}`;
    if (adminVisible && adminListEl) {
      adminListEl.textContent = `餵食紀錄讀取失敗：${message}`;
    }
  }

  return {
    setEntries,
    prependEntry,
    renderError,
    syncToAdmin,
  };
}
