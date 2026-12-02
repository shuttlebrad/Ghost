import { defineEvent, type EventPayload } from '#support/events';
import { z } from 'zod';

export const StartGiftReminderFlushEventSchema = z.object({});

export type StartGiftReminderFlushEventPayload = EventPayload<typeof StartGiftReminderFlushEvent>;

export const StartGiftReminderFlushEvent = defineEvent({
  name: 'gifts.reminder_flush_requested',
  schema: StartGiftReminderFlushEventSchema,
});
