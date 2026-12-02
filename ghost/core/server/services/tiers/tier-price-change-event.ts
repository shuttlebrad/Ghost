import { z } from 'zod';
import { defineEvent, opaque, type EventPayload } from '#support/events';
import type { TierEventEntity } from './tier-created-event';

export const TierPriceChangeEvent = defineEvent({
  name: 'tier.price_changed',
  schema: z.object({
    tier: opaque<TierEventEntity>(),
  }),
});

export type TierPriceChangeEventPayload = EventPayload<typeof TierPriceChangeEvent>;
