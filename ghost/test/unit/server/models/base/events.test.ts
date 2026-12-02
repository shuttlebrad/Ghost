import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import sinon from 'sinon';

// CJS singletons loaded with require() to share the exact module instance with models/base/plugins/events.js
const Base = require('../../../../../core/server/models/base');
const events = require('../../../../../core/server/lib/common/events');

describe('Unit: models/base/plugins/events', function () {
  let TestModel: {
    extend(proto: Record<string, unknown>): unknown;
    forge(attrs?: Record<string, unknown>): {
      _changed?: Record<string, unknown>;
      ghostEvents?: Array<{ event: string; options: Record<string, unknown> }>;
      wasChanged(): boolean;
      emitChange(model: unknown, event: string, options: Record<string, unknown>): void;
    };
  };
  let cleanups: Array<() => void>;

  function onEvent(eventName: string, handler: (...args: unknown[]) => void) {
    events.on(eventName, handler);
    cleanups.push(() => {
      events.removeListener(eventName, handler);
    });
  }

  beforeEach(function () {
    cleanups = [];
    TestModel = Base.Model.extend({
      tableName: 'test_events_models',
    });
  });

  afterEach(function () {
    for (const cleanup of cleanups) {
      cleanup();
    }
    sinon.restore();
  });

  describe('without a transaction', function () {
    it('delivers synchronously before returning with exact (model, options) object identity', function () {
      const model = TestModel.forge({ id: 'model-1', title: 'Hello' });
      const options = {
        context: { user: 'user-1' },
        importing: false,
        customFlag: 'preserved-on-direct-emit',
      };

      const received: Array<{ model: unknown; options: unknown }> = [];
      onEvent('test_events_model.added', (receivedModel, receivedOptions) => {
        received.push({ model: receivedModel, options: receivedOptions });
      });

      model.emitChange(model, 'test_events_model.added', options);

      assert.equal(received.length, 1);
      assert.equal(received[0].model, model);
      assert.equal(received[0].options, options);
    });

    it('skips emission when model.wasChanged() returns false', function () {
      const model = TestModel.forge({ id: 'model-2' });
      model._changed = {};

      const listener = sinon.stub();
      onEvent('test_events_model.edited', listener);

      model.emitChange(model, 'test_events_model.edited', { context: { internal: true } });

      sinon.assert.notCalled(listener);
    });

    it('propagates a synchronous listener throw to the caller and stops subsequent listeners', function () {
      const model = TestModel.forge({ id: 'model-3' });
      const boom = new Error('sync listener failure');
      const secondListener = sinon.stub();

      onEvent('test_events_model.edited', () => {
        throw boom;
      });
      onEvent('test_events_model.edited', secondListener);

      assert.throws(
        () => {
          model.emitChange(model, 'test_events_model.edited', { context: { internal: true } });
        },
        (err: unknown) => err === boom,
      );

      sinon.assert.notCalled(secondListener);
    });
  });

  describe('with a transaction', function () {
    it('defers emission until committed(true), replays queued events in FIFO order, and cleans ghostEvents', function () {
      const model = TestModel.forge({ id: 'model-4' });
      const transacting = new EventEmitter();
      const order: string[] = [];

      onEvent('test_events_model.edited', () => {
        order.push('edited');
      });
      onEvent('test_events_model.published', () => {
        order.push('published');
      });

      const options = {
        transacting,
        context: { user: 'user-2' },
        importing: true,
      };

      model.emitChange(model, 'test_events_model.edited', options);
      model.emitChange(model, 'test_events_model.published', options);

      assert.deepEqual(order, []);
      assert.equal(model.ghostEvents?.length, 2);

      transacting.emit('committed', true);

      assert.deepEqual(order, ['edited', 'published']);
      assert.equal(model.ghostEvents, undefined);
    });

    it('strips transactional options down to { importing, context }', function () {
      const model = TestModel.forge({ id: 'model-5' });
      const transacting = new EventEmitter();
      const context = { internal: true };
      const options = {
        transacting,
        importing: false,
        context,
        extraKey: 'should-not-forward',
      };

      let receivedModel: unknown;
      let receivedOptions: Record<string, unknown> | undefined;
      onEvent('test_events_model.added', (m, opts) => {
        receivedModel = m;
        receivedOptions = opts as Record<string, unknown>;
      });

      model.emitChange(model, 'test_events_model.added', options);
      transacting.emit('committed', true);

      assert.equal(receivedModel, model);
      assert.ok(receivedOptions);
      assert.notEqual(receivedOptions, options);
      assert.deepEqual(Object.keys(receivedOptions).sort(), ['context', 'importing']);
      assert.equal(receivedOptions.importing, false);
      assert.equal(receivedOptions.context, context);
      assert.equal(receivedOptions.transacting, undefined);
    });

    it('skips emission when committed(false) fires (rollback including errorless rollback)', function () {
      const model = TestModel.forge({ id: 'model-6' });
      const transacting = new EventEmitter();
      const listener = sinon.stub();

      onEvent('test_events_model.edited', listener);

      model.emitChange(model, 'test_events_model.edited', {
        transacting,
        context: { internal: true },
      });

      transacting.emit('committed', false);

      sinon.assert.notCalled(listener);
    });

    it('checks model.wasChanged() at commit time rather than enqueue time', function () {
      const model = TestModel.forge({ id: 'model-7' });
      const transacting = new EventEmitter();
      const listener = sinon.stub();

      onEvent('test_events_model.edited', listener);

      // Changed attributes present when emitChange is called, cleared before commit.
      model._changed = { title: 'Updated' };
      model.emitChange(model, 'test_events_model.edited', {
        transacting,
        context: { internal: true },
      });

      sinon.assert.notCalled(listener);
      model._changed = {};

      transacting.emit('committed', true);

      sinon.assert.notCalled(listener);
      assert.equal(model.ghostEvents, undefined);
    });

    it('calls transacting.setMaxListeners(0) only when importing, destroyAll, or migrating is truthy', function () {
      const flags = ['importing', 'destroyAll', 'migrating'] as const;

      for (const flag of flags) {
        const model = TestModel.forge({ id: `model-flag-${flag}` });
        const transacting = new EventEmitter();
        const setMaxListenersSpy = sinon.spy(transacting, 'setMaxListeners');

        model.emitChange(model, 'test_events_model.added', {
          transacting,
          [flag]: true,
        });

        sinon.assert.calledOnceWithExactly(setMaxListenersSpy, 0);
      }

      const plainModel = TestModel.forge({ id: 'model-plain' });
      const plainTransacting = new EventEmitter();
      const plainSpy = sinon.spy(plainTransacting, 'setMaxListeners');

      plainModel.emitChange(plainModel, 'test_events_model.added', {
        transacting: plainTransacting,
        context: { internal: true },
      });

      sinon.assert.notCalled(plainSpy);
    });

    it('propagates a synchronous listener throw out of transacting.emit("committed", true)', function () {
      const model = TestModel.forge({ id: 'model-8' });
      const transacting = new EventEmitter();
      const boom = new Error('sync transactional listener failure');
      const subsequentListener = sinon.stub();

      onEvent('test_events_model.edited', () => {
        throw boom;
      });
      onEvent('test_events_model.edited', subsequentListener);

      model.emitChange(model, 'test_events_model.edited', {
        transacting,
        context: { internal: true },
      });

      assert.throws(
        () => {
          transacting.emit('committed', true);
        },
        (err: unknown) => err === boom,
      );

      sinon.assert.notCalled(subsequentListener);
    });
  });
});
