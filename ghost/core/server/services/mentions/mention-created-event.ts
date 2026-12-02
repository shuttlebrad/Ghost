import { z } from 'zod';
import { defineEvent, opaque, type EventPayload } from '#support/events';

export interface MentionEventEntity {
  // Runtime Mention#id is a bson-objectid while IncomingRecommendationService types it as string (#3).
  readonly id: string | { toHexString(): string };
  readonly source: URL;
  readonly verified: boolean;
  readonly sourceTitle: string;
  readonly sourceSiteTitle: string | null;
  readonly sourceAuthor: string | null;
  readonly sourceExcerpt: string | null;
  readonly sourceFavicon: URL | null;
  readonly sourceFeaturedImage: URL | null;
}

export const MentionCreatedEvent = defineEvent({
  name: 'mention.created',
  schema: z.object({
    mention: opaque<MentionEventEntity>(),
  }),
});

export type MentionCreatedEventPayload = EventPayload<typeof MentionCreatedEvent>;
