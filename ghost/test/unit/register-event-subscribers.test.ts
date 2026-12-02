import assert from 'node:assert/strict';
import { EventBus } from '#support/events';
import { registerInInitServices } from '../../core/register-event-subscribers';

describe('register-event-subscribers', function () {
  it('accepts the event bus during initServices registration', function () {
    const eventBus = new EventBus({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
    });

    assert.doesNotThrow(() => registerInInitServices({ eventBus }));
  });
});
