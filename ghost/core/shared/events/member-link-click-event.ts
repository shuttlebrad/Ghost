import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';

/**
 * Server-side event firing on member link clicks
 */
export const MemberLinkClickEvent = defineEvent({
  name: 'member.link_clicked',
  schema: z.object({
    memberId: z.string(),
    memberLastSeenAt: z.union([z.date(), z.string()]).nullable().optional(),
    linkId: z.string(),
    timestamp: z.date(),
  }),
});

export type MemberLinkClickEventPayload = EventPayload<typeof MemberLinkClickEvent>;
