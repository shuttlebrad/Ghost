import { z } from 'zod';
import { defineEvent, opaque, type EventPayload } from '#support/events';
import type { TierEventEntity } from './tier-created-event';

export const TierNameChangeEvent = defineEvent({
  name: 'tier.name_changed',
  schema: z.object({
    tier: opaque<TierEventEntity>(),
  }),
});

export type TierNameChangeEventPayload = EventPayload<typeof TierNameChangeEvent>;
