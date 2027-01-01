/**
 * Optional mirror adapter for the original Firebase Realtime Database schema
 * using standard REST calls (zero external npm dependencies).
 */
export function createFirebaseRtdbBridge({ databaseUrl = '', authToken = '', fetchImpl = fetch } = {}) {
  const baseUrl = String(databaseUrl || '').trim().replace(/\/+$/, '');
  const enabled = Boolean(baseUrl);

  function buildUrl(dbPath) {
    const cleanPath = dbPath.replace(/^\/+/, '');
    const suffix = authToken ? `?auth=${encodeURIComponent(authToken)}` : '';
    return `${baseUrl}/${cleanPath}.json${suffix}`;
  }

  async function send(method, dbPath, payload) {
    if (!enabled) return;
    try {
      const res = await fetchImpl(buildUrl(dbPath), {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        console.warn(`Firebase RTDB mirror failed (${method} ${dbPath}): HTTP ${res.status}`);
      }
    } catch (err) {
      console.warn(`Firebase RTDB mirror error (${method} ${dbPath}):`, err.message);
    }
  }

  return {
    enabled,
    mirrorFeed(event) {
      return send('POST', 'feedEvents/server', {
        uid: 'server',
        food: event.food,
        nickname: event.nickname,
        message: event.message,
        meal: event.meal,
        mealLabel: event.mealLabel,
        createdAt: event.createdAt,
      });
    },
    mirrorPet(createdAt) {
      return send('PUT', 'petEvents/server', createdAt);
    },
    mirrorMealConfirmation({ dayKey, mealId, confirmedAt }) {
      return send('PUT', `mealConfirmations/${dayKey}/${mealId}`, {
        confirmed: true,
        confirmedAt,
      });
    },
  };
}
