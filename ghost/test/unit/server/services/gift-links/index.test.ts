import assert from 'node:assert/strict';
import { Frame } from '@tryghost/api-framework';
import sinon from 'sinon';
import {
  GiftLinkAddedEvent,
  GiftLinkResetEvent,
  GiftLinksRemovedEvent,
} from '../../../../../core/server/services/gift-links/events';
import { GiftLinkToken } from '../../../../../core/server/services/gift-links/models';
import type * as EventBusModule from '../../../../../core/shared/event-bus';
import type { RequestContext } from '../../../../../core/shared/request-context';

// Match the CommonJS root and consumers used by boot and the API framework.
const db = require('../../../../../core/server/data/db');
// The access consumer imports members, which reads database metadata at import.
// Load that unrelated dependency before replacing gift-links' database binding.
require('../../../../../core/server/services/members');
const ROOT_PATH = require.resolve('../../../../../core/server/services/gift-links');
const ACCESS_PATH =
  require.resolve('../../../../../core/server/api/endpoints/utils/gift-link-access');
const CONTROLLER_PATH = require.resolve('../../../../../core/server/api/endpoints/gift-links');
const EVENT_BUS_PATH = require.resolve('../../../../../core/shared/event-bus');
const MODULE_PATHS = [ROOT_PATH, ACCESS_PATH, CONTROLLER_PATH, EVENT_BUS_PATH];

type Root = (typeof import('../../../../../core/server/services/gift-links'))['default'];
type Access = typeof import('../../../../../core/server/api/endpoints/utils/gift-link-access');
type GiftAccessFrame = Parameters<Access['generateGiftKeyData']>[0];
type LinkRow = { post_id: string; post_title: string; token: string; created_at: Date };

function giftFrame(token: string): GiftAccessFrame {
  return new Frame({ context: { giftToken: token } });
}

function queryBuilder(sandbox: sinon.SinonSandbox, rowsQueue: unknown[][]) {
  const nextRows = () => Promise.resolve(rowsQueue.shift() ?? []);
  return {
    join: sandbox.stub().returnsThis(),
    leftJoin: sandbox.stub().returnsThis(),
    where: sandbox.stub().returnsThis(),
    whereIn: sandbox.stub().returnsThis(),
    forUpdate: sandbox.stub().returnsThis(),
    select: sandbox.stub().callsFake(() => {
      const result = nextRows();
      return Object.assign(result, { forUpdate: () => result });
    }),
    first: sandbox.stub<[string[]], Promise<LinkRow | undefined>>().resolves(undefined),
    del: sandbox.stub<[], Promise<number>>().resolves(2),
    insert: sandbox.stub<[Record<string, unknown>], Promise<unknown[]>>().callsFake(() => {
      const result = Promise.resolve([]);
      return Object.assign(result, {
        onConflict: () => ({ merge: () => Promise.resolve([]) }),
      });
    }),
  };
}

