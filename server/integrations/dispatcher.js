import { createFirebaseRtdbBridge } from './firebase-rtdb.adapter.js';
import { createWebhookDispatcher } from './webhook.adapter.js';

export function createIntegrationDispatcher({ config, fetchImpl = fetch }) {
  const firebase = createFirebaseRtdbBridge({
    databaseUrl: config.FIREBASE_DATABASE_URL,
    authToken: config.FIREBASE_AUTH_TOKEN,
    fetchImpl,
  });

  const webhook = createWebhookDispatcher({
    webhookUrl: config.WEBHOOK_URL,
    webhookSecret: config.WEBHOOK_SECRET,
    fetchImpl,
  });

  return {
    firebase,
    webhook,
    emitFeed(event) {
      firebase.mirrorFeed(event);
      webhook.dispatch('feed', event);
    },
    emitPet(payload) {
      firebase.mirrorPet(payload.createdAt);
      webhook.dispatch('pet', payload);
    },
    emitMealConfirmed(payload) {
      firebase.mirrorMealConfirmation({
        dayKey: payload.dayKey,
        mealId: payload.mealId,
        confirmedAt: payload.confirmedAt || Date.now(),
      });
      webhook.dispatch('meal_confirmed', payload);
    },
  };
}
