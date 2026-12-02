import errors from '@tryghost/errors';
import { EventBus, type AfterCommitFn, type EventBusLogger } from '#support/events';

export interface EventBusInitOptions {
  readonly logger: EventBusLogger;
  readonly afterCommit: AfterCommitFn;
}

let instance: EventBus | undefined;

/**
 * Initializes the process-wide typed event bus.
 *
 * A second call (in-process reboot in test harnesses) clears registered
 * subscribers and returns the existing instance, ignoring the `logger` and
 * `afterCommit` arguments passed to it.
 */
export function init({ logger, afterCommit }: EventBusInitOptions): EventBus {
  if (instance) {
    instance.clearSubscribers();
    return instance;
  }

  instance = new EventBus({
    logger,
    afterCommit,
    testHelpers: process.env.NODE_ENV?.startsWith('test') ?? false,
  });

  return instance;
}

/**
 * Reports whether `init()` has initialized the event bus in this process.
 */
export function isInitialized(): boolean {
  return instance !== undefined;
}

/**
 * Returns the initialized typed event bus instance.
 *
 * Throws `IncorrectUsageError` if called before `init()`.
 */
export function getInstance(): EventBus {
  if (!instance) {
    throw new errors.IncorrectUsageError({
      message: 'Event bus used before init(). Call init() from boot first.',
    });
  }
  return instance;
}
