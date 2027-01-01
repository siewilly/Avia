export function createEventsRoutes({ eventBus }) {
  return {
    'GET /api/events/stream': (req, res, reqUrl) => {
      const channel = reqUrl.searchParams.get('channel') === 'obs' ? 'obs' : 'public';
      eventBus.addClient(req, res, channel);
    },
  };
}
