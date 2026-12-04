import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';
import { StripeCheckoutConfig } from './models';

export const StripeCheckoutConfigSavedEvent = defineEvent({
  name: 'stripe_checkout_config.saved',
  transactional: true,
  schema: z.object({
    type: z.literal('StripeCheckoutConfigSaved'),
    verb: z.literal('edited'),
    previous: StripeCheckoutConfig,
    next: StripeCheckoutConfig,
    configId: z.string(),
  }),
});

export type StripeCheckoutConfigSavedEventPayload = EventPayload<
  typeof StripeCheckoutConfigSavedEvent
>;
