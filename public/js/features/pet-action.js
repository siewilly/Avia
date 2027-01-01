import { $ } from '../core/dom.js';
import { submitPet } from '../services/pet.service.js';
import { notifyPreviewHappy } from './preview-bridge.js';

export function initPetAction({ quotaBanner }) {
  const petBtn = $('petBtn');
  const statusEl = $('feedStatus');

  petBtn.addEventListener('click', async () => {
    if (petBtn.disabled) return;
    quotaBanner.setPetSubmitting(true);

    try {
      const result = await submitPet();
      if (result.petQuota) {
        quotaBanner.applyPetQuota(result.petQuota);
      }
      statusEl.textContent = '摸摸成功！Avia 開心地蹦蹦跳 💗';
      notifyPreviewHappy();
    } catch (err) {
      if (err.petQuota) {
        quotaBanner.applyPetQuota(err.petQuota);
      }
      statusEl.textContent = `摸摸沒有送出：${err.message}`;
    } finally {
      quotaBanner.setPetSubmitting(false);
    }
  });
}
