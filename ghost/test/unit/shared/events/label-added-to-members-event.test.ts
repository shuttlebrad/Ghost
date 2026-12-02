import assert from 'node:assert/strict';
import { LabelAddedToMembersEvent } from '../../../../core/shared/events/label-added-to-members-event';

describe('LabelAddedToMembersEvent', function () {
  it('defines the member.label_added event and validates payloads', function () {
    assert.equal(LabelAddedToMembersEvent.name, 'member.label_added');

    const valid = LabelAddedToMembersEvent.schema.safeParse({
      labelId: 'label-1',
      memberIds: ['member-1', 'member-2'],
      isBulk: false,
    });
    assert.equal(valid.success, true);

    const invalid = LabelAddedToMembersEvent.schema.safeParse({
      labelId: 'label-1',
      memberIds: 'not-an-array',
      isBulk: false,
    });
    assert.equal(invalid.success, false);
  });
});
