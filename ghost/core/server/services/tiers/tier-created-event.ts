import { z } from 'zod';
import { defineEvent, opaque, type EventPayload } from '#support/events';

export interface TierEventEntity {
  readonly id: { toHexString(): string };
  readonly name: string;
  readonly type: 'paid' | 'free';
  readonly currency: string | null;
  getPrice(cadence: 'month' | 'year'): number | null;
}

export const TierCreatedEvent = defineEvent({
  name: 'tier.created',
  schema: z.object({
    tier: opaque<TierEventEntity>(),
  }),
});

export type TierCreatedEventPayload = EventPayload<typeof TierCreatedEvent>;
