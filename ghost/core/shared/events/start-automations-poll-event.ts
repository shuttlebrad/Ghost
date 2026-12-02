import { defineEvent, type EventPayload } from '#support/events';
import { z } from 'zod';

export const StartAutomationsPollEventSchema = z.object({});

export type StartAutomationsPollEventPayload = EventPayload<typeof StartAutomationsPollEvent>;

export const StartAutomationsPollEvent = defineEvent({
  name: 'automations.poll_requested',
  schema: StartAutomationsPollEventSchema,
});
