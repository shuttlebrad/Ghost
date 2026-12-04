import assert from 'node:assert/strict';
import sinon from 'sinon';
import type { Knex } from 'knex';
import { CUSTOM_NAMESPACE } from '@tryghost/metafield-types/identity';
import type * as MembersMetafieldsRoot from '../../../../../core/server/services/members-metafields';
import {
  MemberMetafieldDefinitionDeletedEvent,
  MemberMetafieldDefinitionEditedEvent,
  MemberMetafieldDefinitionsAddedEvent,
  MemberMetafieldDefinitionsReorderedEvent,
} from '../../../../../core/server/services/members-metafields/events';
import type * as EventBusModule from '../../../../../core/shared/event-bus';
import type { RequestContext } from '../../../../../core/shared/request-context';

const ROOT_PATH = require.resolve('../../../../../core/server/services/members-metafields');
const EVENT_BUS_PATH = require.resolve('../../../../../core/shared/event-bus');

// Load limits & db before stubbing db.knex so module initialization is clean.
const db = require('../../../../../core/server/data/db');
const { limitService } = require('../../../../../core/server/services/limits');
const config = require('../../../../../core/shared/config');
const labs = require('../../../../../core/shared/labs');
const { IncorrectUsageError } = require('@tryghost/errors');

interface StoredRow {
  id: string;
  namespace: string;
  key: string;
  name: string;
  type: string;
  settings: string | null;
  status: string;
  member_access: string;
  sort_order: number;
  created_at: Date;
  updated_at: Date | null;
  [k: string]: unknown;
}

function makeInMemoryTransaction() {
  const rows: StoredRow[] = [];

  function queryFor(_table: string) {
    const filters: Array<(row: StoredRow) => boolean> = [];
    const matched = () => rows.filter((row) => filters.every((fn) => fn(row)));

    const builder: Record<string, unknown> = {
      where(colOrObj: string | Record<string, unknown>, opOrVal?: unknown, val?: unknown) {
        if (typeof colOrObj === 'object') {
          for (const [k, v] of Object.entries(colOrObj)) {
            filters.push((row) => row[k] === v);
          }
        } else if (val !== undefined && opOrVal === 'like') {
          const prefix = String(val).replace(/%$/, '');
          filters.push((row) => String(row[colOrObj]).startsWith(prefix));
        } else {
          filters.push((row) => row[colOrObj] === opOrVal);
        }
        return builder;
      },
      whereNot(col: string, v: unknown) {
        filters.push((row) => row[col] !== v);
        return builder;
      },
      whereIn(col: string, vals: unknown[]) {
        const set = new Set(vals);
        filters.push((row) => set.has(row[col]));
        return builder;
      },
      whereRaw(_sql: string, params: unknown[]) {
        const target = String(params[0]).toLowerCase();
        filters.push((row) => row.name.toLowerCase() === target);
        return builder;
      },
      forUpdate: () => builder,
      orderBy: () => builder,
      count: () => ({
        first: async () => ({ count: matched().length }),
      }),
      max: () => ({
        first: async () => ({
          highest:
            matched().length === 0 ? null : Math.max(...matched().map((row) => row.sort_order)),
        }),
      }),
      pluck: async (col: string) => matched().map((row) => row[col]),
      select: async () =>
        matched()
          .slice()
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((row) => ({ ...row })),
      first: async () => {
        const row = matched()[0];
        return row ? { ...row } : undefined;
      },
      insert: async (row: Record<string, unknown>) => {
        rows.push({ status: 'active', updated_at: null, ...row } as StoredRow);
        return [1];
      },
      update: async (patch: Record<string, unknown>) => {
        const matches = matched();
        for (const row of matches) {
          Object.assign(row, patch);
        }
        return matches.length;
      },
      del: async () => {
        const matches = new Set(matched());
        for (let i = rows.length - 1; i >= 0; i -= 1) {
          if (matches.has(rows[i]!)) {
            rows.splice(i, 1);
          }
        }
        return matches.size;
      },
    };
    return builder;
  }

  return Object.assign((table: string) => queryFor(table), {
    executionPromise: Promise.resolve(),
  }) as unknown as Knex.Transaction;
}

