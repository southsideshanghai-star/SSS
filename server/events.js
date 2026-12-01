// Server-Sent Events: открытые вкладки получают сигнал «календарь изменился» и сразу обновляются.

export function createHub() {
  const clients = new Set();

  const ping = setInterval(() => {
    for (const c of clients) c.res.write(': ping\n\n');
  }, 25_000);
  ping.unref();

  return {
    add(req, res, userId) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write('retry: 3000\n\n');
      const client = { res, userId };
      clients.add(client);
      req.on('close', () => clients.delete(client));
    },
    broadcast(event, data) {
      const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
      for (const c of clients) c.res.write(payload);
    },
    get size() {
      return clients.size;
    },
    close() {
      clearInterval(ping);
      for (const c of clients) c.res.end();
      clients.clear();
    },
  };
}
