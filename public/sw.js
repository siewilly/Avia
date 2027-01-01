self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: '🍚 Avia 通知',
    body: '點進來看看最新消息 💗',
    url: '/',
  };

  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/obs/assets/happy_01.png',
      badge: '/obs/assets/happy_01.png',
      vibrate: [160, 80, 160],
      tag: payload.tag || 'avia-notify',
      renotify: true,
      data: { url: payload.url || '/' },
    })
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        let sub = event.newSubscription;
        if (!sub) {
          let options = event.oldSubscription?.options;
          if (!options?.applicationServerKey) {
            const keyRes = await fetch('/api/push/vapid-public-key');
            const { publicKey } = await keyRes.json();
            if (!publicKey) return;
            const padding = '='.repeat((4 - (publicKey.length % 4)) % 4);
            const base64 = (publicKey + padding).replace(/-/g, '+').replace(/_/g, '/');
            const raw = atob(base64);
            const key = new Uint8Array(raw.length);
            for (let i = 0; i < raw.length; i += 1) key[i] = raw.charCodeAt(i);
            options = { userVisibleOnly: true, applicationServerKey: key };
          }
          sub = await self.registration.pushManager.subscribe(options);
        }
        await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subscription: sub.toJSON(), deviceLabel: 'SW resubscribe' }),
        });
      } catch {
        // Ignore background resubscribe failure
      }
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes(targetUrl) && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
