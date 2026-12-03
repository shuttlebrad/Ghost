import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';

/**
 * Raised by the four routers given a routerCreated callback: static routes,
 * collections, static pages and taxonomies.
 */
export const RouteRegisteredEvent = defineEvent({
  name: 'routing.route_registered',
  schema: z.object({
    /**
     * Route in domain notation, e.g. `/about/`.
     * Null for routers with no route of their own: the static pages router,
     * and taxonomies, which have no index route (`/tag/` does not exist).
     */
    path: z.string().nullable(),
    /** The kind of router, e.g. `CollectionRouter`. */
    type: z.string(),
    /** The router's identifier. */
    id: z.string(),
  }),
});

export type RouteRegisteredEventPayload = EventPayload<typeof RouteRegisteredEvent>;
