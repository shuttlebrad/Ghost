import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';

export const LabelAddedToMembersEvent = defineEvent({
  name: 'member.label_added',
  schema: z.object({
    labelId: z.string(),
    memberIds: z.array(z.string()),
    isBulk: z.boolean(),
  }),
});

export type LabelAddedToMembersEventPayload = EventPayload<typeof LabelAddedToMembersEvent>;
