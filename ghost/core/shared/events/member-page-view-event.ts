import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';

/**
 * Server-side event firing on page views (page, post, tags...)
 */
export const MemberPageViewEvent = defineEvent({
  name: 'member.page_viewed',
  schema: z.object({
    memberId: z.string(),
    memberLastSeenAt: z.union([z.date(), z.string()]).nullable().optional(),
    url: z.string(),
    timestamp: z.date(),
  }),
});

export type MemberPageViewEventPayload = EventPayload<typeof MemberPageViewEvent>;
