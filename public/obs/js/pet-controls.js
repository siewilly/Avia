export function bindPetControls({ petEl, animator, audioPlayer }) {
  petEl.addEventListener('click', () => animator.triggerHappy());

  window.addEventListener('keydown', (event) => {
    if (!event.key) return;
    const key = event.key.toLowerCase();
    if (key === 'f') animator.triggerFeed();
    if (key === 'h') animator.triggerHappy();
    if (key === 'n') audioPlayer?.play();
  });

  window.addEventListener('message', (event) => {
    if (event.origin && event.origin !== window.location.origin) return;
    if (!event.data) return;
    if (event.data.type === 'AVIA_FEED') animator.triggerFeed();
    if (event.data.type === 'AVIA_HAPPY') animator.triggerHappy();
  });

  window.AVIA_FEED = () => animator.triggerFeed();
  window.AVIA_HAPPY = () => animator.triggerHappy();
}
