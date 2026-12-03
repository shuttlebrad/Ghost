import { z } from 'zod';
import { defineEvent, opaque, type EventPayload } from '#support/events';

export interface MilestoneEventEntity {
  readonly id?: { toHexString(): string } | string;
  readonly name?: string;
  readonly type: 'arr' | 'members';
  readonly value: number;
  readonly currency?: string | null;
  readonly createdAt?: Date;
  readonly emailSentAt?: Date | null;
  // Pinned legacy shape checked by StaffServiceEmails#notifyMilestoneReceived;
  // real Milestone entities carry meta alongside milestone in the payload (#3).
  readonly meta?: {
    readonly reason?: string;
    readonly currentValue?: number;
  };
}

const MilestoneMetaSchema = z.object({
  reason: z.enum(['import', 'email', 'skipped', 'initial']).optional(),
  currentValue: z.number().optional(),
});

export const MilestoneCreatedEvent = defineEvent({
  name: 'milestone.created',
  schema: z.object({
    milestone: opaque<MilestoneEventEntity>(),
    meta: MilestoneMetaSchema.optional(),
  }),
});

export type MilestoneCreatedEventPayload = EventPayload<typeof MilestoneCreatedEvent>;
