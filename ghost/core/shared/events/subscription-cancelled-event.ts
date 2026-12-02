import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';

/**
 * Emitted when a member subscription is cancelled or scheduled to cancel at period end.
 */
export const SubscriptionCancelledEvent = defineEvent({
  name: 'subscription.cancelled',
  schema: z.object({
    source: z.enum(['import', 'system', 'api', 'admin', 'member']),
    memberId: z.string(),
    tierId: z.string().nullable().optional(),
    subscriptionId: z.string(),
    cancelNow: z.boolean(),
    // E1: Zod `z.date()` rejects Invalid Date; the bus logs a warning and still delivers
    // the original payload (Decision 5 / Ruling 10). Tightening date invariants is #3.
    expiryAt: z.date(),
    canceledAt: z.date(),
  }),
});

export type SubscriptionCancelledEventPayload = EventPayload<typeof SubscriptionCancelledEvent>;
