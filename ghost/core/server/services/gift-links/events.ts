import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';
import { Post } from './models';

export const GiftLinkAddedEvent = defineEvent({
  name: 'gift_link.added',
  transactional: true,
  schema: z.object({
    type: z.literal('GiftLinkAdded'),
    verb: z.literal('edited'),
    previous: Post,
    next: Post,
  }),
});

export type GiftLinkAddedEventPayload = EventPayload<typeof GiftLinkAddedEvent>;

export const GiftLinkResetEvent = defineEvent({
  name: 'gift_link.reset',
  transactional: true,
  schema: z.object({
    type: z.literal('GiftLinkReset'),
    verb: z.literal('edited'),
    previous: Post,
    next: Post,
  }),
});

export type GiftLinkResetEventPayload = EventPayload<typeof GiftLinkResetEvent>;

const GiftLinkRemovedSchema = z.object({
  type: z.literal('GiftLinkRemoved'),
  verb: z.literal('edited'),
  previous: Post,
  next: Post,
});

export const GiftLinksRemovedEvent = defineEvent({
  name: 'gift_links.removed',
  transactional: true,
  schema: z.object({
    type: z.literal('GiftLinksRemoved'),
    changes: z.array(GiftLinkRemovedSchema),
  }),
});

export type GiftLinksRemovedEventPayload = EventPayload<typeof GiftLinksRemovedEvent>;
