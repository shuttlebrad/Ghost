import assert from 'node:assert/strict';
import sinon from 'sinon';
import { registerInInitServices } from '../../../core/register-event-subscribers';
import {
  assertUniqueStaticEventNames,
  coreRoot,
  scanGhostCore,
} from '../../utils/event-definition-scanner';
import {
  createInitServicesDeps,
  createRegistrationEventBus,
} from '../../utils/register-event-subscribers';

const EVENTS_WITHOUT_SUBSCRIBERS = new Set<string>([]);

// Scanning Core takes over a second, so it is done while the file loads and not inside the
// test, where it would count against the test's timeout.
const definedEvents = scanGhostCore(coreRoot);

describe('register-event-subscribers (completeness)', function () {
  afterEach(function () {
    sinon.restore();
  });

  it('accounts for every defined typed event in registration or the explicit no-subscriber list', function () {
    assertUniqueStaticEventNames(definedEvents);
    const definedNames = definedEvents.map((def) => def.name!);
    assert.ok(definedNames.includes('member.commented'), 'the scan finds defined typed events');
    assert.ok(definedNames.includes('email.suppressed'), 'the scan finds outbox events');

    const { eventBus } = createRegistrationEventBus();
    const { deps } = createInitServicesDeps({ eventBus });
    const registerSpy = sinon.spy(eventBus, 'register');
    const outboxRegisterSpy = sinon.spy(deps.eventOutbox, 'register');

    // Call every boot registration phase here so completeness covers every phase.
    registerInInitServices(deps);

    // An event counts as registered when it has a subscriber on the bus or on the outbox.
    const registeredNames = new Set<string>();
    for (const call of registerSpy.getCalls()) {
      registeredNames.add(call.args[0].name);
    }
    // The outbox here is a real one, so a subscriber name registered twice for an event
    // has already thrown from the registration above.
    for (const call of outboxRegisterSpy.getCalls()) {
      registeredNames.add(call.args[0].name);
    }
    assert.ok(registeredNames.has('email.suppressed'), 'outbox subscribers count as registered');

    for (const name of definedNames) {
      assert.notEqual(
        registeredNames.has(name),
        EVENTS_WITHOUT_SUBSCRIBERS.has(name),
        `Event "${name}" must be either registered with a subscriber or listed in EVENTS_WITHOUT_SUBSCRIBERS`,
      );
    }

    const definedSet = new Set(definedNames);
    for (const name of EVENTS_WITHOUT_SUBSCRIBERS) {
      assert.ok(
        definedSet.has(name),
        `EVENTS_WITHOUT_SUBSCRIBERS entry "${name}" does not match any defined event`,
      );
    }
  });
});
