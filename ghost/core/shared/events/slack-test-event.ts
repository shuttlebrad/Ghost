import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';

export const SlackTestEvent = defineEvent({
  name: 'slack.test',
  schema: z.object({}),
});

export type SlackTestEventPayload = EventPayload<typeof SlackTestEvent>;
