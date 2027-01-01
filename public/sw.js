self.addEventListener('push', (event) => {
  let payload = {
    title: '🍚 Avia，該吃飯囉！',
    body: '記得照顧自己，點進來回報吃飯狀態 💗',
    url: '/avia/',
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
      badge: '/obs/assets/idle_01.png',
      vibrate: [160, 80, 160],
      data: { url: payload.url || '/avia/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || '/avia/';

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
