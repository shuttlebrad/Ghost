import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';

export const EmailOpenedEvent = defineEvent({
  name: 'email.opened',
  schema: z.object({
    email: z.string(),
    memberId: z.string(),
    emailId: z.string(),
    emailRecipientId: z.string(),
    timestamp: z.date(),
  }),
});

export type EmailOpenedEventPayload = EventPayload<typeof EmailOpenedEvent>;