describe('Members metafields composition root', function () {
  const sandbox = sinon.createSandbox();
  let previousRoot: NodeJS.Module | undefined;
  let previousEventBus: NodeJS.Module | undefined;
  let eventBus: EventBusModule.GhostEventBus;
  let logger: { error: sinon.SinonStub; warn: sinon.SinonStub };
  let root: typeof MembersMetafieldsRoot;

  beforeEach(function () {
    previousRoot = require.cache[ROOT_PATH];
    previousEventBus = require.cache[EVENT_BUS_PATH];
    delete require.cache[ROOT_PATH];
    delete require.cache[EVENT_BUS_PATH];

    sandbox.stub(db, 'knex').get(() => sandbox.stub());
    sandbox.stub(limitService, 'isDisabled').returns(false);
    sandbox.stub(labs, 'isSet').returns(true);
    const getConfig = sandbox.stub(config, 'get').callThrough();
    getConfig.withArgs('members:metafields:maxDefinitions').returns(undefined);

    logger = { error: sandbox.stub(), warn: sandbox.stub() };
    eventBus = (require(EVENT_BUS_PATH) as typeof EventBusModule).init({
      logger,
      afterCommit: (_tx, fn) => fn(),
    });
    root = require(ROOT_PATH);
  });

  afterEach(function () {
    sandbox.restore();
    delete require.cache[ROOT_PATH];
    if (previousRoot) {
      require.cache[ROOT_PATH] = previousRoot;
    }
    delete require.cache[EVENT_BUS_PATH];
    if (previousEventBus) {
      require.cache[EVENT_BUS_PATH] = previousEventBus;
    }
  });

  it('throws when shared/event-bus has not been initialized yet', function () {
    delete require.cache[ROOT_PATH];
    delete require.cache[EVENT_BUS_PATH];
    const uninitializedRoot = require(ROOT_PATH) as typeof MembersMetafieldsRoot;

    assert.throws(
      () => uninitializedRoot.init(),
      (err: unknown) =>
        err instanceof IncorrectUsageError &&
        err instanceof Error &&
        /Event bus used before init\(\)/.test(err.message),
    );
  });

  it('emits definition change events via emitInTransaction across add, edit, reorder, and destroy', async function () {
    const received: Array<{ event: string; trx: unknown; context: unknown; payload: unknown }> = [];
    for (const def of [
      MemberMetafieldDefinitionsAddedEvent,
      MemberMetafieldDefinitionEditedEvent,
      MemberMetafieldDefinitionDeletedEvent,
      MemberMetafieldDefinitionsReorderedEvent,
    ]) {
      eventBus.register(def, {
        inTransaction: [
          (trx, context, payload) => {
            received.push({ event: def.name, trx, context, payload });
          },
        ],
      });
    }

    root.init();
    const { definitions } = root.booted();
    const trx = makeInMemoryTransaction();
    const ctx: RequestContext = { actor: { id: 'user-1', type: 'user' } };

    const [first, second] = await definitions.add(
      ctx,
      CUSTOM_NAMESPACE,
      [
        { name: 'Company', type: 'short_text' },
        { name: 'Role', type: 'short_text' },
      ],
      trx,
    );

    assert.equal(received.length, 1);
    assert.equal(received[0]?.event, 'member_metafield_definitions.added');
    assert.equal(received[0]?.trx, trx);
    assert.equal(received[0]?.context, ctx);
    assert.deepEqual(received[0]?.payload, {
      type: 'DefinitionsAdded',
      changes: [
        { type: 'DefinitionAdded', verb: 'added', next: first },
        { type: 'DefinitionAdded', verb: 'added', next: second },
      ],
    });

    const edited = await definitions.edit(
      ctx,
      CUSTOM_NAMESPACE,
      first!.key,
      { name: 'Employer', status: 'archived' },
      trx,
    );

    assert.equal(received.length, 2);
    assert.equal(received[1]?.event, 'member_metafield_definition.edited');
    assert.equal(received[1]?.trx, trx);
    assert.equal(received[1]?.context, ctx);
    assert.deepEqual(received[1]?.payload, {
      type: 'DefinitionEdited',
      verb: 'edited',
      previous: first,
      next: edited.next,
    });

    const reordered = await definitions.reorder(
      ctx,
      CUSTOM_NAMESPACE,
      [{ key: second!.key }, { key: first!.key }],
      trx,
    );

    assert.equal(received.length, 3);
    assert.equal(received[2]?.event, 'member_metafield_definitions.reordered');
    assert.equal(received[2]?.trx, trx);
    assert.equal(received[2]?.context, ctx);
    assert.deepEqual(received[2]?.payload, {
      type: 'DefinitionsReordered',
      verb: 'edited',
      namespace: CUSTOM_NAMESPACE,
      previous: [edited.next, second],
      next: reordered,
    });

    await definitions.destroy(ctx, CUSTOM_NAMESPACE, edited.next.key, trx);

    assert.equal(received.length, 4);
    assert.equal(received[3]?.event, 'member_metafield_definition.deleted');
    assert.equal(received[3]?.trx, trx);
    assert.equal(received[3]?.context, ctx);
    assert.deepEqual(received[3]?.payload, {
      type: 'DefinitionDeleted',
      verb: 'deleted',
      previous: edited.next,
    });
    sinon.assert.notCalled(logger.warn);
  });

  it('propagates inTransaction subscriber errors out of the command', async function () {
    const boom = new Error('history write failed');
    eventBus.register(MemberMetafieldDefinitionsAddedEvent, {
      inTransaction: [
        () => {
          throw boom;
        },
      ],
    });

    root.init();
    const { definitions } = root.booted();
    const trx = makeInMemoryTransaction();

    await assert.rejects(
      definitions.add(
        { actor: { id: 'user-1', type: 'user' } },
        CUSTOM_NAMESPACE,
        [{ name: 'Company', type: 'short_text' }],
        trx,
      ),
      (err) => err === boom,
    );
  });
});
