import { z } from 'zod';
import { defineEvent, opaque, type EventPayload } from '#support/events';
import type { ModelEventOptions } from './settings-events';

export interface MemberModelLike {
  id?: string;
  attributes?: Record<string, unknown>;
  _previousAttributes?: Record<string, unknown>;
  _changed?: Record<string, unknown>;
  get?(key: string): unknown;
  previous?(key: string): unknown;
  toJSON?(): Record<string, unknown>;
}

const memberEventPayloadSchema = z.object({
  model: opaque<MemberModelLike>(),
  options: opaque<ModelEventOptions>(),
});

export const MemberAddedEvent = defineEvent({
  name: 'member.added',
  schema: memberEventPayloadSchema,
});

export const MemberEditedEvent = defineEvent({
  name: 'member.edited',
  schema: memberEventPayloadSchema,
});

export const MemberDeletedEvent = defineEvent({
  name: 'member.deleted',
  schema: memberEventPayloadSchema,
});

export const MemberLabelAttachedEvent = defineEvent({
  name: 'member.label.attached',
  schema: memberEventPayloadSchema,
});

export const MemberLabelDetachedEvent = defineEvent({
  name: 'member.label.detached',
  schema: memberEventPayloadSchema,
});

export type MemberEventPayload = EventPayload<typeof MemberAddedEvent>;
