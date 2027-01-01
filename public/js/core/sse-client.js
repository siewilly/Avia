import { RUNTIME_CONFIG } from '../config/runtime.config.js';

export function connectSse(channel, handlers = {}) {
  const safeChannel = channel === 'obs' ? 'obs' : 'public';
  const base = String(RUNTIME_CONFIG.API_BASE_URL || '').trim().replace(/\/+$/, '');
  const streamUrl = `${base}/api/events/stream?channel=${encodeURIComponent(safeChannel)}`;
  const source = new EventSource(streamUrl, base ? { withCredentials: true } : undefined);

  for (const [eventName, callback] of Object.entries(handlers)) {
    if (typeof callback !== 'function') continue;
    source.addEventListener(eventName, (event) => {
      try {
        const payload = JSON.parse(event.data);
        callback(payload);
      } catch (err) {
        console.warn(`Failed to parse SSE event "${eventName}":`, err);
      }
    });
  }

  return () => {
    source.close();
  };
}
