import { z } from 'zod';
import { defineEvent, opaque, type EventPayload } from '#support/events';
import defaultSettings from '../../data/schema/default-settings/default-settings.json';

type DefaultSettingsByGroup = typeof defaultSettings;
type UnionOfKeys<T> = T extends Record<string, unknown> ? keyof T : never;

export type SettingKey = UnionOfKeys<DefaultSettingsByGroup[keyof DefaultSettingsByGroup]>;

const settingKeys = Object.values(defaultSettings).flatMap((group) => Object.keys(group)) as [
  SettingKey,
  ...SettingKey[],
];

export const SettingKeySchema = z.enum(settingKeys);

export interface SettingsModelLike {
  attributes: Record<string, unknown>;
  _previousAttributes: Record<string, unknown>;
  get(key: string): unknown;
  previous(key: string): unknown;
  toJSON(): Record<string, unknown>;
}

export type ModelEventOptions = Record<string, unknown>;

const settingsEventPayloadSchema = z.object({
  key: SettingKeySchema,
  model: opaque<SettingsModelLike>(),
  options: opaque<ModelEventOptions>(),
});

export const SettingsAddedEvent = defineEvent({
  name: 'settings.added',
  schema: settingsEventPayloadSchema,
});

export type SettingsAddedEventPayload = EventPayload<typeof SettingsAddedEvent>;

export const SettingsDeletedEvent = defineEvent({
  name: 'settings.deleted',
  schema: settingsEventPayloadSchema,
});

export type SettingsDeletedEventPayload = EventPayload<typeof SettingsDeletedEvent>;

export const SettingsEditedEvent = defineEvent({
  name: 'settings.edited',
  schema: settingsEventPayloadSchema,
});

export type SettingsEditedEventPayload = EventPayload<typeof SettingsEditedEvent>;

export function forSettingKey(
  keyOrKeys: SettingKey | readonly SettingKey[],
  handler: (payload: SettingsEditedEventPayload) => Promise<unknown> | void,
): (payload: SettingsEditedEventPayload) => Promise<void> | void {
  if (typeof keyOrKeys === 'string') {
    return (payload) => {
      if (payload.key === keyOrKeys) {
        return handler(payload) as Promise<void> | void;
      }
    };
  }

  const keySet = new Set<SettingKey>(keyOrKeys);
  return (payload) => {
    if (keySet.has(payload.key)) {
      return handler(payload) as Promise<void> | void;
    }
  };
}
