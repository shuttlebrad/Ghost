import { z } from 'zod';
import { defineEvent, opaque, type EventPayload } from '#support/events';

export interface OfferCodeEventEntity {
  readonly value: string;
}

export const OfferCodeChangeEvent = defineEvent({
  name: 'offer.code_changed',
  schema: z.object({
    offerId: z.string(),
    previousCode: opaque<OfferCodeEventEntity>().nullable().optional(),
    currentCode: opaque<OfferCodeEventEntity>(),
  }),
});

export type OfferCodeChangeEventPayload = EventPayload<typeof OfferCodeChangeEvent>;
