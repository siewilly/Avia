import { MEALS, TAIPEI_TIME_ZONE } from '../config/domain.config.js';

const taipeiFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TAIPEI_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

export function getTaipeiParts(epochMs = Date.now()) {
  const parts = taipeiFormatter.formatToParts(new Date(epochMs));
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  const rawHour = Number(map.hour);
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: rawHour === 24 ? 0 : rawHour,
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

export function getTaipeiDayKey(epochMs = Date.now()) {
  const { year, month, day } = getTaipeiParts(epochMs);
  return `${year}-${month}-${day}`;
}

export function getActiveMeal(epochMs = Date.now()) {
  const { hour, minute } = getTaipeiParts(epochMs);
  const hourFloat = hour + minute / 60;
  return MEALS.find((meal) => hourFloat >= meal.start && hourFloat < meal.end) || null;
}

export function formatTaipeiDateTime(epochMs) {
  if (typeof epochMs !== 'number' || !Number.isFinite(epochMs)) return '';
  const { year, month, day, hour, minute } = getTaipeiParts(epochMs);
  return `${year}-${month}-${day} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
