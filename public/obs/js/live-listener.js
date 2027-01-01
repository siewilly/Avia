import { connectSse } from '../../js/core/sse-client.js';
import { createMealReminder } from './meal-reminder.js';

export function startObsLiveListener({ animator, reminderEl }) {
  const mealReminder = createMealReminder({ reminderEl });
  mealReminder.start();

  const closeSse = connectSse('obs', {
    feed: () => animator.triggerFeed(),
    pet: () => animator.triggerHappy(),
    level_up: () => animator.triggerCelebration(),
    meal_confirmed: (payload) => {
      if (payload?.confirmations) {
        mealReminder.applyConfirmations(payload.dayKey, payload.confirmations);
      }
    },
    meal_reminder: (payload) => {
      const text = payload?.body
        ? `${payload.title || '🍚 Avia，該吃飯囉！'} ${payload.body}`
        : payload?.title || '🍚 Avia，該吃飯囉！';
      mealReminder.showExternalReminder(text);
    },
    admin_broadcast: (payload) => {
      animator.triggerHappy();
      const who = payload?.adminNickname || 'Avia';
      mealReminder.showExternalReminder(`📣 ${who} 廣播：${payload?.message || ''}`);
    },
  });

  return () => {
    closeSse();
    mealReminder.stop();
  };
}
