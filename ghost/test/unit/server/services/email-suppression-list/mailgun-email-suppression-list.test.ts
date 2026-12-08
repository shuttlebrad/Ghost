import assert from 'node:assert/strict';
import sinon from 'sinon';
import nock from 'nock';
import createKnex, { type Knex } from 'knex';
import { setImmediate } from 'node:timers/promises';
import { parseFilter } from '../../../../../core/server/lib/filters';
import type { EmailBouncedEvent as EmailBouncedEventType } from '../../../../../core/server/services/email-service/events/email-bounced-event';

const SERVICE_DIR = require.resolve('../../../../../core/server/services/email-suppression-list');
// Resolve shared libraries from the service so the stubs replace the instances it uses.
const DomainEvents = require(require.resolve('@tryghost/domain-events', { paths: [SERVICE_DIR] }));
const logging = require(require.resolve('@tryghost/logging', { paths: [SERVICE_DIR] }));
const models = require('../../../../../core/server/models');
const MailgunClient = require('../../../../../core/server/lib/mailgun/mailgun-client');
const MailgunEmailSuppressionList = require('../../../../../core/server/services/email-suppression-list/mailgun-email-suppression-list');
// Required, not imported, so the test shares the event classes the service requires.
const {
  EmailBouncedEvent,
} = require('../../../../../core/server/services/email-service/events/email-bounced-event');
const {
  SpamComplaintEvent,
} = require('../../../../../core/server/services/email-service/events/spam-complaint-event');
const {
  EmailSuppressedEvent,
} = require('../../../../../core/shared/events/email-suppressed-event');

type Row = { email?: string; reason?: string; created_at?: unknown };
type Handler = (event: unknown) => Promise<void>;

function row(data: Row) {
  return { get: (key: keyof Row) => data[key] };
}

function createSuppressionModel() {
  return {
    findOne: sinon.stub().resolves(null),
    findAll: sinon.stub().resolves({ models: [] }),
    add: sinon.stub().resolves(),
    destroy: sinon.stub().resolves(),
  };
}

function createApiClient() {
  return {
    removeBounce: sinon.stub().resolves(true),
    removeComplaint: sinon.stub().resolves(true),
    removeUnsubscribe: sinon.stub().resolves(true),
  };
}

const unsuppressed = { suppressed: false, info: null };

