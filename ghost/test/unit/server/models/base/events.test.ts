import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import errors from '@tryghost/errors';
import sinon from 'sinon';
import {
  SettingsAddedEvent,
  SettingsDeletedEvent,
  SettingsEditedEvent,
} from '../../../../../core/server/models/events/settings-events';
import { PostPublishedEvent } from '../../../../../core/server/models/events/post-events';
import { initTestEventBus } from '../../../../utils/event-bus';

// CJS singletons loaded with require() to share the exact module instance with models/base/plugins/events.js
const Base = require('../../../../../core/server/models/base');
const events = require('../../../../../core/server/lib/common/events');
const SHARED_EVENT_BUS_PATH = require.resolve('../../../../../core/shared/event-bus');
const EVENTS_PLUGIN_PATH = require.resolve('../../../../../core/server/models/base/plugins/events');

describe('Unit: models/base/plugins/events', function () {
  let TestModel: {
    extend(proto: Record<string, unknown>): unknown;
    forge(attrs?: Record<string, unknown>): {
      _changed?: Record<string, unknown>;
      _previousAttributes?: Record<string, unknown>;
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

  describe('ported typed model events (settings.*)', function () {
    let loggerErrorStub: sinon.SinonStub;

    beforeEach(function () {
      const bus = initTestEventBus();
      // Replace bus logger isn't possible on singleton, so spy on logging.error instead.
      const logging = require('@tryghost/logging');
      loggerErrorStub = sinon.stub(logging, 'error');
      assert.ok(bus);
    });

    it('delivers settings.added synchronously on direct emit without calling legacy events', function () {
      const model = TestModel.forge({ id: 'setting-1', key: 'title', value: 'Ghost' });
      const options = { context: { user: 'user-1' }, importing: false };
      const legacySpy = sinon.spy(events, 'emit');
      const bus = initTestEventBus();
      const received: unknown[] = [];

      bus.forTests().subscribe(SettingsAddedEvent, (payload) => {
        received.push(payload);
      });

      model.emitChange(model, 'settings.added', options);

      assert.equal(received.length, 1);
      const payload = received[0] as { key: string; model: unknown; options: unknown };
      assert.equal(payload.key, 'title');
      assert.equal(payload.model, model);
      assert.equal(payload.options, options);
      sinon.assert.notCalled(legacySpy);
    });

    it('delivers settings.deleted using _previousAttributes.key', function () {
      const model = TestModel.forge({ id: 'setting-del-1', key: 'title', value: 'Ghost' });
      model._previousAttributes = { key: 'description', value: 'Old' };
      const options = { context: { internal: true } };
      const legacySpy = sinon.spy(events, 'emit');
      const bus = initTestEventBus();
      const received: Array<{ key: string; model: unknown; options: unknown }> = [];

      bus.forTests().subscribe(SettingsDeletedEvent, (payload) => {
        received.push(payload);
      });

      model.emitChange(model, 'settings.deleted', options);

      assert.equal(received.length, 1);
      assert.equal(received[0].key, 'description');
      assert.equal(received[0].model, model);
      assert.equal(received[0].options, options);
      sinon.assert.notCalled(legacySpy);
    });

    it('delivers settings.edited directly and skips legacy events', function () {
      const model = TestModel.forge({ id: 'setting-edit-1', key: 'locale', value: 'fr' });
      const options = { context: { user: 'user-1' } };
      const legacySpy = sinon.spy(events, 'emit');
      const bus = initTestEventBus();
      const received: Array<{ key: string; model: unknown; options: unknown }> = [];

      bus.forTests().subscribe(SettingsEditedEvent, (payload) => {
        received.push(payload);
      });

      model.emitChange(model, 'settings.edited', options);

      assert.equal(received.length, 1);
      assert.equal(received[0].key, 'locale');
      assert.equal(received[0].model, model);
      assert.equal(received[0].options, options);
      sinon.assert.notCalled(legacySpy);
    });

    it('delivers post.published with { model, options } and skips legacy events', function () {
      const model = TestModel.forge({ id: 'post-pub-1', type: 'post', status: 'published' });
      const options = { context: { user: 'user-1' } };
      const legacySpy = sinon.spy(events, 'emit');
      const bus = initTestEventBus();
      const received: Array<{ model: unknown; options: unknown }> = [];

      bus.forTests().subscribe(PostPublishedEvent, (payload) => {
        received.push(payload);
      });

      model.emitChange(model, 'post.published', options);

      assert.equal(received.length, 1);
      assert.equal(received[0].model, model);
      assert.equal(received[0].options, options);
      sinon.assert.notCalled(legacySpy);
    });

    it('defers settings.added until committed(true), strips transactional options, and skips rollback/unchanged', function () {
      const model = TestModel.forge({ id: 'setting-2', key: 'description', value: 'Hello' });
      const transacting = new EventEmitter();
      const context = { internal: true };
      const options = {
        transacting,
        importing: false,
        context,
        extraKey: 'stripped',
      };

      const bus = initTestEventBus();
      const received: Array<{ key: string; model: unknown; options: Record<string, unknown> }> = [];
      bus.forTests().subscribe(SettingsAddedEvent, (payload) => {
        received.push(payload);
      });

      model.emitChange(model, 'settings.added', options);
      assert.equal(received.length, 0);

      transacting.emit('committed', true);
      assert.equal(received.length, 1);
      assert.equal(received[0].key, 'description');
      assert.equal(received[0].model, model);
      assert.deepEqual(Object.keys(received[0].options).sort(), ['context', 'importing']);
      assert.equal(received[0].options.context, context);
      assert.equal(received[0].options.importing, false);

      // Rollback skips emit.
      const rollbackTx = new EventEmitter();
      const rollbackModel = TestModel.forge({ id: 'setting-3', key: 'title', value: 'Rollback' });
      rollbackModel.emitChange(rollbackModel, 'settings.added', { transacting: rollbackTx });
      rollbackTx.emit('committed', false);
      assert.equal(received.length, 1);

      // Unchanged skips emit at commit time.
      const unchangedTx = new EventEmitter();
      const unchangedModel = TestModel.forge({ id: 'setting-4', key: 'title', value: 'Same' });
      unchangedModel.emitChange(unchangedModel, 'settings.added', { transacting: unchangedTx });
      unchangedModel._changed = {};
      unchangedTx.emit('committed', true);
      assert.equal(received.length, 1);
    });

    it('catches and logs synchronous handler throws on typed settings.added without halting later subscribers (stated exception)', function () {
      const bus = initTestEventBus();
      const model = TestModel.forge({ id: 'setting-5', key: 'title', value: 'Boom' });
      const boom = new Error('typed sync throw');
      const secondSubscriber = sinon.stub();

      bus.forTests().subscribe(SettingsAddedEvent, () => {
        throw boom;
      });
      bus.forTests().subscribe(SettingsAddedEvent, secondSubscriber);

      model.emitChange(model, 'settings.added', { context: { internal: true } });

      sinon.assert.calledOnce(loggerErrorStub);
      sinon.assert.calledOnce(secondSubscriber);
    });

    it('fails loudly with IncorrectUsageError if a ported model event emits before eventBus.init()', function () {
      const previousBus = require.cache[SHARED_EVENT_BUS_PATH];
      const previousPlugin = require.cache[EVENTS_PLUGIN_PATH];
      delete require.cache[SHARED_EVENT_BUS_PATH];
      delete require.cache[EVENTS_PLUGIN_PATH];

      try {
        const freshEventsPlugin = require(EVENTS_PLUGIN_PATH);
        let extendedProto: Record<string, unknown> | undefined;
        const FreshBookshelf = {
          Model: {
            extend(proto: Record<string, unknown>) {
              extendedProto = proto;
              return { prototype: proto };
            },
          },
        };
        freshEventsPlugin(FreshBookshelf);
        const emitChange = extendedProto?.emitChange as (
          model: unknown,
          event: string,
          options: Record<string, unknown>,
        ) => void;
        const fakeModel = {
          tableName: 'settings',
          attributes: { key: 'title' },
          get: () => 'title',
          wasChanged: () => true,
        };

        assert.throws(
          () => {
            emitChange.call(fakeModel, fakeModel, 'settings.added', {
              context: { internal: true },
            });
          },
          (err: unknown) =>
            err instanceof errors.IncorrectUsageError &&
            /Event bus used before init\(\)/.test(err.message),
        );
      } finally {
        if (previousPlugin) {
          require.cache[EVENTS_PLUGIN_PATH] = previousPlugin;
        } else {
          delete require.cache[EVENTS_PLUGIN_PATH];
        }
        if (previousBus) {
          require.cache[SHARED_EVENT_BUS_PATH] = previousBus;
        } else {
          delete require.cache[SHARED_EVENT_BUS_PATH];
        }
      }
    });
  });
});
