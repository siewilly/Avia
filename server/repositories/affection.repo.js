import { AFFECTION_LEVELS, AFFECTION_RULES } from '../config/affection.config.js';
import { FOODS } from '../config/domain.config.js';

const MS_PER_DAY = 86400000;

function dayKeyToUtcMs(dayKey) {
  const [y, m, d] = String(dayKey).split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function getPreviousDayKey(dayKey) {
  const dt = new Date(dayKeyToUtcMs(dayKey) - MS_PER_DAY);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDailyFavoriteFoodId(dayKey) {
  const dayIndex = Math.floor(dayKeyToUtcMs(dayKey) / MS_PER_DAY);
  const idx = ((dayIndex % FOODS.length) + FOODS.length) % FOODS.length;
  return FOODS[idx].id;
}

export function resolveLevelInfo(totalPoints = 0) {
  const points = Number(totalPoints) || 0;
  let current = AFFECTION_LEVELS[0];
  let next = AFFECTION_LEVELS[1] || null;

  for (let i = 0; i < AFFECTION_LEVELS.length; i += 1) {
    if (points >= AFFECTION_LEVELS[i].minPoints) {
      current = AFFECTION_LEVELS[i];
      next = AFFECTION_LEVELS[i + 1] || null;
    } else {
      break;
    }
  }

  if (!next) {
    return {
      level: current.level,
      icon: current.icon,
      title: current.title,
      currentMinPoints: current.minPoints,
      nextLevelPoints: null,
      nextLevelTitle: null,
      progressPercent: 100,
      isMaxLevel: true,
    };
  }

  const span = Math.max(1, next.minPoints - current.minPoints);
  const progressed = Math.max(0, points - current.minPoints);
  const progressPercent = Math.min(100, Math.round((progressed / span) * 100));

  return {
    level: current.level,
    icon: current.icon,
    title: current.title,
    currentMinPoints: current.minPoints,
    nextLevelPoints: next.minPoints,
    nextLevelTitle: next.title,
    progressPercent,
    isMaxLevel: false,
  };
}

function readRow(db, userId) {
  return db
    .prepare(`
      SELECT
        user_id AS userId,
        total_points AS totalPoints,
        level,
        streak_days AS streakDays,
        last_feed_day AS lastFeedDay,
        daily_day_key AS dailyDayKey,
        daily_points AS dailyPoints,
        daily_pet_points AS dailyPetPoints,
        updated_at AS updatedAt
      FROM user_affection
      WHERE user_id = ?
    `)
    .get(userId);
}

function buildStatus(row, dayKey) {
  const totalPoints = row ? row.totalPoints : 0;
  const levelInfo = resolveLevelInfo(totalPoints);
  const sameDay = Boolean(row && row.dailyDayKey === dayKey);
  const dailyPoints = sameDay ? row.dailyPoints : 0;
  const dailyPetPoints = sameDay ? row.dailyPetPoints : 0;

  const prevDayKey = getPreviousDayKey(dayKey);
  const isStreakActive = Boolean(
    row && (row.lastFeedDay === dayKey || row.lastFeedDay === prevDayKey)
  );
  const streakDays = isStreakActive ? row.streakDays : 0;

  return {
    totalPoints,
    ...levelInfo,
    streakDays,
    lastFeedDay: row?.lastFeedDay || null,
    dailyPoints,
    dailyMaxPoints: AFFECTION_RULES.DAILY_MAX_POINTS,
    dailyPetPoints,
    dailyMaxPetPoints: AFFECTION_RULES.DAILY_MAX_PET_POINTS,
    dailyCapReached: dailyPoints >= AFFECTION_RULES.DAILY_MAX_POINTS,
    petCapReached: dailyPetPoints >= AFFECTION_RULES.DAILY_MAX_PET_POINTS,
    favoriteFoodId: getDailyFavoriteFoodId(dayKey),
  };
}

export function getUserAffectionStatus(db, { userId, dayKey }) {
  const row = readRow(db, userId);
  return buildStatus(row, dayKey);
}

export function applyFeedAffectionInTx(db, { userId, dayKey, food, hasMessage, now }) {
  const row = readRow(db, userId);
  const prevTotal = row ? row.totalPoints : 0;
  const prevLevel = row ? resolveLevelInfo(prevTotal).level : 1;
  const sameDay = Boolean(row && row.dailyDayKey === dayKey);
  const dailyPoints = sameDay ? row.dailyPoints : 0;
  const dailyPetPoints = sameDay ? row.dailyPetPoints : 0;

  const prevDayKey = getPreviousDayKey(dayKey);
  const isFirstFeedToday = !row || row.lastFeedDay !== dayKey;
  const newStreak = isFirstFeedToday
    ? row && row.lastFeedDay === prevDayKey
      ? row.streakDays + 1
      : 1
    : row.streakDays;

  let streakBonus = 0;
  if (isFirstFeedToday) {
    if (newStreak >= AFFECTION_RULES.STREAK_TIER2_DAYS) {
      streakBonus = AFFECTION_RULES.STREAK_TIER2_BONUS;
    } else if (newStreak >= AFFECTION_RULES.STREAK_TIER1_DAYS) {
      streakBonus = AFFECTION_RULES.STREAK_TIER1_BONUS;
    }
  }

  const favoriteFoodId = getDailyFavoriteFoodId(dayKey);
  const isFavoriteFood = food === favoriteFoodId;
  const rawGain =
    (isFirstFeedToday ? AFFECTION_RULES.DAILY_FIRST_FEED_BONUS : 0) +
    AFFECTION_RULES.FEED_BASE_POINTS +
    (isFavoriteFood ? AFFECTION_RULES.FAVORITE_FOOD_BONUS : 0) +
    (hasMessage ? AFFECTION_RULES.MESSAGE_BONUS : 0) +
    streakBonus;

  const remainingDaily = Math.max(0, AFFECTION_RULES.DAILY_MAX_POINTS - dailyPoints);
  const gainedPoints = Math.min(rawGain, remainingDaily);

  const newTotal = prevTotal + gainedPoints;
  const newDailyPoints = dailyPoints + gainedPoints;
  const newLevelInfo = resolveLevelInfo(newTotal);
  const updatedAt = !row || gainedPoints > 0 ? now : row.updatedAt;

  db.prepare(`
    INSERT INTO user_affection (
      user_id, total_points, level, streak_days, last_feed_day,
      daily_day_key, daily_points, daily_pet_points, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id) DO UPDATE SET
      total_points = excluded.total_points,
      level = excluded.level,
      streak_days = excluded.streak_days,
      last_feed_day = excluded.last_feed_day,
      daily_day_key = excluded.daily_day_key,
      daily_points = excluded.daily_points,
      daily_pet_points = excluded.daily_pet_points,
      updated_at = excluded.updated_at
  `).run(
    userId,
    newTotal,
    newLevelInfo.level,
    newStreak,
    dayKey,
    dayKey,
    newDailyPoints,
    dailyPetPoints,
    updatedAt
  );

  const status = buildStatus(
    {
      totalPoints: newTotal,
      level: newLevelInfo.level,
      streakDays: newStreak,
      lastFeedDay: dayKey,
      dailyDayKey: dayKey,
      dailyPoints: newDailyPoints,
      dailyPetPoints,
    },
    dayKey
  );

  return {
    gainedPoints,
    isFavoriteFood,
    isFirstFeedToday,
    streakBonus,
    dailyCapReached: status.dailyCapReached,
    leveledUp: newLevelInfo.level > prevLevel,
    previousLevel: prevLevel,
    status,
  };
}

export function applyPetAffectionInTx(db, { userId, dayKey, now }) {
  const row = readRow(db, userId);
  const prevTotal = row ? row.totalPoints : 0;
  const prevLevel = row ? resolveLevelInfo(prevTotal).level : 1;
  const sameDay = Boolean(row && row.dailyDayKey === dayKey);
  const dailyPoints = sameDay ? row.dailyPoints : 0;
  const dailyPetPoints = sameDay ? row.dailyPetPoints : 0;

  const remainingPetDaily = Math.max(0, AFFECTION_RULES.DAILY_MAX_PET_POINTS - dailyPetPoints);
  const remainingDaily = Math.max(0, AFFECTION_RULES.DAILY_MAX_POINTS - dailyPoints);
  const gainedPoints = Math.min(AFFECTION_RULES.PET_POINTS, remainingPetDaily, remainingDaily);

  const newTotal = prevTotal + gainedPoints;
  const newDailyPoints = dailyPoints + gainedPoints;
  const newDailyPetPoints = dailyPetPoints + gainedPoints;
  const newLevelInfo = resolveLevelInfo(newTotal);
  const updatedAt = !row || gainedPoints > 0 ? now : row.updatedAt;

  db.prepare(`
    INSERT INTO user_affection (
      user_id, total_points, level, streak_days, last_feed_day,
      daily_day_key, daily_points, daily_pet_points, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (user_id) DO UPDATE SET
      total_points = excluded.total_points,
      level = excluded.level,
      streak_days = excluded.streak_days,
      last_feed_day = excluded.last_feed_day,
      daily_day_key = excluded.daily_day_key,
      daily_points = excluded.daily_points,
      daily_pet_points = excluded.daily_pet_points,
      updated_at = excluded.updated_at
  `).run(
    userId,
    newTotal,
    newLevelInfo.level,
    row ? row.streakDays : 0,
    row ? row.lastFeedDay : null,
    dayKey,
    newDailyPoints,
    newDailyPetPoints,
    updatedAt
  );

  const status = buildStatus(
    {
      totalPoints: newTotal,
      level: newLevelInfo.level,
      streakDays: row ? row.streakDays : 0,
      lastFeedDay: row ? row.lastFeedDay : null,
      dailyDayKey: dayKey,
      dailyPoints: newDailyPoints,
      dailyPetPoints: newDailyPetPoints,
    },
    dayKey
  );

  return {
    gainedPoints,
    dailyCapReached: status.dailyCapReached,
    petCapReached: status.petCapReached,
    leveledUp: newLevelInfo.level > prevLevel,
    previousLevel: prevLevel,
    status,
  };
}

export function getAffectionLeaderboard(db, limit = AFFECTION_RULES.LEADERBOARD_LIMIT) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || AFFECTION_RULES.LEADERBOARD_LIMIT, 20));
  const rows = db
    .prepare(`
      SELECT u.nickname, ua.total_points AS totalPoints
      FROM user_affection ua
      JOIN users u ON u.id = ua.user_id
      WHERE ua.total_points > 0
      ORDER BY ua.total_points DESC, ua.updated_at ASC
      LIMIT ?
    `)
    .all(safeLimit);

  return rows.map((row, index) => {
    const levelInfo = resolveLevelInfo(row.totalPoints);
    return {
      rank: index + 1,
      nickname: row.nickname,
      totalPoints: row.totalPoints,
      level: levelInfo.level,
      icon: levelInfo.icon,
      title: levelInfo.title,
    };
  });
}

