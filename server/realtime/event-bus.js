export function createEventBus({ heartbeatMs = 25000 } = {}) {
  const clients = new Set();

  const heartbeatTimer = setInterval(() => {
    for (const client of clients) {
      try {
        client.res.write(': ping\n\n');
      } catch {
        clients.delete(client);
      }
    }
  }, heartbeatMs);
  if (typeof heartbeatTimer.unref === 'function') {
    heartbeatTimer.unref();
  }

  function addClient(req, res, channel) {
    const safeChannel = channel === 'obs' || channel === 'desktop' ? channel : 'public';
    req.socket?.setNoDelay?.(true);
    res.socket?.setNoDelay?.(true);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();
    // Pad with SSE comment so Cloudflare / reverse proxies flush small frames immediately
    res.write(`:${' '.repeat(2048)}\n\n`);
    res.write(`event: connected\ndata: ${JSON.stringify({ channel: safeChannel })}\n\n`);

    const client = { res, channel: safeChannel };
    clients.add(client);

    const cleanup = () => {
      clients.delete(client);
    };
    req.on('close', cleanup);
    res.on('close', cleanup);
    res.on('error', cleanup);
  }

  function broadcast(channels, eventName, payload) {
    const channelSet = new Set(Array.isArray(channels) ? channels : [channels]);
    const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n:${' '.repeat(2048)}\n\n`;
    for (const client of clients) {
      if (!channelSet.has(client.channel)) continue;
      try {
        client.res.write(frame);
      } catch {
        clients.delete(client);
      }
    }
  }

  function closeAll() {
    clearInterval(heartbeatTimer);
    for (const client of clients) {
      try {
        client.res.end();
      } catch {
        // Ignore close errors
      }
    }
    clients.clear();
  }

  return {
    addClient,
    broadcast,
    closeAll,
    clientCount: (channel) => {
      if (!channel) return clients.size;
      let count = 0;
      for (const client of clients) {
        if (client.channel === channel) count += 1;
      }
      return count;
    },
  };
}
