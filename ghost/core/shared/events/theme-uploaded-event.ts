import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';

export const ThemeUploadedEvent = defineEvent({
  name: 'theme.uploaded',
  schema: z.object({
    name: z.string(),
  }),
});

export type ThemeUploadedEventPayload = EventPayload<typeof ThemeUploadedEvent>;
