import { $ } from '../core/dom.js';

function postToPreviewPet(type) {
  $('aviaHomePet')?.contentWindow?.postMessage({ type }, window.location.origin);
}

export function notifyPreviewFeed() {
  postToPreviewPet('AVIA_FEED');
}

export function notifyPreviewHappy() {
  postToPreviewPet('AVIA_HAPPY');
}

export function notifyPreviewCelebrate() {
  postToPreviewPet('AVIA_CELEBRATE');
}