export function getAllUsersAffection(db, dayKey, now = Date.now()) {
  const prevDayKey = getPreviousDayKey(dayKey);
  const rows = db
    .prepare(`
      SELECT
        u.id,
        u.username,
        u.nickname,
        u.is_admin AS isAdmin,
        COALESCE(u.banned_until, 0) AS bannedUntil,
        COALESCE(u.ban_reason, '') AS banReason,
        COALESCE(u.ban_count, 0) AS banCount,
        COALESCE(u.is_permanently_banned, 0) AS isPermanentlyBanned,
        COALESCE(ua.total_points, 0) AS totalPoints,
        COALESCE(ua.streak_days, 0) AS streakDays,
        ua.last_feed_day AS lastFeedDay,
        ua.daily_day_key AS dailyDayKey,
        COALESCE(ua.daily_points, 0) AS dailyPoints,
        ua.updated_at AS updatedAt
      FROM users u
      LEFT JOIN user_affection ua ON ua.user_id = u.id
      ORDER BY totalPoints DESC, COALESCE(ua.updated_at, u.created_at) ASC, u.id ASC
    `)
    .all();

  return rows.map((row, index) => {
    const levelInfo = resolveLevelInfo(row.totalPoints);
    const sameDay = Boolean(row.dailyDayKey && row.dailyDayKey === dayKey);
    const isStreakActive = Boolean(
      row.lastFeedDay && (row.lastFeedDay === dayKey || row.lastFeedDay === prevDayKey)
    );
    const bannedUntil = Number(row.bannedUntil || 0);
    const isPermanentlyBanned = Boolean(row.isPermanentlyBanned);
    return {
      rank: index + 1,
      id: row.id,
      username: row.username,
      nickname: row.nickname,
      isAdmin: Boolean(row.isAdmin),
      bannedUntil,
      banReason: row.banReason || '',
      banCount: Number(row.banCount || 0),
      isPermanentlyBanned,
      isBanned: isPermanentlyBanned || bannedUntil > now,
      totalPoints: Number(row.totalPoints || 0),
      dailyPoints: sameDay ? Number(row.dailyPoints || 0) : 0,
      streakDays: isStreakActive ? Number(row.streakDays || 0) : 0,
      level: levelInfo.level,
      icon: levelInfo.icon,
      title: levelInfo.title,
      updatedAt: row.updatedAt || null,
    };
  });
}
