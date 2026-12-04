import { NamespaceSchema } from '@tryghost/metafield-types/identity';
import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';
import { Definition } from './metafields/models';

const DefinitionAddedSchema = z.object({
  type: z.literal('DefinitionAdded'),
  verb: z.literal('added'),
  next: Definition,
});

export const MemberMetafieldDefinitionsAddedEvent = defineEvent({
  name: 'member_metafield_definitions.added',
  transactional: true,
  schema: z.object({
    type: z.literal('DefinitionsAdded'),
    changes: z.array(DefinitionAddedSchema),
  }),
});

export type MemberMetafieldDefinitionsAddedEventPayload = EventPayload<
  typeof MemberMetafieldDefinitionsAddedEvent
>;

export const MemberMetafieldDefinitionEditedEvent = defineEvent({
  name: 'member_metafield_definition.edited',
  transactional: true,
  schema: z.object({
    type: z.literal('DefinitionEdited'),
    verb: z.literal('edited'),
    previous: Definition,
    next: Definition,
  }),
});

export type MemberMetafieldDefinitionEditedEventPayload = EventPayload<
  typeof MemberMetafieldDefinitionEditedEvent
>;

export const MemberMetafieldDefinitionDeletedEvent = defineEvent({
  name: 'member_metafield_definition.deleted',
  transactional: true,
  schema: z.object({
    type: z.literal('DefinitionDeleted'),
    verb: z.literal('deleted'),
    previous: Definition,
  }),
});

export type MemberMetafieldDefinitionDeletedEventPayload = EventPayload<
  typeof MemberMetafieldDefinitionDeletedEvent
>;

export const MemberMetafieldDefinitionsReorderedEvent = defineEvent({
  name: 'member_metafield_definitions.reordered',
  transactional: true,
  schema: z.object({
    type: z.literal('DefinitionsReordered'),
    verb: z.literal('edited'),
    namespace: NamespaceSchema,
    previous: z.array(Definition),
    next: z.array(Definition),
  }),
});

export type MemberMetafieldDefinitionsReorderedEventPayload = EventPayload<
  typeof MemberMetafieldDefinitionsReorderedEvent
>;
