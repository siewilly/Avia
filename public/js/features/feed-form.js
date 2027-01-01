import { $ } from '../core/dom.js';
import { submitFeed } from '../services/feed.service.js';
import { notifyPreviewFeed } from './preview-bridge.js';

export function initFeedForm({ getSelectedFood, quotaBanner, onFeedSuccess }) {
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
      if (typeof onFeedSuccess === 'function' && result.event) {
        onFeedSuccess(result.event);
      }

      statusEl.textContent = `餵食成功！你送了 Avia ${food} 💗`;
      notifyPreviewFeed();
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
