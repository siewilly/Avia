import { PETTING_GESTURE } from './config/pet.config.js';

function isInsideRect(x, y, rect, padding) {
  return (
    x >= rect.left - padding &&
    x <= rect.right + padding &&
    y >= rect.top - padding &&
    y <= rect.bottom + padding
  );
}

export function initEmbedPetting({
  stageEl,
  petEl,
  animator,
  parentOrigin = window.location.origin,
}) {
  const doc = typeof document !== 'undefined' ? document : null;
  let progress = 0;
  let heartAccum = 0;
  let pointerActive = false;
  let activePointerId = null;
  let lastPoint = null;
  let downMoved = 0;
  let lastRubAt = 0;
  let cooldownUntil = 0;
  let decayTimerId = null;
  let lastReported = -1;

  function postToParent(payload) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(payload, parentOrigin);
      }
    } catch {
      // Ignore postMessage failures when opened standalone
    }
  }

  function reportProgress(force = false) {
    const clamped = Math.max(0, Math.min(1, progress));
    if (!force && Math.abs(clamped - lastReported) < 0.01) return;
    lastReported = clamped;
    postToParent({ type: 'AVIA_PET_PROGRESS', progress: clamped });
  }

  function setRubbingClass(active) {
    if (doc?.body?.classList?.toggle) {
      doc.body.classList.toggle('is-rubbing', active);
    }
  }

  function spawnHeart(x, y, extraBurst = false) {
    if (!doc?.createElement || !stageEl?.appendChild) return;
    const heart = doc.createElement('span');
    heart.className = 'pet-heart';
    heart.textContent = extraBurst ? '💖' : '💗';
    const jitterX = (Math.random() - 0.5) * (extraBurst ? 60 : 20);
    const jitterY = (Math.random() - 0.5) * (extraBurst ? 30 : 12);
    heart.style.left = `${x + jitterX}px`;
    heart.style.top = `${y + jitterY}px`;
    stageEl.appendChild(heart);
    setTimeout(() => {
      heart.remove();
    }, 950);
  }

  function completePet(x, y) {
    progress = 0;
    heartAccum = 0;
    cooldownUntil = performance.now() + PETTING_GESTURE.COMPLETE_COOLDOWN_MS;
    setRubbingClass(false);
    reportProgress(true);
    for (let i = 0; i < 5; i += 1) {
      spawnHeart(x, y, true);
    }
    animator.triggerHappy();
    postToParent({ type: 'AVIA_PET_COMPLETE' });
  }

  function applyStroke(clientX, clientY) {
    const now = performance.now();
    if (now < cooldownUntil) return;

    const rect = petEl.getBoundingClientRect();
    const padding =
      pointerActive || progress > 0
        ? PETTING_GESTURE.ACTIVE_HITBOX_PADDING_PX
        : PETTING_GESTURE.HITBOX_PADDING_PX;

    if (!isInsideRect(clientX, clientY, rect, padding)) {
      lastPoint = null;
      setRubbingClass(false);
      return;
    }

    animator.notifyRubbing?.(450);
    setRubbingClass(true);

    if (!lastPoint) {
      lastPoint = { x: clientX, y: clientY };
      return;
    }

    const dx = clientX - lastPoint.x;
    const dy = clientY - lastPoint.y;
    const rawDist = Math.hypot(dx, dy);
    lastPoint = { x: clientX, y: clientY };

    if (rawDist < 1) return;

    const step = Math.min(rawDist, PETTING_GESTURE.MAX_STEP_PX);
    downMoved += step;
    lastRubAt = now;
    heartAccum += step;
    progress = Math.min(1, progress + step / PETTING_GESTURE.REQUIRED_DISTANCE_PX);

    while (heartAccum >= PETTING_GESTURE.HEART_INTERVAL_PX) {
      heartAccum -= PETTING_GESTURE.HEART_INTERVAL_PX;
      spawnHeart(clientX, clientY, false);
    }

    if (progress >= 1) {
      completePet(clientX, clientY);
      return;
    }

    reportProgress();
  }

  function handlePointerDown(event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const rect = petEl.getBoundingClientRect();
    if (!isInsideRect(event.clientX, event.clientY, rect, PETTING_GESTURE.HITBOX_PADDING_PX)) {
      return;
    }

    pointerActive = true;
    activePointerId = event.pointerId;
    downMoved = 0;
    lastPoint = { x: event.clientX, y: event.clientY };
    animator.notifyRubbing?.(450);
    setRubbingClass(true);
    try {
      stageEl.setPointerCapture?.(event.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
  }

  function handlePointerMove(event) {
    if (pointerActive && activePointerId !== null && event.pointerId !== activePointerId) {
      return;
    }
    // Support both click-and-drag (mouse/touch) and gentle mouse hover rubbing
    if (event.pointerType === 'mouse' || pointerActive) {
      applyStroke(event.clientX, event.clientY);
    }
  }

  function handlePointerEnd(event) {
    if (!pointerActive) return;
    if (activePointerId !== null && event.pointerId !== activePointerId) return;

    const rect = petEl.getBoundingClientRect();
    const isTap = downMoved < 18 && isInsideRect(event.clientX, event.clientY, rect, PETTING_GESTURE.HITBOX_PADDING_PX);

    pointerActive = false;
    activePointerId = null;
    lastPoint = null;
    setRubbingClass(false);

    if (isTap && performance.now() >= cooldownUntil) {
      lastRubAt = performance.now();
      progress = Math.min(0.95, progress + PETTING_GESTURE.TAP_NUDGE_PROGRESS);
      spawnHeart(event.clientX, event.clientY, false);
      reportProgress(true);
      postToParent({ type: 'AVIA_PET_TAP_HINT' });
    }
  }

  stageEl.addEventListener('pointerdown', handlePointerDown);
  stageEl.addEventListener('pointermove', handlePointerMove);
  stageEl.addEventListener('pointerup', handlePointerEnd);
  stageEl.addEventListener('pointercancel', handlePointerEnd);
  stageEl.addEventListener('pointerleave', () => {
    if (!pointerActive) {
      lastPoint = null;
      setRubbingClass(false);
    }
  });

  // Gently decay progress if the user stops stroking before finishing
  let lastTick = performance.now();
  decayTimerId = setInterval(() => {
    const now = performance.now();
    const dt = Math.min((now - lastTick) / 1000, 0.25);
    lastTick = now;

    if (progress <= 0) return;
    if (now - lastRubAt < PETTING_GESTURE.IDLE_DECAY_DELAY_MS) return;

    progress = Math.max(0, progress - PETTING_GESTURE.DECAY_PER_SEC * dt);
    if (progress === 0) heartAccum = 0;
    reportProgress();
  }, 60);

  if (typeof decayTimerId?.unref === 'function') {
    decayTimerId.unref();
  }

  return {
    getProgress: () => progress,
    destroy: () => clearInterval(decayTimerId),
  };
}
