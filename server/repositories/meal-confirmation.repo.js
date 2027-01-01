export function confirmMeal(db, { dayKey, mealId, confirmedBy, now = Date.now() }) {
  db.prepare(`
    INSERT INTO meal_confirmations (day_key, meal_id, confirmed, confirmed_by, confirmed_at)
    VALUES (?, ?, 1, ?, ?)
    ON CONFLICT (day_key, meal_id) DO UPDATE SET
      confirmed = 1,
      confirmed_by = excluded.confirmed_by,
      confirmed_at = excluded.confirmed_at
  `).run(dayKey, mealId, confirmedBy ?? null, now);
}

export function getDayConfirmations(db, dayKey) {
  const rows = db
    .prepare(`
      SELECT meal_id AS mealId, confirmed_at AS confirmedAt
      FROM meal_confirmations
      WHERE day_key = ? AND confirmed = 1
    `)
    .all(dayKey);

  const map = {};
  for (const row of rows) {
    map[row.mealId] = {
      confirmed: true,
      confirmedAt: row.confirmedAt,
    };
  }
  return map;
}
