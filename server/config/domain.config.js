export const TAIPEI_TIME_ZONE = 'Asia/Taipei';

export const MEALS = [
  { id: 'breakfast', start: 8, end: 10, label: '早餐', rangeLabel: '08:00–10:00' },
  { id: 'lunch', start: 12, end: 13, label: '午餐', rangeLabel: '12:00–13:00' },
  { id: 'dinner', start: 17, end: 19, label: '晚餐', rangeLabel: '17:00–19:00' },
];

export const MEAL_BY_ID = new Map(MEALS.map((meal) => [meal.id, meal]));

export const FOODS = [
  { id: '日常飼料', emoji: '🥣', label: '日常飼料' },
  { id: '胡蘿蔔', emoji: '🥕', label: '胡蘿蔔' },
  { id: '小點心', emoji: '🍓', label: '小點心' },
];

export const ALLOWED_FOOD_IDS = new Set(FOODS.map((food) => food.id));

export const DEFAULT_NICKNAME = '路過的鼠兔飼養員';
export const MAX_NICKNAME_LENGTH = 20;
export const MAX_MESSAGE_LENGTH = 100;
export const MAX_FEEDS_PER_MEAL = 3;
export const FEED_COOLDOWN_MS = 180000;
export const MAX_PETS_PER_DAY = 20;
export const PET_COOLDOWN_MS = 10000;
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;
export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 72;
export const RECENT_FEED_LIMIT = 20;
