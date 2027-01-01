import { MAX_PETS_PER_DAY, PET_COOLDOWN_MS } from '../config/domain.config.js';
import { getTaipeiDayKey } from '../utils/time.js';
import { applyPetAffectionInTx } from './affection.repo.js';

function createHttpError(status, code, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  Object.assign(err, extra);
  return err;
}

function readPetUsage(db, scopeType, scopeKey, dayKey) {
  const row = db
    .prepare(`
      SELECT pet_count AS petCount, last_pet_at AS lastPetAt
      FROM pet_usage
      WHERE scope_type = ? AND scope_key = ? AND day_key = ?
    `)
    .get(scopeType, scopeKey, dayKey);
  return row || { petCount: 0, lastPetAt: 0 };
}

function upsertPetUsage(db, scopeType, scopeKey, dayKey, now) {
  db.prepare(`
    INSERT INTO pet_usage (scope_type, scope_key, day_key, pet_count, last_pet_at)
    VALUES (?, ?, ?, 1, ?)
    ON CONFLICT (scope_type, scope_key, day_key) DO UPDATE SET
      pet_count = pet_count + 1,
      last_pet_at = excluded.last_pet_at
  `).run(scopeType, scopeKey, dayKey, now);
}

export function getPetQuotaStatus(
  db,
  {
    userId,
    ipHash,
    now = Date.now(),
    maxPerDay = MAX_PETS_PER_DAY,
    maxPerDayByIp = 40,
    cooldownMs = PET_COOLDOWN_MS,
  }
) {
  const dayKey = getTaipeiDayKey(now);
  const userUsage = readPetUsage(db, 'user', String(userId), dayKey);
  const ipUsage = readPetUsage(db, 'ip', ipHash, dayKey);

  const userRemaining = Math.max(0, maxPerDay - userUsage.petCount);
  const ipRemaining = Math.max(0, maxPerDayByIp - ipUsage.petCount);
  const remaining = Math.min(userRemaining, ipRemaining);
  const used = Math.max(0, maxPerDay - remaining);

  const nextPetAt = userUsage.lastPetAt > 0 && remaining > 0 ? userUsage.lastPetAt + cooldownMs : null;
  const inCooldown = Boolean(nextPetAt && now < nextPetAt);

  let reason = null;
  if (remaining <= 0) reason = 'pet_quota_exhausted';
  else if (inCooldown) reason = 'pet_cooldown';

  return {
    serverNow: now,
    dayKey,
    maxPerDay,
    used,
    remaining,
    cooldownMs,
    nextPetAt,
    canPet: remaining > 0 && !inCooldown,
    reason,
  };
}

export function recordPetWithQuota(
  db,
  {
    userId,
    ipHash,
    now = Date.now(),
    maxPerDay = MAX_PETS_PER_DAY,
    maxPerDayByIp = 40,
    cooldownMs = PET_COOLDOWN_MS,
  }
) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const petQuota = getPetQuotaStatus(db, {
      userId,
      ipHash,
      now,
      maxPerDay,
      maxPerDayByIp,
      cooldownMs,
    });

    if (petQuota.reason === 'pet_quota_exhausted') {
      throw createHttpError(429, 'PET_QUOTA_EXHAUSTED', '今天的摸摸次數已經用完囉，明天再來！', { petQuota });
    }
    if (petQuota.reason === 'pet_cooldown') {
      throw createHttpError(429, 'PET_COOLDOWN', '摸摸冷卻中，稍等一下再摸 Avia 吧！', { petQuota });
    }

    upsertPetUsage(db, 'user', String(userId), petQuota.dayKey, now);
    upsertPetUsage(db, 'ip', ipHash, petQuota.dayKey, now);

    const result = db
      .prepare(`
        INSERT INTO pet_events (user_id, ip_hash, created_at)
        VALUES (?, ?, ?)
      `)
      .run(userId, ipHash, now);

    const affection = applyPetAffectionInTx(db, {
      userId,
      dayKey: petQuota.dayKey,
      now,
    });

    const updatedPetQuota = getPetQuotaStatus(db, {
      userId,
      ipHash,
      now,
      maxPerDay,
      maxPerDayByIp,
      cooldownMs,
    });

    db.exec('COMMIT');

    return {
      event: {
        id: Number(result.lastInsertRowid),
        createdAt: now,
      },
      petQuota: updatedPetQuota,
      affection,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback error if transaction already closed
    }
    throw err;
  }
}
