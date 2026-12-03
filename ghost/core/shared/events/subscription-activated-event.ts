import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';
import { EventAttributionSchema } from './attribution-schema';

/**
 * Emitted when a member subscription becomes active.
 */
export const SubscriptionActivatedEvent = defineEvent({
  name: 'subscription.activated',
  schema: z.object({
    source: z.enum(['import', 'system', 'api', 'admin', 'member']),
    memberId: z.string(),
    subscriptionId: z.string(),
    tierId: z.string().nullable().optional(),
    offerId: z.string().nullable().optional(),
    batchId: z.string().nullable().optional(),
    attribution: EventAttributionSchema.nullable().optional(),
  }),
});

export type SubscriptionActivatedEventPayload = EventPayload<typeof SubscriptionActivatedEvent>;
