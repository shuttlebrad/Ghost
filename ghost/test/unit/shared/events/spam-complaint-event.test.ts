import assert from 'node:assert/strict';
import ObjectID from 'bson-objectid';
import { SpamComplaintEvent } from '../../../../core/shared/events/spam-complaint-event';

describe('SpamComplaintEvent', function () {
  it('defines the email.spam_complained schema', function () {
    assert.equal(SpamComplaintEvent.name, 'email.spam_complained');

    const valid = SpamComplaintEvent.schema.safeParse({
      email: 'test@test.test',
      memberId: new ObjectID().toHexString(),
      emailId: new ObjectID().toHexString(),
      timestamp: new Date(),
    });
    assert.equal(valid.success, true);

    const missingTimestamp = SpamComplaintEvent.schema.safeParse({
      email: 'test@test.test',
      memberId: new ObjectID().toHexString(),
      emailId: new ObjectID().toHexString(),
    });
    assert.equal(missingTimestamp.success, false);
  });
});
