import { z } from 'zod';
import { defineEvent, opaque, type EventPayload } from '#support/events';
import type { ModelEventOptions } from './settings-events';

export interface TagModelLike {
  id?: string;
  attributes?: Record<string, unknown>;
  _previousAttributes?: Record<string, unknown>;
  _changed?: Record<string, unknown>;
  get?(key: string): unknown;
  previous?(key: string): unknown;
  toJSON?(): Record<string, unknown>;
}

const tagEventPayloadSchema = z.object({
  model: opaque<TagModelLike>(),
  options: opaque<ModelEventOptions>(),
});

export const TagAddedEvent = defineEvent({
  name: 'tag.added',
  schema: tagEventPayloadSchema,
});

export const TagEditedEvent = defineEvent({
  name: 'tag.edited',
  schema: tagEventPayloadSchema,
});

export const TagDeletedEvent = defineEvent({
  name: 'tag.deleted',
  schema: tagEventPayloadSchema,
});

export const TagAttachedEvent = defineEvent({
  name: 'tag.attached',
  schema: tagEventPayloadSchema,
});

export const TagDetachedEvent = defineEvent({
  name: 'tag.detached',
  schema: tagEventPayloadSchema,
});

export type TagEventPayload = EventPayload<typeof TagAddedEvent>;
