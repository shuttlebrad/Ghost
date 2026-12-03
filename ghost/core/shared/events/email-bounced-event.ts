import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';

export const EmailBouncedEvent = defineEvent({
  name: 'email.bounced',
  schema: z.object({
    id: z.string().optional(),
    email: z.string(),
    memberId: z.string(),
    emailId: z.string().nullable(),
    error: z
      .object({
        message: z.string(),
        code: z.number(),
        enhancedCode: z.string().nullable().optional(),
      })
      .nullable(),
    emailRecipientId: z.string().nullable(),
    timestamp: z.date(),
  }),
});

export type EmailBouncedEventPayload = EventPayload<typeof EmailBouncedEvent>;
