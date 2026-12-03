import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';
import { Segment } from './models';

export const SegmentAddedEvent = defineEvent({
  name: 'segment.added',
  transactional: true,
  schema: z.object({
    type: z.literal('SegmentAdded'),
    verb: z.literal('added'),
    next: Segment,
  }),
});

export type SegmentAddedEventPayload = EventPayload<typeof SegmentAddedEvent>;

export const SegmentEditedEvent = defineEvent({
  name: 'segment.edited',
  transactional: true,
  schema: z.object({
    type: z.literal('SegmentEdited'),
    verb: z.literal('edited'),
    previous: Segment,
    next: Segment,
  }),
});

export type SegmentEditedEventPayload = EventPayload<typeof SegmentEditedEvent>;

export const SegmentDeletedEvent = defineEvent({
  name: 'segment.deleted',
  transactional: true,
  schema: z.object({
    type: z.literal('SegmentDeleted'),
    verb: z.literal('deleted'),
    previous: Segment,
  }),
});

export type SegmentDeletedEventPayload = EventPayload<typeof SegmentDeletedEvent>;
