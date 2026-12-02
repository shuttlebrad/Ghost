const domainEvents = require('@tryghost/domain-events');
const eventBus = require('../../../shared/event-bus');
const {
  StartGiftReminderFlushEvent,
} = require('../../../shared/events/start-gift-reminder-flush-event');
const {
  StartGiftDeliveryFlushEvent,
} = require('../../services/gifts/events/start-gift-delivery-flush-event');

/** @type {import('@tryghost/api-framework').Controller} */
const controller = {
  docName: 'gifts',

  flushReminders: {
    statusCode: 204,
    headers: {
      cacheInvalidate: false,
    },
    permissions: true,
    query() {
      eventBus.getInstance().emit(StartGiftReminderFlushEvent, {});
    },
  },

  flushDeliveries: {
    statusCode: 204,
    headers: {
      cacheInvalidate: false,
    },
    permissions: true,
    query() {
      domainEvents.dispatch(StartGiftDeliveryFlushEvent.create());
    },
  },
};

module.exports = controller;
