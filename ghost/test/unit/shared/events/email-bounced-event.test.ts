import assert from 'node:assert/strict';
import ObjectID from 'bson-objectid';
import { EmailBouncedEvent } from '../../../../core/shared/events/email-bounced-event';

describe('EmailBouncedEvent', function () {
  it('defines the email.bounced schema', function () {
    assert.equal(EmailBouncedEvent.name, 'email.bounced');

    const valid = EmailBouncedEvent.schema.safeParse({
      id: 'id',
      email: 'test@test.test',
      memberId: new ObjectID().toHexString(),
      emailId: new ObjectID().toHexString(),
      emailRecipientId: new ObjectID().toHexString(),
      timestamp: new Date(),
      error: {
        message: 'test',
        code: 1,
        enhancedCode: '1.1',
      },
    });
    assert.equal(valid.success, true);

    const nullable = EmailBouncedEvent.schema.safeParse({
      email: 'test@test.test',
      memberId: new ObjectID().toHexString(),
      emailId: null,
      emailRecipientId: null,
      timestamp: new Date(),
      error: null,
    });
    assert.equal(nullable.success, true);

    const invalid = EmailBouncedEvent.schema.safeParse({
      email: 'test@test.test',
    });
    assert.equal(invalid.success, false);
  });
});
