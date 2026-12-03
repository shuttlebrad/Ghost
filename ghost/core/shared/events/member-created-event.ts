import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';
import { EventAttributionSchema } from './attribution-schema';

export const MemberCreatedEvent = defineEvent({
  name: 'member.created',
  schema: z.object({
    memberId: z.string(),
    batchId: z.string().nullable().optional(),
    source: z.enum(['import', 'system', 'api', 'admin', 'member']),
    attribution: EventAttributionSchema.nullable().optional(),
  }),
});

export type MemberCreatedEventPayload = EventPayload<typeof MemberCreatedEvent>;
