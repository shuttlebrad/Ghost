import { Job } from '../../services/jobs-service/job';

export interface DeliverEventJobData {
  eventId: string;
  event: string;
  subscriber: string;
  payload: unknown;
}

/**
 * One event for one subscriber of the event outbox. `EventOutbox.emit` dispatches one
 * per subscriber, and `EventOutbox.deliver` runs it.
 */
export default class DeliverEventJob extends Job {
  static type = 'deliver-event';
  // An outbox subscriber must be safe to run more than once, so a delivery
  // runs again when a restart cut it short and when its subscriber threw.
  static replayAfterRestart = true;
  static retryAfterFailure = true;

  /** The same for every subscriber's job from one emit. */
  readonly eventId: string;
  /** The event's name. */
  readonly event: string;
  /** The name the subscriber was registered under. */
  readonly subscriber: string;
  /** The payload as the event's schema encodes it, which is JSON. */
  readonly payload: unknown;

  constructor({ eventId, event, subscriber, payload }: DeliverEventJobData) {
    super();
    this.eventId = eventId;
    this.event = event;
    this.subscriber = subscriber;
    this.payload = payload;
  }
}
