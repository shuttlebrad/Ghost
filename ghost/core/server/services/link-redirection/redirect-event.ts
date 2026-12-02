import { z } from 'zod';
import { defineEvent, opaque, type EventPayload } from '#support/events';
import type { LinkRedirect } from './link-redirect';

export const RedirectEvent = defineEvent({
  name: 'link.redirected',
  schema: z.object({
    url: opaque<URL>(),
    link: opaque<LinkRedirect>(),
    timestamp: z.date(),
  }),
});

export type RedirectEventPayload = EventPayload<typeof RedirectEvent>;
