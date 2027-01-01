import { $ } from '../core/dom.js';
import { submitPet } from '../services/pet.service.js';
import { notifyPreviewCelebrate } from './preview-bridge.js';

export function initPetAction({ quotaBanner, affectionCard }) {
  const frameEl = $('aviaHomePet');
  const statusEl = $('feedStatus');
  const meterEl = $('strokeMeter');
  const meterFillEl = $('strokeMeterFill');
  const meterTextEl = $('strokeMeterText');
  const toastEl = $('petStageToast');

  let petSubmitting = false;
  let toastTimerId = null;

  function showToast(message, durationMs = 2600) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('show');
    if (toastTimerId) clearTimeout(toastTimerId);
    toastTimerId = setTimeout(() => {
      toastEl.classList.remove('show');
      toastTimerId = null;
    }, durationMs);
  }

  function updateMeter(progress) {
    const pct = Math.max(0, Math.min(100, Math.round((Number(progress) || 0) * 100)));
    if (meterFillEl) meterFillEl.style.width = `${pct}%`;
    if (meterTextEl) meterTextEl.textContent = `${pct}%`;
    if (meterEl) meterEl.classList.toggle('active', pct > 0);
  }

  async function handlePetComplete() {
    if (petSubmitting) return;
    const avail = quotaBanner.getPetAvailability();

    if (!avail.authenticated) {
      showToast('💗 Avia 很舒服！登入帳號後撫摸可累積好感度並同步實況', 3200);
      return;
    }

    if (!avail.canPet) {
      if (avail.reason === 'user_banned') {
        const reasonText = avail.ban?.reason || '不當提醒或留言';
        showToast(`🚫 帳號已被暫停互動（理由：${reasonText}）`, 3600);
      } else if (avail.reason === 'pet_cooldown') {
        showToast(`💗 好舒服～（計次冷卻中 ${avail.countdown}）`);
      } else {
        showToast('💗 好舒服～（今日 20 次摸摸額度已滿）');
      }
      return;
    }

    petSubmitting = true;
    try {
      const result = await submitPet();
      if (result.petQuota) {
        quotaBanner.applyPetQuota(result.petQuota);
      }
      if (result.affection?.status) {
        affectionCard?.render(result.affection.status);
      }

      const aff = result.affection;
      let text = '撫摸成功！Avia 開心地蹦蹦跳 💗';
      if (aff) {
        if (aff.leveledUp) {
          text = `🎉 好感度升級！你與 Avia 成為「${aff.status.icon} ${aff.status.title}」(Lv.${aff.status.level}) 💗`;
        } else if (aff.gainedPoints > 0) {
          text += ` 好感度 +${aff.gainedPoints}`;
        } else if (aff.petCapReached) {
          text += '（今日摸摸好感度已達 10 點上限）';
        }
      }

      statusEl.textContent = text;
      showToast(text, aff?.leveledUp ? 3600 : 2600);
      if (aff?.leveledUp) {
        notifyPreviewCelebrate();
      }
    } catch (err) {
      if (err.petQuota) {
        quotaBanner.applyPetQuota(err.petQuota);
      }
      const errText = `摸摸沒有送出：${err.message}`;
      statusEl.textContent = errText;
      showToast(errText);
    } finally {
      petSubmitting = false;
    }
  }

  window.addEventListener('message', (event) => {
    if (event.origin !== window.location.origin) return;
    if (frameEl && event.source && event.source !== frameEl.contentWindow) return;
    if (!event.data || typeof event.data !== 'object') return;

    if (event.data.type === 'AVIA_PET_PROGRESS') {
      updateMeter(event.data.progress);
    } else if (event.data.type === 'AVIA_PET_TAP_HINT') {
      showToast('✋ 在 Avia 身上來回滑動撫摸，集滿進度條就能摸摸喔！');
    } else if (event.data.type === 'AVIA_PET_COMPLETE') {
      handlePetComplete();
    }
  });
}
