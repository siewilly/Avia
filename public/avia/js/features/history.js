import { apiGet } from '../../../js/core/api-client.js';
import { $, escapeHtml } from '../../../js/core/dom.js';
import { formatTaipeiTime } from '../../../js/core/time.js';

const FOOD_EMOJIS = {
  日常飼料: '🥣',
  胡蘿蔔: '🥕',
  小點心: '🍓',
};

const FEED_HISTORY_PAGE_SIZE = 50;

export function createAdminHistory() {
  const feedSearchInput = $('aviaFeedSearch');
  const feedOnlyMsgCheck = $('aviaFeedOnlyMsg');
  const feedRefreshBtn = $('aviaFeedRefreshBtn');
  const feedSummary = $('aviaFeedSummary');
  const feedHistoryList = $('aviaFeedHistoryList');
  const feedLoadMoreBtn = $('aviaFeedLoadMoreBtn');

  let feedHistoryEntries = [];
  let feedHistoryOffset = 0;
  let feedHistoryTotal = 0;
  let feedSearchTimer = null;

  function render() {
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
        const banCount = Number(item.banCount || 0);
        const banBtnHtml =
          !item.isAdmin && item.userId
            ? item.isPermanentlyBanned
              ? '<span class="avia-perm-ban-tag">⛔ 永久封禁</span>'
              : `<button class="avia-mini-ban" type="button" data-open-ban-id="${Number(item.userId)}" data-open-ban-name="${escapeHtml(item.nickname)}" data-open-ban-user="${escapeHtml(item.username || '')}" data-open-ban-count="${banCount}">🚫 ${banCount >= 2 ? '永久封禁' : '封禁'}</button>`
            : '';
        return `
          <div class="avia-feed-item">
            <div class="avia-feed-header">
              <div class="avia-user-name">${escapeHtml(item.nickname)}<span class="avia-food-tag">${foodEmoji} ${escapeHtml(item.food)}</span></div>
              <div class="row" style="gap:6px">
                <span class="tiny">${escapeHtml(item.dayKey || '')} ${escapeHtml(timeText)}</span>
                ${banBtnHtml}
              </div>
            </div>
            <div class="avia-user-meta">@${escapeHtml(item.username || '')} · ${escapeHtml(item.levelIcon || '🌱')} Lv.${Number(item.level || 1)} ${escapeHtml(item.levelTitle || '')} · ${escapeHtml(item.mealLabel || '')}</div>
            ${msgHtml}
          </div>`;
      })
      .join('');
  }

  async function load({ append = false } = {}) {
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
      render();
    } catch (err) {
      feedHistoryList.textContent = `歷史餵食讀取失敗：${err.message}`;
    }
  }

  if (feedSearchInput) {
    feedSearchInput.addEventListener('input', () => {
      if (feedSearchTimer) clearTimeout(feedSearchTimer);
      feedSearchTimer = setTimeout(() => load({ append: false }), 250);
    });
  }
  if (feedOnlyMsgCheck) {
    feedOnlyMsgCheck.addEventListener('change', () => load({ append: false }));
  }
  if (feedRefreshBtn) {
    feedRefreshBtn.addEventListener('click', () => {
      feedRefreshBtn.disabled = true;
      load({ append: false }).finally(() => {
        feedRefreshBtn.disabled = false;
      });
    });
  }
  if (feedLoadMoreBtn) {
    feedLoadMoreBtn.addEventListener('click', () => {
      feedLoadMoreBtn.disabled = true;
      load({ append: true }).finally(() => {
        feedLoadMoreBtn.disabled = false;
      });
    });
  }

  return { load };
}
