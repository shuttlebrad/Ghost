import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import errors from '@tryghost/errors';
import sinon from 'sinon';
import { z } from 'zod';
import type { AfterCommitFn, EventBusTransaction } from '#support/events';
import { afterCommit as realAfterCommit } from '../../../core/server/lib/after-commit';
import type * as SharedEventBusModule from '../../../core/shared/event-bus';
import type * as TestEventBusUtilsModule from '../../utils/event-bus';

const ghostRoot = path.resolve(__dirname, '../../..');
const ghostRequire = createRequire(path.join(ghostRoot, 'index.js'));
const localRequire = createRequire(__filename);

const { defineEvent, EventBus } = localRequire(
  '#support/events',
) as typeof import('#support/events');

const SHARED_EVENT_BUS_PATH = localRequire.resolve('../../../core/shared/event-bus');
const TEST_EVENT_BUS_UTILS_PATH = localRequire.resolve('../../utils/event-bus');

describe('shared/event-bus', function () {
  let previousSharedModule: NodeJS.Module | undefined;
  let previousUtilsModule: NodeJS.Module | undefined;
  let originalNodeEnv: string | undefined;

  beforeEach(function () {
    originalNodeEnv = process.env.NODE_ENV;
    previousSharedModule = localRequire.cache[SHARED_EVENT_BUS_PATH];
    previousUtilsModule = localRequire.cache[TEST_EVENT_BUS_UTILS_PATH];
    delete localRequire.cache[SHARED_EVENT_BUS_PATH];
    delete localRequire.cache[TEST_EVENT_BUS_UTILS_PATH];
  });

  afterEach(function () {
    sinon.restore();
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }

    delete localRequire.cache[SHARED_EVENT_BUS_PATH];
    if (previousSharedModule) {
      localRequire.cache[SHARED_EVENT_BUS_PATH] = previousSharedModule;
    }

    delete localRequire.cache[TEST_EVENT_BUS_UTILS_PATH];
    if (previousUtilsModule) {
      localRequire.cache[TEST_EVENT_BUS_UTILS_PATH] = previousUtilsModule;
    }
  });

  function loadSharedEventBus(): typeof SharedEventBusModule {
    return localRequire(SHARED_EVENT_BUS_PATH);
  }

  function loadTestEventBusUtils(): typeof TestEventBusUtilsModule {
    return localRequire(TEST_EVENT_BUS_UTILS_PATH);
  }

  it('loads #support/events through Node CommonJS require() from ghost', function () {
    const supportEvents = ghostRequire('#support/events') as typeof import('#support/events');

    assert.equal(typeof supportEvents.defineEvent, 'function');
    assert.equal(typeof supportEvents.opaque, 'function');
    assert.equal(typeof supportEvents.EventBus, 'function');

    const PingEvent = supportEvents.defineEvent({
      name: 'cjs.ping',
      schema: z.object({ message: z.string() }),
    });

    const bus = new supportEvents.EventBus({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
    });

    const seen: string[] = [];
    bus.register(PingEvent, {
      afterCommit: [
        (payload) => {
          seen.push(payload.message);
        },
      ],
    });

    bus.emit(PingEvent, { message: 'loaded-via-cjs' });
    assert.deepEqual(seen, ['loaded-via-cjs']);
  });

  it('reports initialization status cleanly and throws IncorrectUsageError before init()', function () {
    const sharedEventBus = loadSharedEventBus();

    assert.equal(sharedEventBus.isInitialized(), false);
    assert.throws(
      () => sharedEventBus.getInstance(),
      (err) => err instanceof errors.IncorrectUsageError,
    );

    sharedEventBus.init({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
    });

    assert.equal(sharedEventBus.isInitialized(), true);
  });

  it('initializes the singleton and clears subscribers on a second init() (reboot)', function () {
    const sharedEventBus = loadSharedEventBus();
    const afterCommit: AfterCommitFn = (_tx, fn) => fn();
    const logger = { error: sinon.stub(), warn: sinon.stub() };

    const first = sharedEventBus.init({ logger, afterCommit });
    assert.ok(first instanceof EventBus);
    assert.equal(sharedEventBus.getInstance(), first);

    const RebootEvent = defineEvent({
      name: 'shared.reboot',
      schema: z.object({ value: z.string() }),
    });
    let calls = 0;
    first.register(RebootEvent, {
      afterCommit: [
        () => {
          calls += 1;
        },
      ],
    });
    first.emit(RebootEvent, { value: 'before' });
    assert.equal(calls, 1);

    const second = sharedEventBus.init({ logger, afterCommit });
    assert.equal(second, first);
    assert.equal(sharedEventBus.getInstance(), first);

    second.emit(RebootEvent, { value: 'after' });
    assert.equal(calls, 1);
  });

  it('delivers on commit and drops on rollback when wired with server/lib/after-commit', async function () {
    const sharedEventBus = loadSharedEventBus();
    const loggerError = sinon.stub();
    const bus = sharedEventBus.init({
      logger: { error: loggerError, warn: sinon.stub() },
      afterCommit: realAfterCommit,
    });

    const RealAfterCommitEvent = defineEvent({
      name: 'shared.real-after-commit',
      schema: z.object({ id: z.string() }),
    });

    const delivered: string[] = [];
    bus.register(RealAfterCommitEvent, {
      afterCommit: [
        (payload) => {
          delivered.push(payload.id);
        },
      ],
    });

    // Without transaction: synchronous delivery.
    bus.emit(RealAfterCommitEvent, { id: 'sync' });
    assert.deepEqual(delivered, ['sync']);

    // Committed nested transaction (savepoint inside outer transaction): delivers only after outer commit.
    const outerCommit = Promise.withResolvers<void>();
    const innerCommit = Promise.withResolvers<void>();
    const nestedTx: EventBusTransaction = {
      executionPromise: innerCommit.promise,
      parentTransaction: { executionPromise: outerCommit.promise },
    };

    bus.emit(RealAfterCommitEvent, { id: 'committed' }, { transacting: nestedTx });
    innerCommit.resolve();
    await Promise.resolve();
    assert.deepEqual(delivered, ['sync']);

    outerCommit.resolve();
    await bus.forTests().allSettled();
    assert.deepEqual(delivered, ['sync', 'committed']);
    assert.equal(loggerError.callCount, 0);

    // Rolled back transaction: does not deliver and logs error.
    const rollback = Promise.withResolvers<void>();
    const rollbackErr = new Error('tx-rollback');
    bus.emit(
      RealAfterCommitEvent,
      { id: 'rolled-back' },
      { transacting: { executionPromise: rollback.promise } },
    );
    rollback.reject(rollbackErr);
    await bus.forTests().allSettled();

    assert.deepEqual(delivered, ['sync', 'committed']);
    assert.equal(loggerError.callCount, 1);
    assert.equal(loggerError.firstCall.args[1], rollbackErr);
  });

  it('enables forTests() only when NODE_ENV starts with test', function () {
    process.env.NODE_ENV = 'testing';
    const testBusModule = loadSharedEventBus();
    const testBus = testBusModule.init({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
    });
    assert.equal(typeof testBus.forTests().allSettled, 'function');

    delete localRequire.cache[SHARED_EVENT_BUS_PATH];
    process.env.NODE_ENV = 'production';
    const prodBusModule = loadSharedEventBus();
    const prodBus = prodBusModule.init({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
    });
    assert.throws(
      () => prodBus.forTests(),
      (err) => err instanceof errors.IncorrectUsageError,
    );

    delete localRequire.cache[SHARED_EVENT_BUS_PATH];
    delete process.env.NODE_ENV;
    const unsetBusModule = loadSharedEventBus();
    const unsetBus = unsetBusModule.init({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
    });
    assert.throws(
      () => unsetBus.forTests(),
      (err) => err instanceof errors.IncorrectUsageError,
    );
  });

  it('logs two-argument warnings and errors cleanly through GhostLogger with stack info', function () {
    const { GhostLogger } = localRequire('@tryghost/logging/factory');
    const logger = new GhostLogger({ transports: [] });
    const captured: Array<{ level: string; obj: Record<string, unknown>; args: unknown[] }> = [];
    const record =
      (level: string) =>
      (obj: Record<string, unknown>, ...args: unknown[]) => {
        captured.push({ level, obj, args });
      };

    logger.streams.capture = {
      name: 'capture',
      log: {
        trace: record('trace'),
        debug: record('debug'),
        info: record('info'),
        warn: record('warn'),
        error: record('error'),
      },
    };

    const sharedEventBus = loadSharedEventBus();
    const bus = sharedEventBus.init({
      logger,
      afterCommit: (_tx, fn) => fn(),
    });

    const LogTestEvent = defineEvent({
      name: 'shared.log-test',
      schema: z.object({ id: z.string() }),
    });
    const handlerBoom = new Error('handler-boom');
    bus.register(LogTestEvent, {
      afterCommit: [
        () => {
          throw handlerBoom;
        },
      ],
    });

    // Invalid payload triggers warn; throwing handler triggers error.
    bus.emit(LogTestEvent, { id: 123 } as unknown as { id: string });

    assert.equal(captured.length, 2);
    assert.equal(captured[0]?.level, 'warn');
    assert.ok(captured[0]?.obj.err instanceof Error);
    assert.ok(typeof captured[0]?.obj.err.stack === 'string');

    assert.equal(captured[1]?.level, 'error');
    assert.equal(captured[1]?.obj.err, handlerBoom);
    assert.ok(typeof captured[1]?.obj.err.stack === 'string');
  });

  it('test utility bridge settles only when initialized and shares the require() instance', async function () {
    const utils = loadTestEventBusUtils();

    // Uninitialized bus is a safe no-op for global test hooks.
    await utils.allSettledIfInitialized();

    const sharedEventBus = loadSharedEventBus();
    const bus = sharedEventBus.init({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
    });

    assert.equal(utils.getEventBus(), bus);

    const BridgeEvent = defineEvent({
      name: 'shared.bridge',
      schema: z.object({ ok: z.boolean() }),
    });

    let resolveHandler!: () => void;
    const handlerDone = new Promise<void>((resolve) => {
      resolveHandler = resolve;
    });

    let completed = false;
    utils.getEventBusForTests().subscribe(BridgeEvent, async () => {
      await handlerDone;
      completed = true;
    });

    bus.emit(BridgeEvent, { ok: true });
    let settled = false;
    const wait = utils.allSettledIfInitialized().then(() => {
      settled = true;
    });

    await Promise.resolve();
    assert.equal(settled, false);
    resolveHandler();
    await wait;
    assert.equal(settled, true);
    assert.equal(completed, true);
  });
});
