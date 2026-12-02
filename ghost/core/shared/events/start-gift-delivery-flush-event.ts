import { defineEvent, type EventPayload } from '#support/events';
import { z } from 'zod';

export const StartGiftDeliveryFlushEventSchema = z.object({});

export type StartGiftDeliveryFlushEventPayload = EventPayload<typeof StartGiftDeliveryFlushEvent>;

export const StartGiftDeliveryFlushEvent = defineEvent({
  name: 'gifts.delivery_flush_requested',
  schema: StartGiftDeliveryFlushEventSchema,
});
