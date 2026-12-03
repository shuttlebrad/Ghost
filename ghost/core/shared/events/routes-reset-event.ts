import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';

/**
 * Raised by RouterManager before a reload clears the routers.
 */
export const RoutesResetEvent = defineEvent({
  name: 'routing.routes_reset',
  schema: z.object({}),
});

export type RoutesResetEventPayload = EventPayload<typeof RoutesResetEvent>;
