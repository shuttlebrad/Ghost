import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';

export const SiteChangedEvent = defineEvent({
  name: 'site.changed',
  schema: z.object({}),
});

export type SiteChangedEventPayload = EventPayload<typeof SiteChangedEvent>;
