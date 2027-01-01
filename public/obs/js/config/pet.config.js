export const AUDIO_SRC = 'assets/feed-notification.wav';

export const FRAME_COUNTS = {
  walk: 6,
  idle: 6,
  sleep: 6,
  eat: 8,
  happy: 9,
};

export const FRAME_INTERVAL_MS = {
  walk: 120,
  idle: 260,
  sleep: 520,
  eat: 360,
  happy: 160,
};

export const STATE_DURATION_MS = {
  walk: [4500, 8500],
  idle: [2200, 4800],
  sleep: [14000, 22000],
  eat: 2880,
  happy: 1440,
};

export const WALK_SPEED_PX_PER_SEC = 65;
export const SLEEP_CHANCE_AFTER_WALK = 0.28;
export const MAX_PENDING_FEEDS = 5;

export const OBS_TIMING = {
  REMINDER_CHECK_MS: 10000,
  REMINDER_COOLDOWN_MS: 900000, // 15 minutes
  REMINDER_LOCAL_GAP_MS: 30000,
  REMINDER_VISIBLE_MS: 12000,
};

export const PETTING_GESTURE = {
  REQUIRED_DISTANCE_PX: 320,
  MAX_STEP_PX: 45,
  HITBOX_PADDING_PX: 16,
  ACTIVE_HITBOX_PADDING_PX: 36,
  HEART_INTERVAL_PX: 48,
  IDLE_DECAY_DELAY_MS: 900,
  DECAY_PER_SEC: 0.85,
  COMPLETE_COOLDOWN_MS: 1100,
  TAP_NUDGE_PROGRESS: 0.12,
};
