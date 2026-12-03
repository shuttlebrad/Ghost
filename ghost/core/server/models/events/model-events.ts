import { z } from 'zod';
import { defineEvent, opaque, type EventPayload } from '#support/events';
import type { ModelEventOptions } from './settings-events';

export interface GenericModelLike {
  id?: string;
  attributes?: Record<string, unknown>;
  _previousAttributes?: Record<string, unknown>;
  _changed?: Record<string, unknown>;
  get?(key: string): unknown;
  previous?(key: string): unknown;
  toJSON?(): Record<string, unknown>;
}

const modelEventPayloadSchema = z.object({
  model: opaque<GenericModelLike>(),
  options: opaque<ModelEventOptions>(),
});

// Users
export const UserAddedEvent = defineEvent({
  name: 'user.added',
  schema: modelEventPayloadSchema,
});

export const UserEditedEvent = defineEvent({
  name: 'user.edited',
  schema: modelEventPayloadSchema,
});

export const UserDeletedEvent = defineEvent({
  name: 'user.deleted',
  schema: modelEventPayloadSchema,
});

export const UserActivatedEvent = defineEvent({
  name: 'user.activated',
  schema: modelEventPayloadSchema,
});

export const UserActivatedEditedEvent = defineEvent({
  name: 'user.activated.edited',
  schema: modelEventPayloadSchema,
});

export const UserDeactivatedEvent = defineEvent({
  name: 'user.deactivated',
  schema: modelEventPayloadSchema,
});

export const UserAttachedEvent = defineEvent({
  name: 'user.attached',
  schema: modelEventPayloadSchema,
});

export const UserDetachedEvent = defineEvent({
  name: 'user.detached',
  schema: modelEventPayloadSchema,
});

// Labels
export const LabelAddedEvent = defineEvent({
  name: 'label.added',
  schema: modelEventPayloadSchema,
});

export const LabelEditedEvent = defineEvent({
  name: 'label.edited',
  schema: modelEventPayloadSchema,
});

export const LabelDeletedEvent = defineEvent({
  name: 'label.deleted',
  schema: modelEventPayloadSchema,
});

export const LabelAttachedEvent = defineEvent({
  name: 'label.attached',
  schema: modelEventPayloadSchema,
});

export const LabelDetachedEvent = defineEvent({
  name: 'label.detached',
  schema: modelEventPayloadSchema,
});

// Emails
export const EmailAddedEvent = defineEvent({
  name: 'email.added',
  schema: modelEventPayloadSchema,
});

export const EmailEditedEvent = defineEvent({
  name: 'email.edited',
  schema: modelEventPayloadSchema,
});

export const EmailDeletedEvent = defineEvent({
  name: 'email.deleted',
  schema: modelEventPayloadSchema,
});

// Webhooks
export const WebhookAddedEvent = defineEvent({
  name: 'webhook.added',
  schema: modelEventPayloadSchema,
});

export const WebhookEditedEvent = defineEvent({
  name: 'webhook.edited',
  schema: modelEventPayloadSchema,
});

export const WebhookDeletedEvent = defineEvent({
  name: 'webhook.deleted',
  schema: modelEventPayloadSchema,
});

// Integrations
export const IntegrationAddedEvent = defineEvent({
  name: 'integration.added',
  schema: modelEventPayloadSchema,
});

// Comments
export const CommentAddedEvent = defineEvent({
  name: 'comment.added',
  schema: modelEventPayloadSchema,
});

export const CommentLikeAddedEvent = defineEvent({
  name: 'comment_like.added',
  schema: modelEventPayloadSchema,
});

export const CommentReportAddedEvent = defineEvent({
  name: 'comment_report.added',
  schema: modelEventPayloadSchema,
});

export type GenericModelEventPayload = EventPayload<typeof UserAddedEvent>;
