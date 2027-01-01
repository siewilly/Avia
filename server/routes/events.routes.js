export function createEventsRoutes({ eventBus }) {
  return {
    'GET /api/events/stream': (req, res, reqUrl) => {
      const requested = reqUrl.searchParams.get('channel');
      const channel = requested === 'obs' || requested === 'desktop' ? requested : 'public';
      eventBus.addClient(req, res, channel);
    },
  };
}
