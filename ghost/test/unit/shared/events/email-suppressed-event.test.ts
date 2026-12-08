import assert from 'node:assert/strict';
import { z } from 'zod';
import {
  EmailSuppressedEvent,
  type EmailSuppressedEventPayload,
} from '../../../../core/shared/events/email-suppressed-event';

describe('EmailSuppressedEvent', function () {
  const payload: EmailSuppressedEventPayload = {
    emailAddress: 'member@example.com',
    emailId: null,
    reason: 'spam',
    timestamp: new Date('2026-01-01T12:34:56.789Z'),
  };

  it('is named email.suppressed', function () {
    assert.equal(EmailSuppressedEvent.name, 'email.suppressed');
  });

  it('reads back from JSON what was emitted, as the event outbox stores it', function () {
    const stored: z.input<typeof EmailSuppressedEvent.schema> = JSON.parse(
      JSON.stringify(z.encode(EmailSuppressedEvent.schema, payload)),
    );

    assert.deepEqual(stored, {
      emailAddress: 'member@example.com',
      emailId: null,
      reason: 'spam',
      timestamp: '2026-01-01T12:34:56.789Z',
    });
    assert.deepEqual(z.decode(EmailSuppressedEvent.schema, stored), payload);
  });

  it('accepts the payload as it is emitted, which is how the event bus checks it', function () {
    const checked = EmailSuppressedEvent.schema.safeParse(payload);

    assert.equal(checked.success, true);
    assert.deepEqual(checked.data, payload);
  });

  it('rejects a reason other than bounce or spam, and a timestamp that is not a date', function () {
    for (const invalid of [
      { ...payload, reason: 'unsubscribe' },
      { ...payload, timestamp: 'yesterday' },
      { ...payload, timestamp: new Date('not a date') },
    ]) {
      assert.equal(EmailSuppressedEvent.schema.safeParse(invalid).success, false);
      assert.equal(
        z.safeEncode(EmailSuppressedEvent.schema, invalid as EmailSuppressedEventPayload).success,
        false,
      );
    }
  });
});
