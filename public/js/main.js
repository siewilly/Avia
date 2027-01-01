import { initAnalytics } from './core/analytics.js';
import { connectSse } from './core/sse-client.js';
import { initAdminAuth } from './features/admin-auth.js';
import { createAdminConfirmations } from './features/admin-confirmations.js';
import { initFeedForm } from './features/feed-form.js';
import { createFeedList } from './features/feed-list.js';
import { initFoodSelector } from './features/food-selector.js';
import { renderMealSchedule } from './features/meal-schedule.js';
import { initPetAction } from './features/pet-action.js';
import { createQuotaBanner } from './features/quota-banner.js';
import { initUserAuth } from './features/user-auth.js';
import { fetchRecentFeeds } from './services/feed.service.js';

initAnalytics();
const { getSelectedFood } = initFoodSelector();
renderMealSchedule();

const quotaBanner = createQuotaBanner();
const feedList = createFeedList();
const adminConfirmations = createAdminConfirmations();

initFeedForm({
  getSelectedFood,
  quotaBanner,
  onFeedSuccess: (event) => feedList.prependEntry(event),
});
initPetAction({ quotaBanner });

const userAuth = initUserAuth({
  onAuthChange: (user) => {
    quotaBanner.setAuthenticated(Boolean(user));
    if (user) {
      quotaBanner.syncFromServer();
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

loadInitialFeeds();
quotaBanner.syncFromServer();
userAuth.restoreSession();
adminAuth.restoreSession();

connectSse('public', {
  feed: (event) => feedList.prependEntry(event),
  meal_confirmed: (payload) => {
    if (payload?.confirmations) {
      adminConfirmations.applyConfirmations(payload.confirmations);
    }
  },
});