describe('gift-links root with its API consumers', function () {
  const sandbox = sinon.createSandbox();
  let originalModules: Map<string, NodeJS.Module | undefined>;
  let rowsQueue: unknown[][];
  let query: ReturnType<typeof queryBuilder>;
  let knex: sinon.SinonStub<[string], typeof query>;
  let currentKnex: typeof knex;
  let getKnex: sinon.SinonSpy<[], typeof knex>;
  let eventBus: EventBusModule.GhostEventBus;
  let logger: { error: sinon.SinonStub; warn: sinon.SinonStub };

  beforeEach(function () {
    originalModules = new Map(Object.entries(require.cache));
    for (const path of MODULE_PATHS) {
      delete require.cache[path];
    }
    rowsQueue = [];
    query = queryBuilder(sandbox, rowsQueue);
    const table = Object.assign(sandbox.stub<[string], typeof query>().returns(query), {
      executionPromise: Promise.resolve(),
    });
    // A command opens a transaction on the connection it is given and writes through it.
    knex = Object.assign(table, {
      transaction: <T>(work: (trx: typeof table) => Promise<T>) => work(table),
    });
    currentKnex = knex;
    getKnex = sandbox.spy(() => currentKnex);
    sandbox.stub(db, 'knex').get(getKnex);
    logger = { error: sandbox.stub(), warn: sandbox.stub() };
    eventBus = (require(EVENT_BUS_PATH) as typeof EventBusModule).init({
      logger,
      afterCommit: (_tx, fn) => fn(),
    });
  });

  afterEach(function () {
    sandbox.restore();
    // Restore newly loaded dependencies too: they may retain the fresh root even
    // when they are outside MODULE_PATHS.
    for (const path of Object.keys(require.cache)) {
      if (!originalModules.has(path)) {
        delete require.cache[path];
      }
    }
    for (const [path, original] of originalModules) {
      require.cache[path] = original;
    }
  });

  it('defers database binding until init and retains that binding and service on repeated init', async function () {
    const root: Root = require(ROOT_PATH).default;
    assert.throws(() => root.service, /Gift Links used before init/);
    sinon.assert.notCalled(getKnex);
    sinon.assert.notCalled(knex);
    sinon.assert.notCalled(query.insert);

    const readyKnex = sandbox.stub<[string], typeof query>().returns(query);
    currentKnex = readyKnex;
    assert.equal(await root.init(), undefined);
    const service = (require(ROOT_PATH).default as Root).service;
    assert.ok(service);
    sinon.assert.notCalled(readyKnex);

    currentKnex = knex;
    assert.equal(await root.init(), undefined);
    assert.equal(root.service, service);
    assert.equal(await service.getPostByToken('missing-token'), null);
    sinon.assert.calledOnce(getKnex);
    sinon.assert.calledOnceWithExactly(readyKnex, 'post_gift_links');
    sinon.assert.notCalled(knex);
    sinon.assert.notCalled(query.insert);
  });

  it('lets the earlier public access consumer resolve a token through the initialized service', async function () {
    const access: Access = require(ACCESS_PATH);
    const root: Root = require(ROOT_PATH).default;
    assert.throws(() => root.service, /Gift Links used before init/);
    await root.init();
    query.first.resolves({
      post_id: 'post-id',
      post_title: 'A post',
      token: 'live-token',
      created_at: new Date('2026-01-01T00:00:00Z'),
    });

    const frame = giftFrame('live-token');
    assert.deepEqual(await access.generateGiftKeyData(frame), { present: true, postId: 'post-id' });
    assert.equal(frame.giftLinkPostId, 'post-id');
    sinon.assert.calledOnceWithExactly(knex, 'post_gift_links');
    sinon.assert.calledOnceWithExactly(query.where, 'gift_links.token', 'live-token');
    sinon.assert.calledOnce(query.first);

    query.first.resolves(undefined);
    const missing = giftFrame('missing-token');
    assert.deepEqual(await access.generateGiftKeyData(missing), { present: true, postId: null });
    assert.equal(missing.giftLinkPostId, null);
    sinon.assert.calledTwice(knex);
    sinon.assert.calledTwice(query.first);
  });

  it('passes the original query failure through the earlier public access consumer', async function () {
    const access: Access = require(ACCESS_PATH);
    const root: Root = require(ROOT_PATH).default;
    await root.init();
    const failure = new Error('Cannot look up gift link');
    query.first.rejects(failure);
    const frame = giftFrame('live-token');

    await assert.rejects(access.generateGiftKeyData(frame), (error: unknown) => error === failure);

    assert.equal(frame.giftLinkPostId, undefined);
    sinon.assert.calledOnce(query.first);
    sinon.assert.notCalled(query.insert);
  });

  it('rejects init when shared/event-bus has not been initialized yet', async function () {
    delete require.cache[ROOT_PATH];
    delete require.cache[EVENT_BUS_PATH];
    const uninitializedRoot: Root = require(ROOT_PATH).default;

    await assert.rejects(uninitializedRoot.init(), /Event bus used before init\(\)/);
  });

  it('emits GiftLinkAddedEvent, GiftLinkResetEvent, and GiftLinksRemovedEvent via emitInTransaction', async function () {
    const received: Array<{ event: string; trx: unknown; context: unknown; payload: unknown }> = [];
    for (const def of [GiftLinkAddedEvent, GiftLinkResetEvent, GiftLinksRemovedEvent]) {
      eventBus.register(def, {
        inTransaction: [
          (trx, context, payload) => {
            received.push({ event: def.name, trx, context, payload });
          },
        ],
      });
    }

    const root: Root = require(ROOT_PATH).default;
    await root.init();
    const ctx: RequestContext = { actor: { id: 'user-1', type: 'user' } };

    rowsQueue.push([{ post_title: 'First post', token: null, created_at: null }]);
    const addedPost = await root.service.ensure(ctx, 'post-1');

    assert.equal(received.length, 1);
    assert.equal(received[0]?.event, 'gift_link.added');
    assert.equal(received[0]?.trx, knex);
    assert.equal(received[0]?.context, ctx);
    assert.deepEqual(received[0]?.payload, {
      type: 'GiftLinkAdded',
      verb: 'edited',
      previous: { id: 'post-1', title: 'First post', giftLinks: [] },
      next: addedPost,
    });

    const existingCreatedAt = new Date('2026-01-01T00:00:00.000Z');
    const existingToken = GiftLinkToken.parse('existing-token');
    rowsQueue.push([
      { post_title: 'First post', token: existingToken, created_at: existingCreatedAt },
    ]);
    const resetPost = await root.service.create(ctx, 'post-1');

    assert.equal(received.length, 2);
    assert.equal(received[1]?.event, 'gift_link.reset');
    assert.equal(received[1]?.trx, knex);
    assert.equal(received[1]?.context, ctx);
    assert.deepEqual(received[1]?.payload, {
      type: 'GiftLinkReset',
      verb: 'edited',
      previous: {
        id: 'post-1',
        title: 'First post',
        giftLinks: [{ token: existingToken, createdAt: existingCreatedAt }],
      },
      next: resetPost,
    });

    rowsQueue.push(
      [{ post_id: 'post-1', token: existingToken, created_at: existingCreatedAt }],
      [{ id: 'post-1', title: 'First post' }],
    );
    const removedCount = await root.service.removeAll(ctx);

    assert.equal(removedCount, 2);
    assert.equal(received.length, 3);
    assert.equal(received[2]?.event, 'gift_links.removed');
    assert.equal(received[2]?.trx, knex);
    assert.equal(received[2]?.context, ctx);
    assert.deepEqual(received[2]?.payload, {
      type: 'GiftLinksRemoved',
      changes: [
        {
          type: 'GiftLinkRemoved',
          verb: 'edited',
          previous: {
            id: 'post-1',
            title: 'First post',
            giftLinks: [{ token: existingToken, createdAt: existingCreatedAt }],
          },
          next: { id: 'post-1', title: 'First post', giftLinks: [] },
        },
      ],
    });
    sinon.assert.notCalled(logger.warn);
  });

  it('propagates inTransaction subscriber errors out of the command', async function () {
    const boom = new Error('history write failed');
    eventBus.register(GiftLinkAddedEvent, {
      inTransaction: [
        () => {
          throw boom;
        },
      ],
    });

    const root: Root = require(ROOT_PATH).default;
    await root.init();
    rowsQueue.push([{ post_title: 'First post', token: null, created_at: null }]);

    await assert.rejects(
      root.service.ensure({ actor: { id: 'user-1', type: 'user' } }, 'post-1'),
      (err) => err === boom,
    );
  });
});
