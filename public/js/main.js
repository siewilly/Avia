import { initAnalytics } from './core/analytics.js';
import { connectSse } from './core/sse-client.js';
import { initAdminAuth } from './features/admin-auth.js';
import { createAdminConfirmations } from './features/admin-confirmations.js';
import { createAffectionCard } from './features/affection-card.js';
import { initFeedForm } from './features/feed-form.js';
import { createFeedList } from './features/feed-list.js';
import { initFoodSelector } from './features/food-selector.js';
import { createLeaderboard } from './features/leaderboard.js';
import { renderMealSchedule } from './features/meal-schedule.js';
import { initPetAction } from './features/pet-action.js';
import { createQuotaBanner } from './features/quota-banner.js';
import { initUserAuth } from './features/user-auth.js';
import { fetchLeaderboard } from './services/affection.service.js';
import { fetchRecentFeeds } from './services/feed.service.js';

initAnalytics();
const foodSelector = initFoodSelector();
renderMealSchedule();

const affectionCard = createAffectionCard();
const leaderboard = createLeaderboard();
const quotaBanner = createQuotaBanner({
  onQuotaSync: (data) => {
    if (data.favoriteFoodId) {
      foodSelector.setFavoriteFood(data.favoriteFoodId);
    }
    if (data.authenticated && data.affection) {
      affectionCard.render(data.affection);
    } else {
      affectionCard.clear();
    }
  },
});
const feedList = createFeedList();
const adminConfirmations = createAdminConfirmations();

initFeedForm({
  getSelectedFood: foodSelector.getSelectedFood,
  quotaBanner,
  affectionCard,
  onFeedSuccess: (event) => feedList.prependEntry(event),
});
initPetAction({ quotaBanner, affectionCard });

const userAuth = initUserAuth({
  onAuthChange: (user) => {
    quotaBanner.setAuthenticated(Boolean(user));
    if (user) {
      quotaBanner.syncFromServer();
    } else {
      affectionCard.clear();
    }
  },
});

const adminAuth = initAdminAuth({
  onAuthChange: (isAdmin) => {
    feedList.syncToAdmin(isAdmin);
    if (isAdmin) {
      adminConfirmations.start();
    } else {
      adminConfirmations.stop();
    }
  },
});

async function loadInitialFeeds() {
  try {
    const entries = await fetchRecentFeeds();
    feedList.setEntries(entries);
  } catch (err) {
    feedList.renderError(err.message);
  }
}

async function loadInitialLeaderboard() {
  try {
    const entries = await fetchLeaderboard();
    leaderboard.setEntries(entries);
  } catch (err) {
    console.warn('Leaderboard load failed:', err);
  }
}

loadInitialFeeds();
loadInitialLeaderboard();
quotaBanner.syncFromServer();
userAuth.restoreSession();
adminAuth.restoreSession();

connectSse('public', {
  feed: (event) => feedList.prependEntry(event),
  leaderboard: (payload) => {
    if (Array.isArray(payload?.entries)) {
      leaderboard.setEntries(payload.entries);
    }
  },
  meal_confirmed: (payload) => {
    if (payload?.confirmations) {
      adminConfirmations.applyConfirmations(payload.confirmations);
    }
  },
});
