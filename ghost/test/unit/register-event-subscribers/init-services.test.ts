import assert from 'node:assert/strict';
import type { Knex } from 'knex';
import sinon from 'sinon';
import { registerInInitServices } from '../../../core/register-event-subscribers';
import {
  EmailSuppressedEvent,
  type EmailSuppressedEventPayload,
} from '../../../core/shared/events/email-suppressed-event';
import {
  MemberCommentEvent,
  type MemberCommentEventPayload,
} from '../../../core/shared/events/member-comment-event';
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

  it('registers EmailSuppressedEvent in transaction, forwards payload to membersApi, and skips afterCommit on rejection', async function () {
    const { deps, eventBus, logger } = createInitServicesDeps();

    registerInInitServices(deps);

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
      deps.membersApi.handleEmailSuppressed as sinon.SinonStub,
      sinon.match.same(payload),
      {
        transacting: sinon.match.same(trx),
      },
    );

    const afterCommitSpy = sinon.stub();
    eventBus.register(EmailSuppressedEvent, { afterCommit: [afterCommitSpy] });
    const failure = new Error('member update failed');
    (deps.membersApi.handleEmailSuppressed as sinon.SinonStub).rejects(failure);

    await assert.rejects(
      () => eventBus.emitInTransaction(EmailSuppressedEvent, payload, { transacting: trx }),
      (err) => err === failure,
    );
    await eventBus.forTests().allSettled();
    sinon.assert.notCalled(afterCommitSpy);
    sinon.assert.notCalled(logger.warn);
  });
});
