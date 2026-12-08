import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';

// This event is emitted through the event outbox, which stores the payload as JSON, so
// the date is a codec: stored as ISO text and read back as a Date. It also reads a Date,
// because the event bus checks the payload as it was emitted.
const Timestamp = z.codec(z.union([z.iso.datetime(), z.date()]), z.date(), {
  decode: (value) => new Date(value),
  encode: (date) => date.toISOString(),
});

export const EmailSuppressedEvent = defineEvent({
  name: 'email.suppressed',
  schema: z.object({
    emailAddress: z.string(),
    emailId: z.string().nullable(),
    reason: z.enum(['bounce', 'spam']),
    timestamp: Timestamp,
  }),
});

export type EmailSuppressedEventPayload = EventPayload<typeof EmailSuppressedEvent>;
