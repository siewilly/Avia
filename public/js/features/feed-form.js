import { $ } from '../core/dom.js';
import { submitFeed } from '../services/feed.service.js';
import { notifyPreviewCelebrate, notifyPreviewFeed } from './preview-bridge.js';

export function initFeedForm({ getSelectedFood, quotaBanner, affectionCard, onFeedSuccess }) {
  const feedBtn = $('feedBtn');
  const messageInput = $('message');
  const statusEl = $('feedStatus');

  feedBtn.addEventListener('click', async () => {
    if (feedBtn.disabled) return;
    quotaBanner.setFeedSubmitting(true);

    try {
      const food = getSelectedFood();
      const result = await submitFeed({
        food,
        message: messageInput.value,
      });

      if (result.feedQuota) {
        quotaBanner.applyFeedQuota(result.feedQuota);
      }
      if (result.affection?.status) {
        affectionCard?.render(result.affection.status);
      }
      if (typeof onFeedSuccess === 'function' && result.event) {
        onFeedSuccess(result.event);
      }

      const aff = result.affection;
      let text = `餵食成功！你送了 Avia ${food} 💗`;
      if (aff) {
        if (aff.leveledUp) {
          text = `🎉 好感度升級！你與 Avia 成為「${aff.status.icon} ${aff.status.title}」(Lv.${aff.status.level}) 💗`;
        } else if (aff.gainedPoints > 0) {
          const favNote = aff.isFavoriteFood ? '（命中今日最愛！）' : '';
          text += ` 好感度 +${aff.gainedPoints}${favNote}`;
        } else if (aff.dailyCapReached) {
          text += '（今日好感度已達 60 點上限）';
        }
      }

      statusEl.textContent = text;
      notifyPreviewFeed();
      if (aff?.leveledUp) {
        notifyPreviewCelebrate();
      }
      messageInput.value = '';
    } catch (err) {
      if (err.feedQuota) {
        quotaBanner.applyFeedQuota(err.feedQuota);
      }
      statusEl.textContent = `餵食沒有送出：${err.message || '請稍後再試'}`;
    } finally {
      quotaBanner.setFeedSubmitting(false);
    }
  });
}
