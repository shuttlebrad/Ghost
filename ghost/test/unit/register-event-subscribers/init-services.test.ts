import assert from 'node:assert/strict';
import sinon from 'sinon';
import { registerInInitServices } from '../../../core/register-event-subscribers';
import {
  MemberCommentEvent,
  type MemberCommentEventPayload,
} from '../../../core/shared/events/member-comment-event';
import {
  EmailSuppressedEvent,
  type EmailSuppressedEventPayload,
} from '../../../core/shared/events/email-suppressed-event';
import DeliverEventJob from '../../../core/server/lib/event-outbox/deliver-event-job';
import { EventOutbox } from '../../../core/server/lib/event-outbox/event-outbox';
import { createInitServicesDeps } from '../../utils/register-event-subscribers';

describe('register-event-subscribers (initServices)', function () {
  afterEach(function () {
    sinon.restore();
  });

  it('registers MemberCommentEvent and forwards the original payload to lastSeenAtUpdater', async function () {
    const { deps, eventBus, logger } = createInitServicesDeps();

    registerInInitServices(deps);

    const payload: MemberCommentEventPayload = {
      memberId: 'member-1',
      postId: 'post-1',
      commentId: 'comment-1',
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
    };
    eventBus.emit(MemberCommentEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.notCalled(logger.warn);
    sinon.assert.calledOnceWithExactly(
      deps.lastSeenAtUpdater.handleMemberComment as sinon.SinonStub,
      sinon.match.same(payload),
    );
  });

  it('registers EmailSuppressedEvent on the outbox as members.disable-email and delivers it to membersApi', async function () {
    const { deps, eventBus, logger } = createInitServicesDeps();
    const dispatch = sinon.stub().resolves();
    const eventOutbox = new EventOutbox({ jobsService: { dispatch }, eventBus });

    registerInInitServices({ ...deps, eventOutbox });

    const payload: EmailSuppressedEventPayload = {
      emailAddress: 'member@example.com',
      emailId: 'email-1',
      reason: 'bounce',
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
    };
    // Only the commit is faked: the registration bus above delivers at once.
    const transacting = {} as Parameters<EventOutbox['emit']>[2]['transacting'];
    await eventOutbox.emit(EmailSuppressedEvent, payload, { transacting });

    sinon.assert.calledOnce(dispatch);
    const job: DeliverEventJob = dispatch.firstCall.args[0];
    assert.equal(job.event, 'email.suppressed');
    // Stored with each delivery, so a rename is a change to stored data.
    assert.equal(job.subscriber, 'members.disable-email');
    sinon.assert.notCalled(deps.membersApi.handleEmailSuppressed as sinon.SinonStub);

    // As the jobs service hands it back: rebuilt from its JSON.
    await eventOutbox.deliver(new DeliverEventJob(JSON.parse(JSON.stringify(job))));
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.membersApi.handleEmailSuppressed as sinon.SinonStub,
      payload,
    );
    sinon.assert.notCalled(logger.warn);
    sinon.assert.notCalled(logger.error);
  });
});
