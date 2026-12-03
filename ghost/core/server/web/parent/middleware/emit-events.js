const INVALIDATE_ALL = '/*';

// Emit the site.changed event, a special event used for cache invalidation and webhooks
const eventBus = require('../../../../shared/event-bus');
const { SiteChangedEvent } = require('../../../../shared/events/site-changed-event');

/**
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
module.exports = function emitEvents(req, res, next) {
  res.on('finish', function triggerEvents() {
    if (res.get('X-Cache-Invalidate') === INVALIDATE_ALL) {
      eventBus.getInstance().emit(SiteChangedEvent, {});
    }

    res.removeListener('finish', triggerEvents);
  });
  next();
};
