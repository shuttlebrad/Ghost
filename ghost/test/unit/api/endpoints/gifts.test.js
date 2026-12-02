const assert = require('node:assert/strict');
const sinon = require('sinon');
const domainEvents = require('@tryghost/domain-events');
const { initTestEventBus } = require('../../../utils/event-bus');
const giftsController = require('../../../../core/server/api/endpoints/gifts');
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
    it('dispatches a delivery flush event', function () {
      const dispatch = sinon.stub(domainEvents, 'dispatch');

      const result = giftsController.flushDeliveries.query({});

      assert.equal(result, undefined);
      sinon.assert.calledOnce(dispatch);
      assert.equal(dispatch.firstCall.firstArg.constructor.name, 'StartGiftDeliveryFlushEvent');
    });
  });
});
