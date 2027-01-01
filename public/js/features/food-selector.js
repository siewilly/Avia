import { FOODS } from '../config/foods.config.js';
import { $, escapeHtml } from '../core/dom.js';

export function initFoodSelector() {
  const container = $('foodList');
  let selectedFood = FOODS[0]?.id || '日常飼料';
  let favoriteFoodId = null;

  function render() {
    if (!container || !FOODS.length) return;
    container.innerHTML = FOODS.map((food) => {
      const selectedClass = food.id === selectedFood ? ' selected' : '';
      const favTag = food.id === favoriteFoodId ? '<span class="fav-tag">💗 今日最愛</span>' : '';
      return `<div class="food${selectedClass}" data-food="${escapeHtml(food.id)}">${favTag}<b>${escapeHtml(food.emoji)}</b><small>${escapeHtml(food.label)}</small></div>`;
    }).join('');

    container.querySelectorAll('.food').forEach((el) => {
      el.addEventListener('click', () => {
        selectedFood = el.dataset.food;
        container.querySelectorAll('.food').forEach((item) => {
          item.classList.toggle('selected', item === el);
        });
      });
    });
  }

  function setFavoriteFood(nextFoodId) {
    if (nextFoodId === favoriteFoodId) return;
    favoriteFoodId = nextFoodId || null;
    render();
  }

  render();

  return {
    getSelectedFood: () => selectedFood,
    setFavoriteFood,
  };
}
