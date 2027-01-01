import { MEAL_BY_ID } from '../config/domain.config.js';

const MAX_NOTE_LENGTH = 60;

export function confirmMeal(db, { dayKey, mealId, note = '', confirmedBy, now = Date.now() }) {
  const cleanNote = String(note ?? '').trim().slice(0, MAX_NOTE_LENGTH);
  db.prepare(`
    INSERT INTO meal_confirmations (day_key, meal_id, confirmed, confirmed_by, confirmed_at, note)
    VALUES (?, ?, 1, ?, ?, ?)
    ON CONFLICT (day_key, meal_id) DO UPDATE SET
      confirmed = 1,
      confirmed_by = excluded.confirmed_by,
      confirmed_at = excluded.confirmed_at,
      note = excluded.note
  `).run(dayKey, mealId, confirmedBy ?? null, now, cleanNote);
}

export function getDayConfirmations(db, dayKey) {
  const rows = db
    .prepare(`
      SELECT meal_id AS mealId, confirmed_at AS confirmedAt, COALESCE(note, '') AS note
      FROM meal_confirmations
      WHERE day_key = ? AND confirmed = 1
    `)
    .all(dayKey);

  const map = {};
  for (const row of rows) {
    map[row.mealId] = {
      confirmed: true,
      confirmedAt: row.confirmedAt,
      note: row.note || '',
    };
  }
  return map;
}

export function getLatestDayFeedback(db, dayKey) {
  const row = db
    .prepare(`
      SELECT meal_id AS mealId, confirmed_at AS confirmedAt, COALESCE(note, '') AS note
      FROM meal_confirmations
      WHERE day_key = ? AND confirmed = 1
      ORDER BY confirmed_at DESC
      LIMIT 1
    `)
    .get(dayKey);

  if (!row) return null;
  const meal = MEAL_BY_ID.get(row.mealId);
  return {
    dayKey,
    mealId: row.mealId,
    mealLabel: meal?.label || row.mealId,
    confirmedAt: row.confirmedAt,
    note: row.note || '',
  };
}

export function resetDayConfirmations(db, { dayKey, mealId = null }) {
  if (mealId) {
    db.prepare('DELETE FROM meal_confirmations WHERE day_key = ? AND meal_id = ?').run(
      dayKey,
      mealId
    );
    db.prepare('DELETE FROM meal_reminder_logs WHERE day_key = ? AND meal_id = ?').run(
      dayKey,
      mealId
    );
  } else {
    db.prepare('DELETE FROM meal_confirmations WHERE day_key = ?').run(dayKey);
    db.prepare('DELETE FROM meal_reminder_logs WHERE day_key = ?').run(dayKey);
  }
}
