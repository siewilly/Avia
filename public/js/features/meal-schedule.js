import { MEALS } from '../config/meals.config.js';
import { $, escapeHtml } from '../core/dom.js';

export function renderMealSchedule() {
  const container = $('mealSchedule');
  if (!container) return;
  container.innerHTML = MEALS.map(
    (meal) => `<div class="meal"><b>${escapeHtml(meal.label)}</b><span>${escapeHtml(meal.rangeLabel)}</span></div>`
  ).join('');
}
