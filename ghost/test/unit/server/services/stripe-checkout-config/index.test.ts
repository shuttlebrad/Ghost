import assert from 'node:assert/strict';
import sinon from 'sinon';
import type { Knex } from 'knex';
import type StripeCheckoutConfigRoot from '../../../../../core/server/services/stripe-checkout-config';
import { StripeCheckoutConfigSavedEvent } from '../../../../../core/server/services/stripe-checkout-config/events';
import type * as EventBusModule from '../../../../../core/shared/event-bus';
import type { RequestContext } from '../../../../../core/shared/request-context';

const rootPath = require.resolve('../../../../../core/server/services/stripe-checkout-config');
const metafieldsPath = require.resolve('../../../../../core/server/services/members-metafields');
const tiersPath = require.resolve('../../../../../core/server/services/tiers');
const eventBusPath = require.resolve('../../../../../core/shared/event-bus');
// Load the real model registry before substituting the root's database connection.
require('../../../../../core/server/models');
const db = require('../../../../../core/server/data/db');
const { IncorrectUsageError } = require('@tryghost/errors');

describe('Stripe Checkout config root', function () {
  const sandbox = sinon.createSandbox();
  let previousRoot: NodeJS.Module | undefined;
  let previousEventBus: NodeJS.Module | undefined;
  let readKnex: sinon.SinonStub;
  let eventBus: EventBusModule.GhostEventBus;
  let logger: { error: sinon.SinonStub; warn: sinon.SinonStub };

  /** A fresh root, built over the custom fields services the test chooses. */
  function loadRoot(services: {
    bindings?: unknown;
    fields?: unknown;
  }): typeof StripeCheckoutConfigRoot {
    require(metafieldsPath);
    const metafields = require.cache[metafieldsPath];
    assert.ok(metafields);
    sandbox.replace(metafields, 'exports', services);
    return require(rootPath).default;
  }

  function makeTransactionFake() {
    const query = {
      insert: sandbox.stub().returnsThis(),
      onConflict: sandbox.stub().returnsThis(),
      merge: sandbox.stub().resolves(),
      where: sandbox.stub().returnsThis(),
      forUpdate: sandbox.stub().returnsThis(),
      first: sandbox.stub().resolves({ id: 'config-1' }),
      leftJoin: sandbox.stub().returnsThis(),
      select: sandbox.stub().resolves([]),
      update: sandbox.stub().resolves(1),
    };
    return Object.assign(sandbox.stub().returns(query), {
      executionPromise: Promise.resolve(),
    }) as unknown as Knex.Transaction;
  }

  beforeEach(function () {
    previousRoot = require.cache[rootPath];
    previousEventBus = require.cache[eventBusPath];
    delete require.cache[rootPath];
    delete require.cache[eventBusPath];
    readKnex = sandbox.stub().returns(sandbox.stub());
    sandbox.stub(db, 'knex').get(readKnex);
    logger = { error: sandbox.stub(), warn: sandbox.stub() };
    eventBus = (require(eventBusPath) as typeof EventBusModule).init({
      logger,
      afterCommit: (_tx, fn) => fn(),
    });
  });

  afterEach(function () {
    sandbox.restore();
    delete require.cache[rootPath];
    if (previousRoot) {
      require.cache[rootPath] = previousRoot;
    }
    delete require.cache[eventBusPath];
    if (previousEventBus) {
      require.cache[eventBusPath] = previousEventBus;
    }
  });

  it('acquires the database only at init, and keeps the same services across later inits', async function () {
    const root = loadRoot({ bindings: {}, fields: {} });
    assert.throws(() => root.service, IncorrectUsageError);
    sinon.assert.notCalled(readKnex);

    await root.init();
    const services = root.service;
    sinon.assert.calledOnce(readKnex);

    await root.init();
    assert.equal(root.service, services);
  });

  it('refuses to start before the custom fields services are set up', async function () {
    const root = loadRoot({});

    await assert.rejects(root.init(), IncorrectUsageError);
    assert.throws(() => root.service, IncorrectUsageError);
  });

  it('rejects init when shared/event-bus has not been initialized yet', async function () {
    delete require.cache[eventBusPath];
    const root = loadRoot({ bindings: {}, fields: {} });

    await assert.rejects(root.init(), /Event bus used before init\(\)/);
  });

  it('emits StripeCheckoutConfigSavedEvent via emitInTransaction', async function () {
    const received: Array<{ trx: unknown; context: unknown; payload: unknown }> = [];
    eventBus.register(StripeCheckoutConfigSavedEvent, {
      inTransaction: [
        (trx, context, payload) => {
          received.push({ trx, context, payload });
        },
      ],
    });
    require(tiersPath);
    sandbox.replace(require.cache[tiersPath]!, 'exports', {
      default: { service: { requirements: { browse: sandbox.stub().resolves([]) } } },
    });

    const root = loadRoot({ bindings: {}, fields: {} });
    await root.init();

    const trx = makeTransactionFake();
    const ctx: RequestContext = { actor: { id: 'user-1', type: 'user' } };

    await root.service.config.edit(ctx, { design: { customize: false } }, trx);

    assert.equal(received.length, 1);
    assert.equal(received[0]?.trx, trx);
    assert.equal(received[0]?.context, ctx);
    assert.deepEqual(received[0]?.payload, {
      type: 'StripeCheckoutConfigSaved',
      verb: 'edited',
      previous: { design: null, shipping: null, phone: null },
      next: { design: null, shipping: null, phone: null },
      configId: 'config-1',
    });
    sinon.assert.notCalled(logger.warn);
  });

  it('propagates inTransaction subscriber errors out of config.edit', async function () {
    const boom = new Error('history write failed');
    eventBus.register(StripeCheckoutConfigSavedEvent, {
      inTransaction: [
        () => {
          throw boom;
        },
      ],
    });
    require(tiersPath);
    sandbox.replace(require.cache[tiersPath]!, 'exports', {
      default: { service: { requirements: { browse: sandbox.stub().resolves([]) } } },
    });

    const root = loadRoot({ bindings: {}, fields: {} });
    await root.init();

    const trx = makeTransactionFake();

    await assert.rejects(
      root.service.config.edit(
        { actor: { id: 'user-1', type: 'user' } },
        { design: { customize: false } },
        trx,
      ),
      (err) => err === boom,
    );
  });
});
