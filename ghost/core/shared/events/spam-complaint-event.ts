import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';

export const SpamComplaintEvent = defineEvent({
  name: 'email.spam_complained',
  schema: z.object({
    email: z.string(),
    memberId: z.string(),
    emailId: z.string(),
    timestamp: z.date(),
  }),
});

export type SpamComplaintEventPayload = EventPayload<typeof SpamComplaintEvent>;
