import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import createKnex, { type Knex } from 'knex';
import sinon from 'sinon';
import { z } from 'zod';
import { EventBus } from '#foundation/events';
import { defineEvent, type EventPayload } from '#support/events';
import { JobsBackendBase } from '@tryghost/adapter-base-jobs';
import type { DispatchEnvelope, JobsStartOptions } from '@tryghost/adapter-base-jobs';
import { afterCommit } from '../../../../../core/server/lib/after-commit';
import DeliverEventJob from '../../../../../core/server/lib/event-outbox/deliver-event-job';
import { EventOutbox } from '../../../../../core/server/lib/event-outbox/event-outbox';
import { JobsService } from '../../../../../core/server/services/jobs-service/jobs-service';
import { createLoggingFake } from '../../../../utils/logging-utils';

// Stored as text, read as a Date. It also reads a Date, which is what an emitter passes.
const JsonDate = z.codec(z.union([z.iso.datetime(), z.date()]), z.date(), {
  decode: (value) => new Date(value),
  encode: (date) => date.toISOString(),
});

const ThingHappened = defineEvent({
  name: 'thing.happened',
  schema: z.object({ thingId: z.string(), at: JsonDate }),
});

const OtherThingHappened = defineEvent({
  name: 'other_thing.happened',
  schema: z.object({ thingId: z.string() }),
});

// A date with no codec: it is stored as text and cannot be read back.
const UnstorableHappened = defineEvent({
  name: 'unstorable.happened',
  schema: z.object({ at: z.date() }),
});

const payload: EventPayload<typeof ThingHappened> = {
  thingId: 'thing-1',
  at: new Date('2026-01-01T00:00:00.000Z'),
};

function job(overrides: Partial<ConstructorParameters<typeof DeliverEventJob>[0]> = {}) {
  return new DeliverEventJob({
    eventId: 'event-1',
    event: 'thing.happened',
    subscriber: 'things.react',
    payload: { thingId: 'thing-1', at: '2026-01-01T00:00:00.000Z' },
    ...overrides,
  });
}

// Runs each job as it is handed over, as the in-memory backend does on its queue.
class ImmediateBackend extends JobsBackendBase {
  readonly deliveries: Promise<unknown>[] = [];
  #processor: JobsStartOptions['processor'] | undefined;

  start({ processor }: JobsStartOptions): void {
    this.#processor = processor;
  }

