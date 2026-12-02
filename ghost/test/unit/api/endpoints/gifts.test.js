const assert = require('node:assert/strict');
const sinon = require('sinon');
const { initTestEventBus } = require('../../../utils/event-bus');
const giftsController = require('../../../../core/server/api/endpoints/gifts');
const {
  StartGiftDeliveryFlushEvent,
} = require('../../../../core/shared/events/start-gift-delivery-flush-event');
const {
  StartGiftReminderFlushEvent,
} = require('../../../../core/shared/events/start-gift-reminder-flush-event');

describe('Gifts controller', function () {
  afterEach(function () {
    sinon.restore();
  });

  describe('flushReminders', function () {
    it('emits a StartGiftReminderFlushEvent', function () {
      const bus = initTestEventBus();
      const emitStub = sinon.stub(bus, 'emit');

      const result = giftsController.flushReminders.query({});

      sinon.assert.calledOnceWithExactly(emitStub, StartGiftReminderFlushEvent, {});
      assert.equal(result, undefined);
    });
  });

  describe('flushDeliveries', function () {
    it('emits a StartGiftDeliveryFlushEvent', function () {
      const bus = initTestEventBus();
      const emitStub = sinon.stub(bus, 'emit');

      const result = giftsController.flushDeliveries.query({});

      sinon.assert.calledOnceWithExactly(emitStub, StartGiftDeliveryFlushEvent, {});
      assert.equal(result, undefined);
    });
  });
});
