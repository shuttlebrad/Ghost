import { z } from 'zod';
import { defineEvent, opaque, type EventPayload } from '#support/events';
import type { ModelEventOptions } from './settings-events';

export interface PostModelLike {
  id?: string;
  attributes?: Record<string, unknown>;
  _previousAttributes?: Record<string, unknown>;
  relations?: Record<string, unknown>;
  get(key: string): unknown;
  previous(key: string): unknown;
  previousAttributes?(): Record<string, unknown>;
  related?(relation: string): { toJSON(): unknown[] };
  toJSON(): Record<string, unknown>;
}

const postEventPayloadSchema = z.object({
  model: opaque<PostModelLike>(),
  options: opaque<ModelEventOptions>(),
});

export const PostPublishedEvent = defineEvent({
  name: 'post.published',
  schema: postEventPayloadSchema,
});

export const PostPublishedEditedEvent = defineEvent({
  name: 'post.published.edited',
  schema: postEventPayloadSchema,
});

export const PostUnpublishedEvent = defineEvent({
  name: 'post.unpublished',
  schema: postEventPayloadSchema,
});

export const PagePublishedEvent = defineEvent({
  name: 'page.published',
  schema: postEventPayloadSchema,
});

export const PagePublishedEditedEvent = defineEvent({
  name: 'page.published.edited',
  schema: postEventPayloadSchema,
});

export const PageUnpublishedEvent = defineEvent({
  name: 'page.unpublished',
  schema: postEventPayloadSchema,
});

export const PostScheduledEvent = defineEvent({
  name: 'post.scheduled',
  schema: postEventPayloadSchema,
});

export const PostUnscheduledEvent = defineEvent({
  name: 'post.unscheduled',
  schema: postEventPayloadSchema,
});

export const PostRescheduledEvent = defineEvent({
  name: 'post.rescheduled',
  schema: postEventPayloadSchema,
});

export const PageScheduledEvent = defineEvent({
  name: 'page.scheduled',
  schema: postEventPayloadSchema,
});

export const PageUnscheduledEvent = defineEvent({
  name: 'page.unscheduled',
  schema: postEventPayloadSchema,
});

export const PageRescheduledEvent = defineEvent({
  name: 'page.rescheduled',
  schema: postEventPayloadSchema,
});

export const PostAddedEvent = defineEvent({
  name: 'post.added',
  schema: postEventPayloadSchema,
});

export const PostDeletedEvent = defineEvent({
  name: 'post.deleted',
  schema: postEventPayloadSchema,
});

export const PostEditedEvent = defineEvent({
  name: 'post.edited',
  schema: postEventPayloadSchema,
});

export const PageAddedEvent = defineEvent({
  name: 'page.added',
  schema: postEventPayloadSchema,
});

export const PageDeletedEvent = defineEvent({
  name: 'page.deleted',
  schema: postEventPayloadSchema,
});

export const PageEditedEvent = defineEvent({
  name: 'page.edited',
  schema: postEventPayloadSchema,
});

export const PostTagAttachedEvent = defineEvent({
  name: 'post.tag.attached',
  schema: postEventPayloadSchema,
});

export const PostTagDetachedEvent = defineEvent({
  name: 'post.tag.detached',
  schema: postEventPayloadSchema,
});

export const PageTagAttachedEvent = defineEvent({
  name: 'page.tag.attached',
  schema: postEventPayloadSchema,
});

export const PageTagDetachedEvent = defineEvent({
  name: 'page.tag.detached',
  schema: postEventPayloadSchema,
});

export type PostEventPayload = EventPayload<typeof PostPublishedEvent>;
