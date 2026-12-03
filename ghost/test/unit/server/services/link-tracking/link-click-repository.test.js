const sinon = require('sinon');
const assert = require('node:assert/strict');
const ObjectID = require('bson-objectid').default;
const createKnex = require('knex');
const configUtils = require('../../../../utils/config-utils');

const LinkClickRepository = require('../../../../../core/server/services/link-tracking/link-click-repository');
const LinkClick = require('../../../../../core/server/services/link-tracking/click-event');
const { MemberLinkClickEvent } = require('../../../../../core/shared/events');
const { EventBus } = require('#support/events');
const { afterCommit } = require('../../../../../core/server/lib/after-commit');
const { createLoggingFake } = require('../../../../utils/logging-utils');

const linkClicks = [
  new LinkClick({
    link_id: ObjectID(),
    member_uuid: 'test-uuid',
  }),
  new LinkClick({
    link_id: ObjectID(),
    member_uuid: 'test-uuid',
  }),
];

describe('LinkClickRepository class', function () {
  let linkClickRepository;
  let memberStub;
  let memberLinkClickEventModelStub;
  let eventBusStub;
  let member;

  beforeEach(function () {
    member = {
      id: 'member-id',
      get: sinon.stub().returns('last-seen-at'),
    };

    memberStub = {
      findOne: sinon.stub().resolves(member),
    };

    memberLinkClickEventModelStub = {
      add: sinon.stub().resolves({ id: ObjectID().toHexString() }),
    };

    eventBusStub = {
      emit: sinon.stub(),
    };

    linkClickRepository = new LinkClickRepository({
      MemberLinkClickEventModel: memberLinkClickEventModelStub,
      Member: memberStub,
      MemberLinkClickEvent,
      eventBus: eventBusStub,
    });
  });

  afterEach(function () {
    sinon.restore();
  });

  describe('save', function () {
    afterEach(function () {
      configUtils.restore();
    });

    it('should save a link click event when member is found', async function () {
      await linkClickRepository.save(linkClicks[0]);

      sinon.assert.calledOnce(memberStub.findOne);
      sinon.assert.calledOnce(memberLinkClickEventModelStub.add);
      sinon.assert.calledOnceWithExactly(
        eventBusStub.emit,
        MemberLinkClickEvent,
        {
          memberId: 'member-id',
          memberLastSeenAt: 'last-seen-at',
          linkId: linkClicks[0].link_id.toHexString(),
          timestamp: sinon.match.date,
        },
        undefined,
      );
    });

    it('should not save a link click event when member is not found', async function () {
      memberStub.findOne.resolves(null);
      await linkClickRepository.save(linkClicks[0]);
      sinon.assert.notCalled(memberLinkClickEventModelStub.add);
      sinon.assert.notCalled(eventBusStub.emit);
    });

    it('should preserve the click timestamp when emitting the member link click event', async function () {
      const timestamp = new Date('2026-07-29T12:34:56.000Z');
      const linkClick = new LinkClick({
        link_id: linkClicks[0].link_id,
        member_uuid: 'test-uuid',
        timestamp,
      });

      await linkClickRepository.save(linkClick);

      assert.equal(eventBusStub.emit.firstCall.args[1].timestamp, timestamp);
    });

    it('should use the supplied transaction and return the member ID', async function () {
      const transacting = { executionPromise: Promise.resolve() };

      const memberId = await linkClickRepository.save(linkClicks[0], { transacting });

      assert.equal(memberId, 'member-id');
      sinon.assert.calledOnceWithExactly(
        memberStub.findOne,
        {
          uuid: linkClicks[0].member_uuid,
        },
        { transacting },
      );
      sinon.assert.calledOnceWithExactly(
        memberLinkClickEventModelStub.add,
        {
          redirect_id: linkClicks[0].link_id.toHexString(),
          member_id: 'member-id',
        },
        { transacting },
      );
      sinon.assert.calledOnceWithExactly(
        eventBusStub.emit,
        MemberLinkClickEvent,
        sinon.match({
          memberId: 'member-id',
          linkId: linkClicks[0].link_id.toHexString(),
        }),
        { transacting },
      );
    });

    it('should reuse the transaction connection for the member lookup', async function () {
      const database = createKnex({
        client: 'better-sqlite3',
        connection: {
          filename: ':memory:',
        },
        pool: {
          min: 1,
          max: 1,
        },
        acquireConnectionTimeout: 100,
        useNullAsDefault: true,
      });

      try {
        await database.schema.createTable('members', (table) => {
          table.text('id').primary();
          table.text('uuid').notNullable();
          table.text('last_seen_at');
        });
        await database('members').insert({
          id: 'member-id',
          uuid: linkClicks[0].member_uuid,
          last_seen_at: 'last-seen-at',
        });

        const Member = {
          async findOne(query, options = {}) {
            const queryBuilder = options.transacting || database;
            const row = await queryBuilder('members').where(query).first();
            return row
              ? {
                  id: row.id,
                  get: (key) => row[key],
                }
              : null;
          },
        };
        const repository = new LinkClickRepository({
          MemberLinkClickEventModel: memberLinkClickEventModelStub,
          Member,
          MemberLinkClickEvent,
          eventBus: eventBusStub,
        });

        await database.transaction(async (transacting) => {
          await repository.save(linkClicks[0], { transacting });
        });
      } finally {
        await database.destroy();
      }
    });

    it('should deliver a member click event after its transaction commits', async function () {
      const logger = createLoggingFake();
      const eventBus = new EventBus({
        logger,
        afterCommit,
        testHelpers: true,
      });
      eventBus.forTests().setThrowOnValidationError(true);
      const handler = sinon.stub();
      eventBus.register(MemberLinkClickEvent, { afterCommit: [handler] });

      const repository = new LinkClickRepository({
        MemberLinkClickEventModel: memberLinkClickEventModelStub,
        Member: memberStub,
        MemberLinkClickEvent,
        eventBus,
      });

      const execution = Promise.withResolvers();
      const transacting = { executionPromise: execution.promise };

      await repository.save(linkClicks[0], { transacting });

      sinon.assert.notCalled(handler);

      execution.resolve();
      await eventBus.forTests().allSettled();

      sinon.assert.calledOnceWithExactly(handler, {
        memberId: 'member-id',
        memberLastSeenAt: 'last-seen-at',
        linkId: linkClicks[0].link_id.toHexString(),
        timestamp: sinon.match.date,
      });
      sinon.assert.notCalled(logger.error);
    });

    it('should catch and log handler failures after its transaction commits', async function () {
      const error = new Error('handler failed');
      const logger = createLoggingFake();
      const eventBus = new EventBus({
        logger,
        afterCommit,
        testHelpers: true,
      });
      eventBus.forTests().setThrowOnValidationError(true);
      eventBus.register(MemberLinkClickEvent, {
        afterCommit: [
          () => {
            throw error;
          },
        ],
      });

      const repository = new LinkClickRepository({
        MemberLinkClickEventModel: memberLinkClickEventModelStub,
        Member: memberStub,
        MemberLinkClickEvent,
        eventBus,
      });

      const execution = Promise.withResolvers();
      const transacting = { executionPromise: execution.promise };

      await repository.save(linkClicks[0], { transacting });
      execution.resolve();
      await eventBus.forTests().allSettled();

      sinon.assert.calledOnceWithExactly(
        logger.error,
        'Unhandled error in event handler for event "member.link_clicked"',
        error,
      );
    });

    it('should not deliver a member click event and should log when its transaction rolls back', async function () {
      const error = new Error('transaction rolled back');
      const logger = createLoggingFake();
      const eventBus = new EventBus({
        logger,
        afterCommit,
        testHelpers: true,
      });
      eventBus.forTests().setThrowOnValidationError(true);
      const handler = sinon.stub();
      eventBus.register(MemberLinkClickEvent, { afterCommit: [handler] });

      const repository = new LinkClickRepository({
        MemberLinkClickEventModel: memberLinkClickEventModelStub,
        Member: memberStub,
        MemberLinkClickEvent,
        eventBus,
      });

      const execution = Promise.withResolvers();
      const transacting = { executionPromise: execution.promise };

      await repository.save(linkClicks[0], { transacting });
      execution.reject(error);
      await assert.rejects(execution.promise, (thrown) => thrown === error);
      await eventBus.forTests().allSettled();

      sinon.assert.notCalled(handler);
      sinon.assert.calledOnceWithExactly(
        logger.error,
        'Skipped event "member.link_clicked" after transaction failure',
        error,
      );
    });

    it('should propagate emit failures without a transaction', async function () {
      const error = new Error('emit failed');
      eventBusStub.emit.throws(error);

      await assert.rejects(linkClickRepository.save(linkClicks[0]), (thrown) => thrown === error);
    });

    it('should not emit when saving the click fails', async function () {
      const error = new Error('insert failed');

      memberLinkClickEventModelStub.add.rejects(error);

      await assert.rejects(linkClickRepository.save(linkClicks[0]), (thrown) => thrown === error);
      sinon.assert.notCalled(eventBusStub.emit);
    });

    it('should always call findOne when cacheMemberUuidLinkClick is false', async function () {
      configUtils.set('linkClickTrackingCacheMemberUuid', false);
      await linkClickRepository.save(linkClicks[0]);
      sinon.assert.calledOnce(memberStub.findOne);
      await linkClickRepository.save(linkClicks[1]);
      sinon.assert.calledTwice(memberStub.findOne);
    });

    it('should use memoized findOne when cacheMemberUuidLinkClick is true', async function () {
      configUtils.set('linkClickTrackingCacheMemberUuid', true);
      const transacting = { executionPromise: Promise.resolve() };

      await linkClickRepository.save(linkClicks[0], { transacting });
      await linkClickRepository.save(linkClicks[1], { transacting });

      sinon.assert.calledOnceWithExactly(
        memberStub.findOne,
        {
          uuid: linkClicks[0].member_uuid,
        },
        { transacting },
      );
    });

    it('should retry a memoized member lookup after it fails', async function () {
      configUtils.set('linkClickTrackingCacheMemberUuid', true);
      const error = new Error('member lookup failed');
      memberStub.findOne.onFirstCall().rejects(error);

      await assert.rejects(linkClickRepository.save(linkClicks[0]), (thrown) => thrown === error);
      await linkClickRepository.save(linkClicks[1]);

      sinon.assert.calledTwice(memberStub.findOne);
      sinon.assert.calledOnce(memberLinkClickEventModelStub.add);
    });
  });
});
