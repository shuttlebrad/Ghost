// Used to call the slack ping service, iirc this was done to avoid circular deps a long time ago
const eventBus = require('../../../shared/event-bus');
const { SlackTestEvent } = require('../../../shared/events/slack-test-event');

/** @type {import('@tryghost/api-framework').Controller} */
const controller = {
  docName: 'slack',
  sendTest: {
    headers: {
      cacheInvalidate: false,
    },
    permissions: false,
    query() {
      eventBus.getInstance().emit(SlackTestEvent, {});
    },
  },
};

module.exports = controller;
