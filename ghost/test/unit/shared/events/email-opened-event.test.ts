import assert from 'node:assert/strict';
import ObjectID from 'bson-objectid';
import { EmailOpenedEvent } from '../../../../core/shared/events/email-opened-event';

describe('EmailOpenedEvent', function () {
  it('defines the email.opened schema', function () {
    assert.equal(EmailOpenedEvent.name, 'email.opened');

    const valid = EmailOpenedEvent.schema.safeParse({
      email: 'test@test.test',
      memberId: new ObjectID().toHexString(),
      emailId: new ObjectID().toHexString(),
      emailRecipientId: new ObjectID().toHexString(),
      timestamp: new Date(),
    });
    assert.equal(valid.success, true);

    const invalid = EmailOpenedEvent.schema.safeParse({
      email: 'test@test.test',
    });
    assert.equal(invalid.success, false);
  });
});