  enqueue(_id: string, envelope: DispatchEnvelope): void {
    assert.ok(this.#processor, 'the backend is started');
    this.deliveries.push(Promise.resolve(this.#processor(envelope.payload.job)).catch(() => {}));
  }

  scheduleRecurring(): void {}

  shutdown(): void {}
}

describe('EventOutbox', function () {
  let db: Knex;

  beforeEach(function () {
    // A real connection, so the transactions below commit and roll back as Knex's do.
    db = createKnex({
      client: 'better-sqlite3',
      connection: { filename: ':memory:' },
      pool: { min: 1, max: 1 },
      useNullAsDefault: true,
    });
  });

  afterEach(async function () {
    sinon.restore();
    await db.destroy();
  });

  function createOutbox() {
    const dispatch = sinon.stub().resolves();
    const emit = sinon.stub();
    const eventOutbox = new EventOutbox({ jobsService: { dispatch }, eventBus: { emit } });
    return { eventOutbox, dispatch, emit };
  }

  describe('register', function () {
    it('rejects a second subscriber with the same name for the same event', function () {
      const { eventOutbox } = createOutbox();
      eventOutbox.register(ThingHappened, 'things.react', () => {});

      assert.throws(
        () => eventOutbox.register(ThingHappened, 'things.react', () => {}),
        /"things\.react" is already registered for event "thing\.happened"/,
      );
    });

    it('accepts the same subscriber name for another event', function () {
      const { eventOutbox } = createOutbox();
      eventOutbox.register(ThingHappened, 'things.react', () => {});

      eventOutbox.register(OtherThingHappened, 'things.react', () => {});
    });
  });

  describe('emit', function () {
    it('dispatches one job per subscriber in the transaction, then emits on the bus with it', async function () {
      const { eventOutbox, dispatch, emit } = createOutbox();
      eventOutbox.register(ThingHappened, 'things.react', () => {});
      eventOutbox.register(ThingHappened, 'things.notify', () => {});
      eventOutbox.register(OtherThingHappened, 'things.other', () => {});

      await db.transaction(async (transacting) => {
        await eventOutbox.emit(ThingHappened, payload, { transacting });

        sinon.assert.calledTwice(dispatch);
        const jobs: DeliverEventJob[] = dispatch.getCalls().map((call) => call.args[0]);
        for (const [index, subscriber] of ['things.react', 'things.notify'].entries()) {
          assert.ok(jobs[index] instanceof DeliverEventJob);
          assert.equal(jobs[index].event, 'thing.happened');
          assert.equal(jobs[index].subscriber, subscriber);
          // Stored as the schema encodes it: the date is text.
          assert.deepEqual(jobs[index].payload, {
            thingId: 'thing-1',
            at: '2026-01-01T00:00:00.000Z',
          });
          assert.equal(dispatch.getCall(index).args[1].transacting, transacting);
        }
        assert.match(jobs[0].eventId, /^[0-9a-f]{24}$/);
        assert.equal(jobs[1].eventId, jobs[0].eventId, 'one id per emit');

        sinon.assert.calledOnceWithExactly(emit, ThingHappened, sinon.match.same(payload), {
          transacting,
        });
        sinon.assert.callOrder(dispatch, emit);
      });
    });

    it('gives each emit its own id', async function () {
      const { eventOutbox, dispatch } = createOutbox();
      eventOutbox.register(ThingHappened, 'things.react', () => {});

      await db.transaction(async (transacting) => {
        await eventOutbox.emit(ThingHappened, payload, { transacting });
        await eventOutbox.emit(ThingHappened, payload, { transacting });
      });

      assert.notEqual(dispatch.firstCall.args[0].eventId, dispatch.secondCall.args[0].eventId);
    });

    it('emits on the bus when the event has no outbox subscriber', async function () {
      const { eventOutbox, dispatch, emit } = createOutbox();

      await db.transaction(async (transacting) => {
        await eventOutbox.emit(ThingHappened, payload, { transacting });
      });

      sinon.assert.notCalled(dispatch);
      sinon.assert.calledOnce(emit);
    });

    it('rejects an emit without a transaction and dispatches nothing', async function () {
      const { eventOutbox, dispatch, emit } = createOutbox();
      eventOutbox.register(ThingHappened, 'things.react', () => {});

      for (const options of [undefined, {}]) {
        await assert.rejects(
          // @ts-expect-error The types require the transaction; JavaScript callers have none.
          eventOutbox.emit(ThingHappened, payload, options),
          /"thing\.happened" was emitted through the event outbox without a transaction/,
        );
      }

      sinon.assert.notCalled(dispatch);
      sinon.assert.notCalled(emit);
    });

    it('rejects a payload that does not match the schema and dispatches nothing', async function () {
      const { eventOutbox, dispatch, emit } = createOutbox();
      eventOutbox.register(ThingHappened, 'things.react', () => {});

      await db.transaction(async (transacting) => {
        await assert.rejects(
          eventOutbox.emit(
            ThingHappened,
            // @ts-expect-error The id is not a string.
            { thingId: 1, at: payload.at },
            { transacting },
          ),
          /Invalid payload for event "thing\.happened"/,
        );
      });

      sinon.assert.notCalled(dispatch);
      sinon.assert.notCalled(emit);
    });

    it('rejects a payload that could not be read back from JSON', async function () {
      const { eventOutbox, dispatch, emit } = createOutbox();
      eventOutbox.register(UnstorableHappened, 'things.react', () => {});

      await db.transaction(async (transacting) => {
        await assert.rejects(
          eventOutbox.emit(UnstorableHappened, { at: new Date() }, { transacting }),
          /"unstorable\.happened" cannot be read back from JSON/,
        );
      });

      sinon.assert.notCalled(dispatch);
      sinon.assert.notCalled(emit);
    });

    it('rejects, without emitting on the bus, when a job cannot be dispatched', async function () {
      const { eventOutbox, dispatch, emit } = createOutbox();
      eventOutbox.register(ThingHappened, 'things.react', () => {});
      const failure = new Error('the row was not written');
      dispatch.rejects(failure);

      await db.transaction(async (transacting) => {
        await assert.rejects(
          eventOutbox.emit(ThingHappened, payload, { transacting }),
          (error) => error === failure,
        );
      });

      sinon.assert.notCalled(emit);
    });
  });

  describe('deliver', function () {
    it('decodes the stored payload and calls the subscriber the job names', async function () {
      const { eventOutbox } = createOutbox();
      const react = sinon.stub().resolves();
      const notify = sinon.stub().resolves();
      const other = sinon.stub().resolves();
      eventOutbox.register(ThingHappened, 'things.react', react);
      eventOutbox.register(ThingHappened, 'things.notify', notify);
      eventOutbox.register(OtherThingHappened, 'things.react', other);

      // As the jobs service rebuilds a job: from its JSON.
      await eventOutbox.deliver(new DeliverEventJob(JSON.parse(JSON.stringify(job()))));

      sinon.assert.calledOnceWithExactly(react, payload, { eventId: 'event-1' });
      assert.ok(react.firstCall.args[0].at instanceof Date);
      sinon.assert.notCalled(notify);
      sinon.assert.notCalled(other);
    });

    it('gives the subscriber the same event id each time a delivery runs', async function () {
      const { eventOutbox } = createOutbox();
      const react = sinon.stub().resolves();
      eventOutbox.register(ThingHappened, 'things.react', react);
      const stored = JSON.stringify(job({ eventId: 'event-7' }));

      await eventOutbox.deliver(new DeliverEventJob(JSON.parse(stored)));
      await eventOutbox.deliver(new DeliverEventJob(JSON.parse(stored)));

      sinon.assert.calledTwice(react);
      assert.deepEqual(react.firstCall.args[1], { eventId: 'event-7' });
      assert.deepEqual(react.secondCall.args[1], { eventId: 'event-7' });
    });

    it('calls a subscriber that takes only the payload', async function () {
      const { eventOutbox } = createOutbox();
      const received: EventPayload<typeof ThingHappened>[] = [];
      eventOutbox.register(ThingHappened, 'things.react', (event) => {
        received.push(event);
      });

      await eventOutbox.deliver(job());

      assert.deepEqual(received, [payload]);
    });

    it('waits for the subscriber and rejects with its failure', async function () {
      const { eventOutbox } = createOutbox();
      const failure = new Error('subscriber failed');
      eventOutbox.register(ThingHappened, 'things.react', async () => {
        await wait(1);
        throw failure;
      });

      await assert.rejects(eventOutbox.deliver(job()), (error) => error === failure);
    });

    it('fails a delivery that names an unknown subscriber', async function () {
      const { eventOutbox } = createOutbox();
      const react = sinon.stub();
      eventOutbox.register(ThingHappened, 'things.react', react);

      await assert.rejects(
        eventOutbox.deliver(job({ subscriber: 'things.renamed' })),
        /No outbox subscriber named "things\.renamed" is registered for event "thing\.happened"/,
      );
      sinon.assert.notCalled(react);
    });

    it('fails a delivery that names an unknown event', async function () {
      const { eventOutbox } = createOutbox();
      const react = sinon.stub();
      eventOutbox.register(ThingHappened, 'things.react', react);

      await assert.rejects(
        eventOutbox.deliver(job({ event: 'thing.renamed' })),
        /No outbox subscriber named "things\.react" is registered for event "thing\.renamed"/,
      );
      sinon.assert.notCalled(react);
    });

    it('fails a delivery whose stored payload no longer matches the schema', async function () {
      const { eventOutbox } = createOutbox();
      const react = sinon.stub();
      eventOutbox.register(ThingHappened, 'things.react', react);

      await assert.rejects(eventOutbox.deliver(job({ payload: { thingId: 'thing-1' } })));
      sinon.assert.notCalled(react);
    });
  });

  describe('with the jobs service and the event bus', function () {
    // The jobs outbox is off here, as it is by default: a job is handed to the backend
    // once the emitter's transaction commits.
    async function createWired() {
      const logging = createLoggingFake();
      const backend = new ImmediateBackend();
      const jobsService = new JobsService({ backend, logging });
      const eventBus = new EventBus({ logger: logging, afterCommit, testHelpers: true });
      const eventOutbox = new EventOutbox({ jobsService, eventBus });
      jobsService.handle(DeliverEventJob, (delivery) => eventOutbox.deliver(delivery));
      await jobsService.start();

      const outboxSubscriber = sinon.stub().resolves();
      const busSubscriber = sinon.stub();
      eventOutbox.register(ThingHappened, 'things.react', outboxSubscriber);
      eventBus.register(ThingHappened, busSubscriber);

      async function settled() {
        // Past the commit's own promise callbacks, then the deliveries they started.
        await wait(20);
        await Promise.all(backend.deliveries);
        await eventBus.forTests().allSettled();
      }

      return { eventOutbox, logging, backend, outboxSubscriber, busSubscriber, settled };
    }

    it('delivers to outbox and bus subscribers once the transaction commits, not before', async function () {
      const { eventOutbox, logging, outboxSubscriber, busSubscriber, settled } =
        await createWired();

      await db.transaction(async (transacting) => {
        await eventOutbox.emit(ThingHappened, payload, { transacting });
        await wait(20);
        sinon.assert.notCalled(outboxSubscriber);
        sinon.assert.notCalled(busSubscriber);
      });
      await settled();

      // The outbox subscriber gets the payload as it was stored and read back, and the
      // id of the emit.
      sinon.assert.calledOnceWithExactly(outboxSubscriber, payload, {
        eventId: sinon.match(/^[0-9a-f]{24}$/),
      });
      assert.notEqual(outboxSubscriber.firstCall.args[0], payload);
      // The bus subscriber gets the object that was emitted.
      sinon.assert.calledOnceWithExactly(busSubscriber, sinon.match.same(payload));
      sinon.assert.notCalled(logging.warn);
      sinon.assert.notCalled(logging.error);
    });

    it('gives every subscriber of one emit the same event id, and another emit a different one', async function () {
      const { eventOutbox, outboxSubscriber, settled } = await createWired();
      const second = sinon.stub().resolves();
      eventOutbox.register(ThingHappened, 'things.notify', second);

      await db.transaction(async (transacting) => {
        await eventOutbox.emit(ThingHappened, payload, { transacting });
      });
      await db.transaction(async (transacting) => {
        await eventOutbox.emit(ThingHappened, payload, { transacting });
      });
      await settled();

      sinon.assert.calledTwice(outboxSubscriber);
      sinon.assert.calledTwice(second);
      const idsFor = (subscriber: sinon.SinonStub) =>
        subscriber.getCalls().map((call) => call.args[1].eventId);
      assert.deepEqual(idsFor(outboxSubscriber), idsFor(second));
      assert.notEqual(idsFor(second)[0], idsFor(second)[1]);
    });

    it('delivers nothing when the transaction rolls back', async function () {
      const { eventOutbox, backend, outboxSubscriber, busSubscriber, settled } =
        await createWired();

      await assert.rejects(
        db.transaction(async (transacting) => {
          await eventOutbox.emit(ThingHappened, payload, { transacting });
          throw new Error('roll back');
        }),
        /roll back/,
      );
      await settled();

      assert.equal(backend.deliveries.length, 0);
      sinon.assert.notCalled(outboxSubscriber);
      sinon.assert.notCalled(busSubscriber);
    });

    it('fails the job, and logs it, when the subscriber throws', async function () {
      const { eventOutbox, logging, outboxSubscriber, busSubscriber, settled } =
        await createWired();
      const failure = new Error('subscriber failed');
      outboxSubscriber.rejects(failure);

      await db.transaction(async (transacting) => {
        await eventOutbox.emit(ThingHappened, payload, { transacting });
      });
      await settled();

      sinon.assert.calledOnce(outboxSubscriber);
      sinon.assert.calledOnce(busSubscriber);
      sinon.assert.calledOnce(logging.error);
      assert.equal(logging.error.firstCall.args[0], failure);
    });
  });
});
