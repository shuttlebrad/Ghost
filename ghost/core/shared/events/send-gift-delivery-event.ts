import { defineEvent, type EventPayload } from '#support/events';
import { z } from 'zod';

export const SendGiftDeliveryEventSchema = z.object({
  deliveryId: z.string(),
});

export type SendGiftDeliveryEventPayload = EventPayload<typeof SendGiftDeliveryEvent>;

export const SendGiftDeliveryEvent = defineEvent({
  name: 'gifts.delivery_requested',
  schema: SendGiftDeliveryEventSchema,
});
