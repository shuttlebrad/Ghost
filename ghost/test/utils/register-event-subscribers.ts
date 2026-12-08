import sinon from 'sinon';
import { EventBus } from '#foundation/events';
import type { RegisterInInitServicesDependencies } from '../../core/register-event-subscribers';
import { EventOutbox } from '../../core/server/lib/event-outbox/event-outbox';

type RegistrationLogger = { error: sinon.SinonStub; warn: sinon.SinonStub };

export function createRegistrationEventBus(): {
  eventBus: EventBus;
  logger: RegistrationLogger;
} {
  const logger = {
    error: sinon.stub(),
    warn: sinon.stub(),
  };
  const eventBus = new EventBus({
    logger,
    afterCommit: (_tx, fn) => fn(),
    testHelpers: true,
  });

  return { eventBus, logger };
}

export function createInitServicesDeps(
  overrides: Partial<RegisterInInitServicesDependencies> = {},
): {
  deps: RegisterInInitServicesDependencies;
  eventBus: EventBus;
  logger: RegistrationLogger;
} {
  const { eventBus, logger } = createRegistrationEventBus();
  const deps: RegisterInInitServicesDependencies = {
    eventBus,
    // A real outbox, so a subscriber name registered twice for an event fails the test.
    eventOutbox: new EventOutbox({
      jobsService: { dispatch: sinon.stub().resolves() },
      eventBus: overrides.eventBus ?? eventBus,
    }),
    lastSeenAtUpdater: {
      handleMemberComment: sinon.stub().resolves(),
    },
    membersApi: {
      handleEmailSuppressed: sinon.stub().resolves(),
    },
    ...overrides,
  };

  return { deps, eventBus: deps.eventBus, logger };
}
