const { createMilestonesService } = require('./service');

module.exports = createMilestonesService({
  getEventBus: () => require('../../../shared/event-bus').getInstance(),
});
