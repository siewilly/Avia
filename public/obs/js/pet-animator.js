import {
  FRAME_COUNTS,
  FRAME_INTERVAL_MS,
  MAX_PENDING_FEEDS,
  SLEEP_CHANCE_AFTER_WALK,
  STATE_DURATION_MS,
  WALK_SPEED_PX_PER_SEC,
} from './config/pet.config.js';

const buildFrames = (prefix, count) =>
  Array.from({ length: count }, (_, i) => `assets/${prefix}_${String(i + 1).padStart(2, '0')}.png`);

const FRAME_SETS = Object.fromEntries(
  Object.entries(FRAME_COUNTS).map(([state, count]) => [state, buildFrames(state, count)])
);

const randomRange = ([min, max]) => min + Math.random() * (max - min);

export function createPetAnimator({ petEl, audioPlayer }) {
  // Preload all animation frames to avoid flicker on state transitions
  Object.values(FRAME_SETS)
    .flat()
    .forEach((src) => {
      const img = new Image();
      img.src = src;
    });

  let x = 20;
  let direction = 1;
  let mode = 'idle';
  let frame = 0;
  let modeUntil = 0;
  let lastFrameAt = 0;
  let lastTickAt = 0;
  let pendingFeeds = 0;
  let pendingCelebrations = 0;
  let rubbingUntil = 0;

  function setMode(nextMode, now) {
    mode = nextMode;
    frame = 0;
    lastFrameAt = now;

    petEl.classList.toggle('happy', mode === 'happy');
    if (mode === 'happy') {
      petEl.style.animation = 'none';
      void petEl.offsetWidth;
      petEl.style.animation = '';
    }

    const frames = FRAME_SETS[mode] || FRAME_SETS.idle;
    petEl.src = frames[0];

    const duration = STATE_DURATION_MS[mode] ?? STATE_DURATION_MS.idle;
    modeUntil = now + (Array.isArray(duration) ? randomRange(duration) : duration);
  }

  function updateFacing() {
    // Walk art faces left; mirror horizontally while travelling right
    petEl.style.setProperty('--facing', direction === 1 ? '-1' : '1');
  }

  function fitX() {
    const maxX = Math.max(0, window.innerWidth - petEl.getBoundingClientRect().width);
    x = Math.min(Math.max(0, x), maxX);
    petEl.style.left = `${x}px`;
  }

  function tick(now) {
    const maxX = Math.max(0, window.innerWidth - petEl.getBoundingClientRect().width);
    if (!modeUntil) setMode('idle', now);

    const frames = FRAME_SETS[mode] || FRAME_SETS.idle;
    const frameMs = FRAME_INTERVAL_MS[mode] || FRAME_INTERVAL_MS.idle;

    if (now - lastFrameAt >= frameMs) {
      if (mode === 'sleep') {
        // Play settling frames (1–3) once, then loop breathing frames (4–6)
        frame = frame < 2 ? frame + 1 : 3 + ((frame - 2) % 3);
      } else if (mode === 'eat' || mode === 'happy') {
        frame = Math.min(frame + 1, frames.length - 1);
      } else {
        frame = (frame + 1) % frames.length;
      }
      petEl.src = frames[frame];
      lastFrameAt = now;
    }

    if (mode === 'walk' && now >= rubbingUntil) {
      const dt = lastTickAt ? Math.min((now - lastTickAt) / 1000, 0.05) : 0;
      x += direction * WALK_SPEED_PX_PER_SEC * dt;
      if (x >= maxX) {
        x = maxX;
        direction = -1;
        updateFacing();
      }
      if (x <= 0) {
        x = 0;
        direction = 1;
        updateFacing();
      }
      petEl.style.left = `${x}px`;
    }

    if (now >= modeUntil) {
      if (mode === 'eat') {
        if (pendingFeeds > 0) {
          pendingFeeds -= 1;
          setMode('eat', now);
          audioPlayer?.play();
        } else {
          setMode('happy', now);
        }
      } else if (mode === 'happy' && pendingFeeds > 0) {
        pendingFeeds -= 1;
        setMode('eat', now);
        audioPlayer?.play();
      } else if (mode === 'happy' && pendingCelebrations > 0) {
        pendingCelebrations -= 1;
        setMode('happy', now);
      } else if (mode === 'walk') {
        setMode(Math.random() < SLEEP_CHANCE_AFTER_WALK ? 'sleep' : 'idle', now);
      } else if (mode === 'sleep' || mode === 'happy') {
        setMode('idle', now);
      } else {
        setMode('walk', now);
      }
    }

    lastTickAt = now;
    requestAnimationFrame(tick);
  }

  function triggerFeed() {
    if (mode === 'eat') {
      pendingFeeds = Math.min(pendingFeeds + 1, MAX_PENDING_FEEDS);
      return;
    }
    setMode('eat', performance.now());
    audioPlayer?.play();
  }

  function triggerHappy() {
    // Keep eating priority higher than happy so queued feeds never leak or get cut off
    if (mode === 'eat') return;
    setMode('happy', performance.now());
  }

  function triggerCelebration() {
    // Queue an extra happy bounce when leveling up during eat or happy
    if (mode === 'eat' || mode === 'happy') {
      pendingCelebrations = Math.min(pendingCelebrations + 1, 3);
      return;
    }
    setMode('happy', performance.now());
  }

  function notifyRubbing(durationMs = 450) {
    rubbingUntil = Math.max(rubbingUntil, performance.now() + durationMs);
  }

  window.addEventListener('resize', fitX);
  petEl.addEventListener('load', fitX);

  updateFacing();
  requestAnimationFrame(tick);

  return {
    triggerFeed,
    triggerHappy,
    triggerCelebration,
    notifyRubbing,
    getState: () => ({ mode, frame, pendingFeeds, pendingCelebrations, x, direction }),
  };
}
