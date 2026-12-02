import assert from 'node:assert/strict';
import sinon from 'sinon';
import { EventBus } from '#support/events';
import { registerInInitServices } from '../../core/register-event-subscribers';
import {
  MemberCommentEvent,
  type MemberCommentEventPayload,
} from '../../core/shared/events/member-comment-event';
import {
  assertUniqueStaticEventNames,
  coreRoot,
  scanGhostCore,
} from '../utils/event-inventory-scanner';

const EVENTS_WITHOUT_SUBSCRIBERS = new Set<string>([]);

describe('register-event-subscribers', function () {
  afterEach(function () {
    sinon.restore();
  });

  it('registers MemberCommentEvent and forwards the original payload to lastSeenAtUpdater', async function () {
    const eventBus = new EventBus({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const lastSeenAtUpdater = {
      handleMemberComment: sinon.stub().resolves(),
    };

    registerInInitServices({ eventBus, lastSeenAtUpdater });

    const payload: MemberCommentEventPayload = {
      memberId: 'member-1',
      postId: 'post-1',
      commentId: 'comment-1',
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
    };
    eventBus.emit(MemberCommentEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      lastSeenAtUpdater.handleMemberComment,
      sinon.match.same(payload),
    );
  });

  it('accounts for every defined typed event in registration or the explicit no-subscriber list', function () {
    const { definedEvents } = scanGhostCore(coreRoot);
    assertUniqueStaticEventNames(definedEvents);
    const definedNames = definedEvents.map((def) => def.name!);
    assert.ok(definedNames.length > 0, 'the scan finds defined typed events');
    assert.ok(definedNames.includes('member.commented'));

    const eventBus = new EventBus({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
    });
    const registerSpy = sinon.spy(eventBus, 'register');
    const lastSeenAtUpdater = {
      handleMemberComment: sinon.stub().resolves(),
    };

    // Call every boot registration phase here as slices add them (e.g.
    // registerInInitCore / registerInInitBackgroundServices), or the
    // completeness check below will flag their events as unregistered.
    registerInInitServices({ eventBus, lastSeenAtUpdater });

    const registeredNames = new Set<string>();
    for (const call of registerSpy.getCalls()) {
      const [eventDef, phases] = call.args;
      if (phases.afterCommit && phases.afterCommit.length > 0) {
        registeredNames.add(eventDef.name);
      }
    }

    for (const name of definedNames) {
      const isRegistered = registeredNames.has(name);
      const isListedWithoutSubscribers = EVENTS_WITHOUT_SUBSCRIBERS.has(name);
      assert.notEqual(
        isRegistered,
        isListedWithoutSubscribers,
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
