import crypto from 'node:crypto';

/**
 * Optional outgoing webhook dispatcher for connecting external bots or services.
 */
export function createWebhookDispatcher({ webhookUrl = '', webhookSecret = '', fetchImpl = fetch } = {}) {
  const url = String(webhookUrl || '').trim();
  const enabled = Boolean(url);

  async function dispatch(eventName, data) {
    if (!enabled) return;
    const body = JSON.stringify({
      event: eventName,
      timestamp: Date.now(),
      data,
    });
    const headers = { 'Content-Type': 'application/json' };
    if (webhookSecret) {
      const sig = crypto.createHmac('sha256', webhookSecret).update(body).digest('hex');
      headers['X-Avia-Signature'] = `sha256=${sig}`;
    }

    try {
      const res = await fetchImpl(url, { method: 'POST', headers, body });
      if (!res.ok) {
        console.warn(`Webhook delivery failed (${eventName}): HTTP ${res.status}`);
      }
    } catch (err) {
      console.warn(`Webhook delivery error (${eventName}):`, err.message);
    }
  }

  return { enabled, dispatch };
}
