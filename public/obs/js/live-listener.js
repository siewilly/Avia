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
  });

  return () => {
    closeSse();
    mealReminder.stop();
  };
}
