const eventBus = require('../../../shared/event-bus');
const service = require('./service');

const originalInit = service.init;
service.init = function init(options = {}) {
  return originalInit.call(this, {
    eventBus: options.eventBus ?? eventBus.getInstance(),
    ...options,
  });
};

module.exports = service;
