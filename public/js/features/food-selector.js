import { FOODS } from '../config/foods.config.js';
import { $, escapeHtml } from '../core/dom.js';

export function initFoodSelector() {
  const container = $('foodList');
  let selectedFood = FOODS[0]?.id || '日常飼料';

  if (container && FOODS.length) {
    container.innerHTML = FOODS.map((food, index) => {
      const selectedClass = index === 0 ? ' selected' : '';
      return `<div class="food${selectedClass}" data-food="${escapeHtml(food.id)}"><b>${escapeHtml(food.emoji)}</b><small>${escapeHtml(food.label)}</small></div>`;
    }).join('');
  }

  const items = container ? container.querySelectorAll('.food') : [];
  items.forEach((el) => {
    el.addEventListener('click', () => {
      selectedFood = el.dataset.food;
      items.forEach((item) => {
        item.classList.toggle('selected', item === el);
      });
    });
  });

  return {
    getSelectedFood: () => selectedFood,
  };
}
