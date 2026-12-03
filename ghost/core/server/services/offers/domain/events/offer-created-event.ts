import { z } from 'zod';
import { defineEvent, opaque, type EventPayload } from '#support/events';

export interface OfferEventEntity {
  readonly id: string;
  readonly code: { readonly value: string };
}

export const OfferCreatedEvent = defineEvent({
  name: 'offer.created',
  schema: z.object({
    offer: opaque<OfferEventEntity>(),
  }),
});

export type OfferCreatedEventPayload = EventPayload<typeof OfferCreatedEvent>;
