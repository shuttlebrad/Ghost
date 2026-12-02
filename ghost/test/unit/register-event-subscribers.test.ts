import assert from 'node:assert/strict';
import type { Knex } from 'knex';
import sinon from 'sinon';
import { EventBus } from '#support/events';
import {
  registerInInitCoreSettings,
  registerInInitServices,
} from '../../core/register-event-subscribers';
import {
  SettingsAddedEvent,
  SettingsDeletedEvent,
  type SettingsAddedEventPayload,
  type SettingsDeletedEventPayload,
} from '../../core/server/models/events/settings-events';
import {
  SegmentAddedEvent,
  SegmentDeletedEvent,
  SegmentEditedEvent,
  type SegmentAddedEventPayload,
  type SegmentDeletedEventPayload,
  type SegmentEditedEventPayload,
} from '../../core/server/services/segments/events';
import { SegmentId, SegmentSlug } from '../../core/server/services/segments/models';
import {
  EmailSuppressedEvent,
  type EmailSuppressedEventPayload,
} from '../../core/shared/events/email-suppressed-event';
import {
  MemberCommentEvent,
  type MemberCommentEventPayload,
} from '../../core/shared/events/member-comment-event';
import type { RequestContext } from '../../core/shared/request-context';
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

  it('registers SettingsAddedEvent and forwards payloads to settingsCache.handleSettingAdded', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const settingsCache = {
      handleSettingAdded: sinon.stub(),
      handleSettingDeleted: sinon.stub(),
    };

    registerInInitCoreSettings({ eventBus, settingsCache });

    const payload = {
      key: 'title',
      model: {
        attributes: { key: 'title', value: 'Ghost' },
        _previousAttributes: {},
        get: (k: string) => (k === 'key' ? 'title' : 'Ghost'),
        previous: () => undefined,
        toJSON: () => ({ key: 'title', value: 'Ghost' }),
      },
      options: { context: { internal: true } },
    } as SettingsAddedEventPayload;

    eventBus.emit(SettingsAddedEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(settingsCache.handleSettingAdded, sinon.match.same(payload));

    const deletedPayload = {
      ...payload,
      _previousAttributes: { key: 'title', value: 'Ghost' },
    } as unknown as SettingsDeletedEventPayload;
    eventBus.emit(SettingsDeletedEvent, deletedPayload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      settingsCache.handleSettingDeleted,
      sinon.match.same(deletedPayload),
    );
  });

  it('registers MemberCommentEvent and forwards the original payload to lastSeenAtUpdater', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const lastSeenAtUpdater = {
      handleMemberComment: sinon.stub().resolves(),
    };
    const membersApi = {
      handleEmailSuppressed: sinon.stub().resolves(),
    };

    registerInInitServices({
      eventBus,
      lastSeenAtUpdater,
      membersApi,
      recordSegmentChanges: sinon.stub().resolves(),
    });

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

  it('registers EmailSuppressedEvent in transaction, forwards payload to membersApi, and skips afterCommit on rejection', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const lastSeenAtUpdater = {
      handleMemberComment: sinon.stub().resolves(),
    };
    const membersApi = {
      handleEmailSuppressed: sinon.stub().resolves(),
    };

    registerInInitServices({
      eventBus,
      lastSeenAtUpdater,
      membersApi,
      recordSegmentChanges: sinon.stub().resolves(),
    });

    const trx = { executionPromise: Promise.resolve() } as unknown as Knex.Transaction;
    const payload: EmailSuppressedEventPayload = {
      emailAddress: 'member@example.com',
      emailId: 'email-1',
      reason: 'bounce',
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
    };
    await eventBus.emitInTransaction(EmailSuppressedEvent, payload, { transacting: trx });
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      membersApi.handleEmailSuppressed,
      sinon.match.same(payload),
      {
        transacting: sinon.match.same(trx),
      },
    );

    const afterCommitSpy = sinon.stub();
    eventBus.register(EmailSuppressedEvent, { afterCommit: [afterCommitSpy] });
    const failure = new Error('member update failed');
    membersApi.handleEmailSuppressed.rejects(failure);

    await assert.rejects(
      () => eventBus.emitInTransaction(EmailSuppressedEvent, payload, { transacting: trx }),
      (err) => err === failure,
    );
    await eventBus.forTests().allSettled();
    sinon.assert.notCalled(afterCommitSpy);
  });

  it('forwards segment change events to recordSegmentChanges in transaction and defaults absent context', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const lastSeenAtUpdater = {
      handleMemberComment: sinon.stub().resolves(),
    };
    const membersApi = {
      handleEmailSuppressed: sinon.stub().resolves(),
    };
    const recordSegmentChanges = sinon.stub().resolves();

    registerInInitServices({ eventBus, lastSeenAtUpdater, membersApi, recordSegmentChanges });

    const baseSegment = {
      id: SegmentId.parse('segment-1'),
      name: 'Paid Members',
      slug: SegmentSlug.parse('paid-members'),
      filter: 'status:paid',
      created_at: new Date('2026-01-01T00:00:00Z'),
      updated_at: new Date('2026-01-01T00:00:00Z'),
    };
    const editedSegment = {
      ...baseSegment,
      name: 'VIP Members',
      updated_at: new Date('2026-01-02T00:00:00Z'),
    };
    const trx = { executionPromise: Promise.resolve() } as unknown as Knex.Transaction;
    const context: RequestContext = { actor: { id: 'user-1', type: 'user' } };

    const addedPayload: SegmentAddedEventPayload = {
      type: 'SegmentAdded',
      verb: 'added',
      next: baseSegment,
    };
    await eventBus.emitInTransaction(SegmentAddedEvent, addedPayload, {
      transacting: trx,
      context,
    });
    sinon.assert.calledOnceWithExactly(
      recordSegmentChanges,
      sinon.match.same(trx),
      sinon.match.same(context),
      sinon.match.same(addedPayload),
    );

    const editedPayload: SegmentEditedEventPayload = {
      type: 'SegmentEdited',
      verb: 'edited',
      previous: baseSegment,
      next: editedSegment,
    };
    await eventBus.emitInTransaction(SegmentEditedEvent, editedPayload, { transacting: trx });
    sinon.assert.calledTwice(recordSegmentChanges);
    assert.deepEqual(recordSegmentChanges.secondCall.args, [trx, { actor: null }, editedPayload]);

    const deletedPayload: SegmentDeletedEventPayload = {
      type: 'SegmentDeleted',
      verb: 'deleted',
      previous: editedSegment,
    };
    await eventBus.emitInTransaction(SegmentDeletedEvent, deletedPayload, {
      transacting: trx,
      context,
    });
    sinon.assert.calledThrice(recordSegmentChanges);
    sinon.assert.calledWithExactly(
      recordSegmentChanges.thirdCall,
      sinon.match.same(trx),
      sinon.match.same(context),
      sinon.match.same(deletedPayload),
    );
  });

  it('propagates recordSegmentChanges rejections and skips afterCommit on segment events', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const failure = new Error('action log insert failed');
    const lastSeenAtUpdater = {
      handleMemberComment: sinon.stub().resolves(),
    };
    const membersApi = {
      handleEmailSuppressed: sinon.stub().resolves(),
    };
    const recordSegmentChanges = sinon.stub().rejects(failure);

    registerInInitServices({ eventBus, lastSeenAtUpdater, membersApi, recordSegmentChanges });

    const afterCommitSpy = sinon.stub();
    eventBus.register(SegmentAddedEvent, { afterCommit: [afterCommitSpy] });

    const trx = { executionPromise: Promise.resolve() } as unknown as Knex.Transaction;
    const payload: SegmentAddedEventPayload = {
      type: 'SegmentAdded',
      verb: 'added',
      next: {
        id: SegmentId.parse('segment-2'),
        name: 'Free Members',
        slug: SegmentSlug.parse('free-members'),
        filter: 'status:free',
        created_at: new Date('2026-01-01T00:00:00Z'),
        updated_at: new Date('2026-01-01T00:00:00Z'),
      },
    };

    await assert.rejects(
      () => eventBus.emitInTransaction(SegmentAddedEvent, payload, { transacting: trx }),
      (err) => err === failure,
    );
    await eventBus.forTests().allSettled();
    sinon.assert.notCalled(afterCommitSpy);
  });

  it('accounts for every defined typed event in registration or the explicit no-subscriber list', function () {
    const { definedEvents } = scanGhostCore(coreRoot);
    assertUniqueStaticEventNames(definedEvents);
    const definedNames = definedEvents.map((def) => def.name!);
    assert.ok(definedNames.length > 0, 'the scan finds defined typed events');
    assert.ok(definedNames.includes('email.suppressed'));
    assert.ok(definedNames.includes('member.commented'));
    assert.ok(definedNames.includes('segment.added'));
    assert.ok(definedNames.includes('segment.edited'));
    assert.ok(definedNames.includes('segment.deleted'));

    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
    });
    const registerSpy = sinon.spy(eventBus, 'register');
    const settingsCache = {
      handleSettingAdded: sinon.stub(),
      handleSettingDeleted: sinon.stub(),
    };
    const lastSeenAtUpdater = {
      handleMemberComment: sinon.stub().resolves(),
    };
    const membersApi = {
      handleEmailSuppressed: sinon.stub().resolves(),
    };

    // Call every boot registration phase here as slices add them (e.g.
    // registerInInitCore / registerInInitBackgroundServices), or the
    // completeness check below will flag their events as unregistered.
    registerInInitCoreSettings({ eventBus, settingsCache });
    registerInInitServices({
      eventBus,
      lastSeenAtUpdater,
      membersApi,
      recordSegmentChanges: sinon.stub().resolves(),
    });

    const registeredNames = new Set<string>();
    for (const call of registerSpy.getCalls()) {
      const [eventDef, rawPhases] = call.args;
      const phases = rawPhases as {
        afterCommit?: readonly unknown[];
        inTransaction?: readonly unknown[];
      };
      if (
        (phases.afterCommit && phases.afterCommit.length > 0) ||
        (phases.inTransaction && phases.inTransaction.length > 0)
      ) {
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