describe('MailgunEmailSuppressionList', function () {
  let sandbox: sinon.SinonSandbox;
  let Suppression: ReturnType<typeof createSuppressionModel>;
  let apiClient: ReturnType<typeof createApiClient>;
  let loggedError: sinon.SinonStub;
  let loggedInfo: sinon.SinonStub;
  let list: InstanceType<typeof MailgunEmailSuppressionList>;

  beforeEach(function () {
    sandbox = sinon.createSandbox();
    Suppression = createSuppressionModel();
    apiClient = createApiClient();
    loggedError = sandbox.stub(logging, 'error');
    loggedInfo = sandbox.stub(logging, 'info');
    list = new MailgunEmailSuppressionList({ Suppression, apiClient });
  });

  afterEach(function () {
    sandbox.restore();
  });

  describe('getSuppressionData', function () {
    it('looks up one address and reports it unsuppressed when no row exists', async function () {
      assert.deepEqual({ ...(await list.getSuppressionData('a@example.com')) }, unsuppressed);
      sinon.assert.calledOnceWithExactly(Suppression.findOne, { email: 'a@example.com' });
    });

    it('maps a spam row to spam and any other reason to fail, with the row creation time', async function () {
      const created = new Date('2020-01-01T00:00:00Z');
      Suppression.findOne.resolves(row({ reason: 'spam', created_at: created }));
      const spam = await list.getSuppressionData('a@example.com');
      assert.deepEqual(
        { ...spam },
        { suppressed: true, info: { reason: 'spam', timestamp: created } },
      );

      Suppression.findOne.resolves(row({ reason: 'bounce', created_at: created }));
      const bounce = await list.getSuppressionData('a@example.com');
      assert.deepEqual(
        { ...bounce },
        { suppressed: true, info: { reason: 'fail', timestamp: created } },
      );

      Suppression.findOne.resolves(row({ reason: 'unknown', created_at: created }));
      const unknown = await list.getSuppressionData('a@example.com');
      assert.deepEqual(
        { ...unknown },
        { suppressed: true, info: { reason: 'fail', timestamp: created } },
      );
    });

    it('logs a query failure and reports the address unsuppressed', async function () {
      const failure = new Error('query failed');
      Suppression.findOne.rejects(failure);

      assert.deepEqual({ ...(await list.getSuppressionData('a@example.com')) }, unsuppressed);
      sinon.assert.calledOnceWithExactly(loggedError, failure);
    });

    it('logs a mapping failure and reports the address unsuppressed', async function () {
      // A row without a Date creation time fails the data class assertion.
      Suppression.findOne.resolves(row({ reason: 'spam', created_at: '2020-01-01' }));

      assert.deepEqual({ ...(await list.getSuppressionData('a@example.com')) }, unsuppressed);
      sinon.assert.calledOnce(loggedError);
      assert.equal(loggedError.firstCall.args[0].code, 'ERR_ASSERTION');
    });
  });

  describe('getBulkSuppressionData', function () {
    it('returns an empty array for no addresses without querying', async function () {
      assert.deepEqual(await list.getBulkSuppressionData([]), []);
      sinon.assert.notCalled(Suppression.findAll);
    });

    it('queries once with an interpolated filter and maps each input address in order', async function () {
      const created = new Date('2020-01-01T00:00:00Z');
      Suppression.findAll.resolves({
        models: [
          row({ email: 'b@example.com', reason: 'spam', created_at: created }),
          row({ email: 'a@example.com', reason: 'bounce', created_at: created }),
        ],
      });

      const result = await list.getBulkSuppressionData([
        'a@example.com',
        'c@example.com',
        'b@example.com',
        'a@example.com',
      ]);

      sinon.assert.calledOnce(Suppression.findAll);
      assert.deepEqual(
        Suppression.findAll.getCall(0).args[0].filter.node,
        parseFilter("email:['a@example.com','c@example.com','b@example.com','a@example.com']"),
      );
      assert.deepEqual(
        result.map((data: object) => ({ ...data })),
        [
          { suppressed: true, info: { reason: 'fail', timestamp: created } },
          unsuppressed,
          { suppressed: true, info: { reason: 'spam', timestamp: created } },
          // A duplicate input address maps to the same row again.
          { suppressed: true, info: { reason: 'fail', timestamp: created } },
        ],
      );
    });

    it('matches returned rows to inputs case-sensitively', async function () {
      Suppression.findAll.resolves({
        models: [row({ email: 'a@example.com', reason: 'spam', created_at: new Date() })],
      });

      const result = await list.getBulkSuppressionData(['A@example.com']);

      assert.deepEqual({ ...result[0] }, unsuppressed);
    });

    it('looks up an address holding a quote as written', async function () {
      await list.getBulkSuppressionData(["o'neil@example.com"]);

      sinon.assert.calledOnce(Suppression.findAll);
      assert.deepEqual(Suppression.findAll.getCall(0).args[0].filter.node, {
        email: { $in: ["o'neil@example.com"] },
      });
    });

    it('logs a query failure and reports every address unsuppressed', async function () {
      const failure = new Error('query failed');
      Suppression.findAll.rejects(failure);

      const result = await list.getBulkSuppressionData(['a@example.com', 'b@example.com']);

      assert.deepEqual(
        result.map((data: object) => ({ ...data })),
        [unsuppressed, unsuppressed],
      );
      sinon.assert.calledOnceWithExactly(loggedError, failure);
    });

    it('reports every address unsuppressed when one row fails to map', async function () {
      Suppression.findAll.resolves({
        models: [
          row({ email: 'a@example.com', reason: 'spam', created_at: new Date() }),
          row({ email: 'b@example.com', reason: 'spam', created_at: 'not a date' }),
        ],
      });

      const result = await list.getBulkSuppressionData(['a@example.com', 'b@example.com']);

      assert.deepEqual(
        result.map((data: object) => ({ ...data })),
        [unsuppressed, unsuppressed],
      );
      sinon.assert.calledOnce(loggedError);
    });
  });

  describe('removeEmail', function () {
    it('removes the bounce, complaint and unsubscribe in order, then deletes the local row', async function () {
      assert.equal(await list.removeEmail('a@example.com'), true);

      sinon.assert.calledOnceWithExactly(apiClient.removeBounce, 'a@example.com');
      sinon.assert.calledOnceWithExactly(apiClient.removeComplaint, 'a@example.com');
      sinon.assert.calledOnceWithExactly(apiClient.removeUnsubscribe, 'a@example.com');
      sinon.assert.calledOnceWithExactly(Suppression.destroy, {
        destroyBy: { email: 'a@example.com' },
      });
      sinon.assert.callOrder(
        apiClient.removeBounce,
        apiClient.removeComplaint,
        apiClient.removeUnsubscribe,
        Suppression.destroy,
      );
    });

    it('waits for each provider removal before starting the next', async function () {
      const bounce = Promise.withResolvers<boolean>();
      apiClient.removeBounce.returns(bounce.promise);

      const removal = list.removeEmail('a@example.com');
      // Drain runnable continuations while the bounce removal stays pending.
      await setImmediate();
      sinon.assert.notCalled(apiClient.removeComplaint);

      bounce.resolve(true);
      assert.equal(await removal, true);
      sinon.assert.calledOnce(apiClient.removeComplaint);
    });

    it('stops at the first throwing provider removal, keeps the local row and returns false', async function () {
      const failure = new Error('complaint removal failed');
      apiClient.removeComplaint.rejects(failure);

      assert.equal(await list.removeEmail('a@example.com'), false);

      sinon.assert.calledOnce(apiClient.removeBounce);
      sinon.assert.notCalled(apiClient.removeUnsubscribe);
      sinon.assert.notCalled(Suppression.destroy);
      sinon.assert.calledOnceWithExactly(loggedError, failure);
    });

    it('ignores false provider results, deletes the local row and returns true', async function () {
      // Pinned defect: the Mailgun client reports an unconfigured or failed removal
      // by resolving false, which removeEmail does not check.
      apiClient.removeBounce.resolves(false);
      apiClient.removeComplaint.resolves(false);
      apiClient.removeUnsubscribe.resolves(false);

      assert.equal(await list.removeEmail('a@example.com'), true);

      sinon.assert.calledOnce(Suppression.destroy);
    });

    it('logs a local deletion failure and returns false after the provider removals', async function () {
      const failure = new Error('delete failed');
      Suppression.destroy.rejects(failure);

      assert.equal(await list.removeEmail('a@example.com'), false);

      sinon.assert.calledOnce(apiClient.removeUnsubscribe);
      sinon.assert.calledOnceWithExactly(loggedError, failure);
    });
  });

  describe('single provider removals', function () {
    for (const method of ['removeUnsubscribe', 'removeComplaint'] as const) {
      it(`${method} resolves undefined after the provider call and leaves the local row`, async function () {
        assert.equal(await list[method]('a@example.com'), undefined);

        sinon.assert.calledOnceWithExactly(apiClient[method], 'a@example.com');
        sinon.assert.notCalled(Suppression.destroy);
        sinon.assert.notCalled(loggedError);
      });

      it(`${method} logs a provider failure and resolves false`, async function () {
        const failure = new Error('provider failed');
        apiClient[method].rejects(failure);

        assert.equal(await list[method]('a@example.com'), false);
        sinon.assert.calledOnceWithExactly(loggedError, failure);
      });
    }
  });

  describe('with the Mailgun client', function () {
    const DOMAIN = 'mg.example.com';
    let bulkEmail: unknown;

    function createListWithClient() {
      const client = new MailgunClient({
        config: { get: (key: string) => (key === 'bulkEmail' ? bulkEmail : undefined) },
        settings: { get: () => undefined },
      });
      return new MailgunEmailSuppressionList({ Suppression, apiClient: client });
    }

    beforeEach(function () {
      nock.disableNetConnect();
      bulkEmail = {
        mailgun: { apiKey: 'key', domain: DOMAIN, baseUrl: 'https://api.mailgun.net/v3' },
      };
    });

    afterEach(function () {
      nock.cleanAll();
      nock.enableNetConnect();
    });

    it('deletes the bounce, complaint and unsubscribe for the primary domain in order', async function () {
      const paths: string[] = [];
      nock('https://api.mailgun.net')
        .persist()
        .delete(/.*/)
        .reply(200, (uri) => {
          paths.push(uri);
          return { message: 'deleted' };
        });

      assert.equal(await createListWithClient().removeEmail('a+b@example.com'), true);

      assert.deepEqual(paths, [
        `/v3/${DOMAIN}/bounces/a%2Bb%40example.com`,
        `/v3/${DOMAIN}/complaints/a%2Bb%40example.com`,
        `/v3/${DOMAIN}/unsubscribes/a%2Bb%40example.com`,
      ]);
      sinon.assert.calledOnce(Suppression.destroy);
    });

    it('reports success and deletes the local row when the provider is unconfigured', async function () {
      // Pinned defect: no provider request is made, but removeEmail returns true.
      bulkEmail = undefined;

      assert.equal(await createListWithClient().removeEmail('a@example.com'), true);

      assert.equal(nock.pendingMocks().length, 0);
      sinon.assert.calledOnce(Suppression.destroy);
    });

    it('reports success and deletes the local row when provider deletions fail', async function () {
      // Pinned defect: the client logs each failed deletion and resolves false,
      // and removeEmail still returns true.
      const scope = nock('https://api.mailgun.net')
        .delete(/.*/)
        .times(3)
        .reply(500, { message: 'provider failed' });

      assert.equal(await createListWithClient().removeEmail('a@example.com'), true);

      assert.ok(scope.isDone());
      assert.equal(loggedError.callCount, 3);
      sinon.assert.calledOnce(Suppression.destroy);
    });
  });

  describe('init', function () {
    let db: Knex;
    let subscribe: sinon.SinonStub;
    let eventOutbox: { emit: sinon.SinonStub };
    let sharedSuppression: ReturnType<typeof createSuppressionModel> & {
      transaction: <T>(fn: (transacting: Knex.Transaction) => Promise<T>) => Promise<T>;
    };

    function handlerFor(Event: unknown, index = 0): Handler {
      const calls = subscribe.getCalls().filter((call) => call.args[0] === Event);
      return calls[index].args[1];
    }

    function bounce(error: unknown) {
      return EmailBouncedEvent.create({
        email: 'a@example.com',
        memberId: 'member-id',
        emailId: 'email-id',
        emailRecipientId: 'recipient-id',
        error: error as EmailBouncedEventType['error'],
        timestamp: new Date('2020-01-01T00:00:00Z'),
      });
    }

    beforeEach(function () {
      // A real connection, so the handler's transaction and savepoint are Knex's own.
      db = createKnex({
        client: 'better-sqlite3',
        connection: { filename: ':memory:' },
        pool: { min: 1, max: 1 },
        useNullAsDefault: true,
      });
      // Capture handlers rather than installing them on the shared bus.
      subscribe = sandbox.stub(DomainEvents, 'subscribe');
      eventOutbox = { emit: sinon.stub().resolves() };
      // The shared model is a Bookshelf model class, so the replacement is a function.
      sharedSuppression = Object.assign(function SharedSuppression() {}, createSuppressionModel(), {
        transaction: <T>(fn: (transacting: Knex.Transaction) => Promise<T>) => db.transaction(fn),
      });
      sandbox.replace(models, 'Suppression', sharedSuppression);
    });

    afterEach(async function () {
      await db.destroy();
    });

    it('replaces the injected model with the shared Suppression model', async function () {
      assert.equal(list.Suppression, Suppression);
      await list.init({ eventOutbox });
      assert.equal(list.Suppression, sharedSuppression);
    });

    it('subscribes once to bounces and once to spam complaints', async function () {
      await list.init({ eventOutbox });

      sinon.assert.calledTwice(subscribe);
      assert.deepEqual(
        subscribe.getCalls().map((call) => call.args[0]),
        [EmailBouncedEvent, SpamComplaintEvent],
      );
      sinon.assert.notCalled(eventOutbox.emit);
    });

    it('subscribes again on every init', async function () {
      // Incidental, pinned so a change is deliberate: there is no guard or
      // unsubscribe, so each init adds two more handlers.
      await list.init({ eventOutbox });
      await list.init({ eventOutbox });

      sinon.assert.callCount(subscribe, 4);
      assert.notEqual(handlerFor(SpamComplaintEvent, 0), handlerFor(SpamComplaintEvent, 1));
    });

    it('stores a spam complaint, then emits a suppression event in the same transaction', async function () {
      await list.init({ eventOutbox });
      const timestamp = new Date('2020-01-01T00:00:00Z');

      await handlerFor(SpamComplaintEvent)(
        SpamComplaintEvent.create({
          email: 'a@example.com',
          memberId: 'member-id',
          emailId: 'email-id',
          timestamp,
        }),
      );

      sinon.assert.calledOnce(sharedSuppression.add);
      assert.deepEqual(sharedSuppression.add.firstCall.args[0], {
        email: 'a@example.com',
        email_id: 'email-id',
        reason: 'spam',
        created_at: timestamp,
      });
      sinon.assert.calledOnce(eventOutbox.emit);
      sinon.assert.callOrder(sharedSuppression.add, eventOutbox.emit);
      const [event, payload, { transacting }] = eventOutbox.emit.firstCall.args;
      assert.equal(event, EmailSuppressedEvent);
      assert.deepEqual(payload, {
        emailAddress: 'a@example.com',
        emailId: 'email-id',
        reason: 'spam',
        timestamp,
      });
      // The row is added in a savepoint of the transaction the event is emitted in.
      const savepoint = sharedSuppression.add.firstCall.args[1].transacting;
      assert.notEqual(savepoint, transacting);
      assert.equal(savepoint.parentTransaction, transacting);
      assert.equal(transacting.parentTransaction, undefined);
      sinon.assert.notCalled(loggedError);
    });

    it('handlers use the model current when the event arrives', async function () {
      await list.init({ eventOutbox });
      const later = { ...createSuppressionModel(), transaction: sharedSuppression.transaction };
      list.Suppression = later;

      await handlerFor(SpamComplaintEvent)(
        SpamComplaintEvent.create({ email: 'a@example.com', memberId: 'm', emailId: 'e' }),
      );

      sinon.assert.calledOnce(later.add);
      sinon.assert.notCalled(sharedSuppression.add);
    });

    for (const code of [605, 607]) {
      it(`stores and emits a bounce with Mailgun suppression code ${code}`, async function () {
        await list.init({ eventOutbox });
        const event = bounce({ code, message: 'suppressed' });

        await handlerFor(EmailBouncedEvent)(event);

        sinon.assert.calledOnce(sharedSuppression.add);
        assert.deepEqual(sharedSuppression.add.firstCall.args[0], {
          email: 'a@example.com',
          email_id: 'email-id',
          reason: 'bounce',
          created_at: event.timestamp,
        });
        sinon.assert.calledOnce(eventOutbox.emit);
        assert.deepEqual(eventOutbox.emit.firstCall.args[1], {
          emailAddress: 'a@example.com',
          emailId: 'email-id',
          reason: 'bounce',
          timestamp: event.timestamp,
        });
      });
    }

    for (const [label, error] of [
      ['no error', null],
      ['no code', { message: 'failed' }],
      ['a string code', { code: '605', message: 'failed' }],
      ['a fractional code', { code: 605.5, message: 'failed' }],
    ] as const) {
      it(`ignores a bounce with ${label}`, async function () {
        await list.init({ eventOutbox });

        await handlerFor(EmailBouncedEvent)(bounce(error));

        sinon.assert.notCalled(sharedSuppression.add);
        sinon.assert.notCalled(eventOutbox.emit);
      });
    }

    it('ignores an integer bounce code that does not identify an undeliverable address', async function () {
      await list.init({ eventOutbox });

      await handlerFor(EmailBouncedEvent)(
        bounce({ code: 554, enhancedCode: '5.7.1', message: '5.7.1 Message rejected as spam' }),
      );

      sinon.assert.notCalled(sharedSuppression.add);
      sinon.assert.notCalled(eventOutbox.emit);
    });

    for (const code of ['ER_DUP_ENTRY', 'SQLITE_CONSTRAINT']) {
      it(`still emits when the row already exists (${code})`, async function () {
        await list.init({ eventOutbox });
        sharedSuppression.add.rejects(Object.assign(new Error('duplicate'), { code }));

        await handlerFor(EmailBouncedEvent)(bounce({ code: 605, message: 'suppressed' }));

        sinon.assert.calledOnce(eventOutbox.emit);
        sinon.assert.calledOnce(loggedInfo);
        assert.match(loggedInfo.firstCall.args[0], /Re-emitting .* \(bounce\): a@example\.com/);
        sinon.assert.notCalled(loggedError);
      });
    }

    it('logs any other storage failure and does not emit', async function () {
      await list.init({ eventOutbox });
      const failure = Object.assign(new Error('storage failed'), { code: 'ER_LOCK_DEADLOCK' });
      sharedSuppression.add.rejects(failure);

      await handlerFor(SpamComplaintEvent)(
        SpamComplaintEvent.create({ email: 'a@example.com', memberId: 'm', emailId: 'e' }),
      );

      sinon.assert.calledOnceWithExactly(loggedError, failure);
      sinon.assert.notCalled(eventOutbox.emit);
    });

    describe('with a suppressions table', function () {
      // The stubbed model above cannot show what a rejected insert does to the
      // transaction, so these run the handler against SQLite with a unique email.
      const complaint = (timestamp: Date) =>
        SpamComplaintEvent.create({
          email: 'a@example.com',
          memberId: 'member-id',
          emailId: 'email-id',
          timestamp,
        });

      async function storedRows() {
        return await db('suppressions').select('email', 'reason', 'created_at');
      }

      beforeEach(async function () {
        await db.schema.createTable('suppressions', (table) => {
          table.string('email').notNullable().unique();
          table.string('email_id');
          table.string('reason').notNullable();
          table.string('created_at').notNullable();
        });
        sharedSuppression.add.callsFake(
          async (
            data: { email: string; email_id: string; reason: string; created_at: Date },
            { transacting }: { transacting: Knex.Transaction },
          ) => {
            await transacting('suppressions').insert({
              ...data,
              created_at: data.created_at.toISOString(),
            });
          },
        );
        await list.init({ eventOutbox });
      });

      it('commits the row once the event has been emitted', async function () {
        let rowsSeenByEmit: unknown[] = [];
        eventOutbox.emit.callsFake(
          async (_event, _payload, { transacting }: { transacting: Knex.Transaction }) => {
            rowsSeenByEmit = await transacting('suppressions').select('email');
          },
        );

        await handlerFor(SpamComplaintEvent)(complaint(new Date('2020-01-01T00:00:00Z')));

        assert.deepEqual(rowsSeenByEmit, [{ email: 'a@example.com' }]);
        assert.deepEqual(await storedRows(), [
          { email: 'a@example.com', reason: 'spam', created_at: '2020-01-01T00:00:00.000Z' },
        ]);
        sinon.assert.notCalled(loggedError);
      });

      it('rolls the row back when the event cannot be emitted', async function () {
        const failure = new Error('the delivery was not stored');
        eventOutbox.emit.rejects(failure);

        await handlerFor(SpamComplaintEvent)(complaint(new Date('2020-01-01T00:00:00Z')));

        assert.deepEqual(await storedRows(), []);
        sinon.assert.calledOnceWithExactly(loggedError, failure);
      });

      it('emits in a transaction that still works when the address is already suppressed', async function () {
        await db('suppressions').insert({
          email: 'a@example.com',
          email_id: 'earlier-email-id',
          reason: 'bounce',
          created_at: '1999-01-01T00:00:00.000Z',
        });
        let rowsSeenByEmit: unknown[] = [];
        eventOutbox.emit.callsFake(
          async (_event, _payload, { transacting }: { transacting: Knex.Transaction }) => {
            // A write, as the jobs outbox makes, in the transaction the insert failed in.
            await transacting('suppressions')
              .where({ email: 'a@example.com' })
              .update({ email_id: 'written-by-emit' });
            rowsSeenByEmit = await transacting('suppressions').select('email_id');
          },
        );

        await handlerFor(SpamComplaintEvent)(complaint(new Date('2020-01-01T00:00:00Z')));

        sinon.assert.calledOnce(eventOutbox.emit);
        assert.equal(eventOutbox.emit.firstCall.args[1].reason, 'spam');
        assert.deepEqual(rowsSeenByEmit, [{ email_id: 'written-by-emit' }]);
        // The earlier row keeps its reason and time, and the emitter's write is committed.
        assert.deepEqual(await db('suppressions').select(), [
          {
            email: 'a@example.com',
            email_id: 'written-by-emit',
            reason: 'bounce',
            created_at: '1999-01-01T00:00:00.000Z',
          },
        ]);
        sinon.assert.calledOnce(loggedInfo);
        sinon.assert.notCalled(loggedError);
      });
    });
  });
});
