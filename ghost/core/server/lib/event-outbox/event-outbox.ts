import errors from '@tryghost/errors';
import ObjectID from 'bson-objectid';
import type { Knex } from 'knex';
import { z } from 'zod';
import type { EventDefinition, EventPayload } from '#support/events';
import type { GhostEventBus } from '../../../site-dependencies';
import DeliverEventJob from './deliver-event-job';

export interface EventOutboxOptions {
  /** The jobs service, which stores each delivery as a job. */
  readonly jobsService: {
    dispatch(job: DeliverEventJob, options: { transacting: Knex.Transaction }): Promise<void>;
  };
  /** The event bus, which still delivers the event to its ordinary subscribers. */
  readonly eventBus: Pick<GhostEventBus, 'emit'>;
}

export interface EventOutboxEmitOptions {
  /** The transaction that makes the change the event reports. */
  readonly transacting: Knex.Transaction;
}

/** What an outbox subscriber is told about the delivery it is running. */
export interface OutboxDelivery {
  /**
   * Identifies the emit. It is stored with the delivery, so it is the same each time
   * the delivery runs. Every subscriber of the event gets the same id, so a key made
   * from it should include the subscriber's name.
   */
  readonly eventId: string;
}

/**
 * A subscriber of the event outbox.
 *
 * It does not run in a transaction: the outbox opens none around it, and the emitter's
 * has committed. A subscriber that needs one opens its own. `EventOutbox.deliver` says
 * why.
 *
 * A delivery counts as done when the subscriber returns, or its promise resolves. A
 * throw fails the delivery, and it may then run again, as it may after a restart. So a
 * subscriber must be safe to run more than once with the same payload and `eventId`:
 *
 * - Make the write one that is the same the second time, such as setting a flag. Then
 *   `delivery` is not needed.
 * - When calling a system that accepts a deduplication key, pass one built from
 *   `eventId` and the subscriber's name, so that system drops the repeat.
 * - For a write that is not the same the second time, such as inserting a row or adding
 *   to a counter, record `eventId` in the same transaction as the write and skip an id
 *   that is already recorded.
 */
export type OutboxEventHandler<E extends EventDefinition> = (
  payload: EventPayload<E>,
  delivery: OutboxDelivery,
) => Promise<void> | void;

interface Subscriber {
  readonly event: EventDefinition;
  readonly handler: (payload: never, delivery: OutboxDelivery) => Promise<void> | void;
}

/**
 * Emits events whose subscribers must run if the change they report was saved.
 *
 * `emit` dispatches one job per subscriber in the emitter's transaction, so the change
 * and its deliveries are saved or rolled back together, and the jobs service runs each
 * delivery after the commit. What that guarantees depends on how the jobs service is
 * configured: see "Events that must not be lost" in `docs/codebase/events.md`.
 */
export class EventOutbox {
  readonly #jobsService: EventOutboxOptions['jobsService'];
  readonly #eventBus: EventOutboxOptions['eventBus'];
  // By event name, then by subscriber name.
  readonly #subscribers = new Map<string, Map<string, Subscriber>>();

  constructor({ jobsService, eventBus }: EventOutboxOptions) {
    this.#jobsService = jobsService;
    this.#eventBus = eventBus;
  }

  /**
   * Registers a subscriber for an event. `subscriberName` is stored with each delivery,
   * so it must stay the same from one release to the next.
   */
  register<E extends EventDefinition>(
    event: E,
    subscriberName: string,
    handler: OutboxEventHandler<E>,
  ): void {
    let subscribers = this.#subscribers.get(event.name);
    if (!subscribers) {
      subscribers = new Map();
      this.#subscribers.set(event.name, subscribers);
    }
    if (subscribers.has(subscriberName)) {
      throw new errors.IncorrectUsageError({
        message: `An outbox subscriber named "${subscriberName}" is already registered for event "${event.name}".`,
      });
    }
    subscribers.set(subscriberName, { event, handler });
  }

  /**
   * Dispatches one delivery job per subscriber in `transacting`, then emits the event on
   * the event bus with the same transaction. Rejects, having dispatched nothing, when the
   * payload does not match the event's schema or would not be read back from JSON.
   */
  async emit<E extends EventDefinition>(
    event: E,
    payload: EventPayload<E>,
    options: EventOutboxEmitOptions,
  ): Promise<void> {
    // Checked at runtime as well, since JavaScript callers have no types.
    const transacting: Knex.Transaction | undefined = options?.transacting;
    if (!transacting) {
      throw new errors.IncorrectUsageError({
        message: `Event "${event.name}" was emitted through the event outbox without a transaction.`,
      });
    }

    const stored = this.#encode(event, payload);
    const eventId = new ObjectID().toHexString();
    for (const subscriber of this.#subscribers.get(event.name)?.keys() ?? []) {
      await this.#jobsService.dispatch(
        new DeliverEventJob({ eventId, event: event.name, subscriber, payload: stored }),
        { transacting },
      );
    }

    this.#eventBus.emit(event, payload, { transacting });
  }

  /**
   * Runs one delivery: decodes its payload and calls the subscriber it names, with the
   * id of the emit.
   *
   * The subscriber is deliberately not given a transaction. One opened here would stay
   * open for as long as the subscriber runs, and many subscribers call another system:
   * a payment provider, a webhook, an email service. The rows the transaction had
   * locked would then stay locked for as long as that system took to answer, and for
   * the length of its outage when it did not.
   *
   * It is still correct without one. A delivery is not marked as done here: the jobs
   * service removes the stored job only once this method has returned without throwing.
   * If the process stops before then, or the subscriber throws, the stored job is still
   * there and runs again, where the jobs service is set up to keep it (see "What it
   * guarantees" in `docs/codebase/events.md`). The price is that a subscriber can run
   * more than once for one emit, which is why it must be safe to repeat and is given
   * `eventId` to help.
   */
  async deliver(job: DeliverEventJob): Promise<void> {
    const subscriber = this.#subscribers.get(job.event)?.get(job.subscriber);
    if (!subscriber) {
      throw new errors.IncorrectUsageError({
        message: `No outbox subscriber named "${job.subscriber}" is registered for event "${job.event}"; failing delivery.`,
      });
    }
    const payload: unknown = z.decode(subscriber.event.schema, job.payload);
    await subscriber.handler(payload as never, { eventId: job.eventId });
  }

  // The payload as a job stores it. A payload that could not be read back is rejected
  // here, in the emitter, where the transaction can still roll back.
  #encode<E extends EventDefinition>(event: E, payload: EventPayload<E>): unknown {
    const encoded = z.safeEncode(event.schema, payload);
    if (!encoded.success) {
      throw new errors.IncorrectUsageError({
        message: `Invalid payload for event "${event.name}".`,
        err: encoded.error,
      });
    }
    const json = JSON.stringify(encoded.data);
    const stored: unknown = json === undefined ? undefined : JSON.parse(json);
    const decoded = z.safeDecode(event.schema, stored);
    if (!decoded.success) {
      throw new errors.IncorrectUsageError({
        message: `The payload of event "${event.name}" cannot be read back from JSON. Use a codec in its schema for a value JSON cannot hold, such as a date.`,
        err: decoded.error,
      });
    }
    return stored;
  }
}
