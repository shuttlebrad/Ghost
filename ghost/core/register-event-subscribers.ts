import type { Knex } from 'knex';
import type { GhostEventBus } from './shared/event-bus';
import type { OnSegmentUpdated } from './server/services/segments/changes';
import {
  SegmentAddedEvent,
  SegmentDeletedEvent,
  SegmentEditedEvent,
} from './server/services/segments/events';
import {
  EmailSuppressedEvent,
  type EmailSuppressedEventPayload,
} from './shared/events/email-suppressed-event';
import {
  SettingsAddedEvent,
  SettingsDeletedEvent,
  type SettingsAddedEventPayload,
  type SettingsDeletedEventPayload,
} from './server/models/events/settings-events';
import {
  MemberCommentEvent,
  type MemberCommentEventPayload,
} from './shared/events/member-comment-event';

export interface SettingsCacheEventHandlers {
  handleSettingAdded(event: SettingsAddedEventPayload): void;
  handleSettingDeleted(event: SettingsDeletedEventPayload): void;
}

export interface RegisterInInitCoreSettingsDependencies {
  eventBus: GhostEventBus;
  settingsCache: SettingsCacheEventHandlers;
}

export interface LastSeenAtUpdaterEventHandlers {
  handleMemberComment(event: MemberCommentEventPayload): Promise<void>;
}

export interface MembersApiEventHandlers {
  handleEmailSuppressed(
    event: EmailSuppressedEventPayload,
    options?: { transacting?: Knex.Transaction },
  ): Promise<void>;
}

export interface RegisterInInitServicesDependencies {
  eventBus: GhostEventBus;
  lastSeenAtUpdater: LastSeenAtUpdaterEventHandlers;
  membersApi: MembersApiEventHandlers;
  recordSegmentChanges: OnSegmentUpdated;
}

/**
 * Registers typed settings cache subscribers right after `settings.init()`.
 *
 * Called in `initCore` immediately after `settings.init()` so `syncEmailSettings`
 * and `signingKeys.init()` keep updating the cache synchronously on commit.
 */
export function registerInInitCoreSettings({
  eventBus,
  settingsCache,
}: RegisterInInitCoreSettingsDependencies): void {
  eventBus.register(SettingsAddedEvent, {
    afterCommit: [(event) => settingsCache.handleSettingAdded(event)],
  });
  eventBus.register(SettingsDeletedEvent, {
    afterCommit: [(event) => settingsCache.handleSettingDeleted(event)],
  });
}

/**
 * Registers typed event subscribers for services initialized in `initServices`.
 *
 * `boot.js` calls this at the end of `initServices`, after every service's `init()`
 * has finished. Because legacy listeners registered inside their owning service's
 * `init()`, a subscriber wired here misses any event emitted during `initServices`
 * before this call. This does not affect `email.suppressed`, `member.commented`, or
 * `segment.*`; each migration slice must check its events for emits during boot and
 * either state the exception or move the registration call.
 */
export function registerInInitServices({
  eventBus,
  lastSeenAtUpdater,
  membersApi,
  recordSegmentChanges,
}: RegisterInInitServicesDependencies): void {
  eventBus.register(EmailSuppressedEvent, {
    inTransaction: [
      (trx, _context, event) => membersApi.handleEmailSuppressed(event, { transacting: trx }),
    ],
  });

  eventBus.register(MemberCommentEvent, {
    afterCommit: [(event) => lastSeenAtUpdater.handleMemberComment(event)],
  });

  const recordSegmentHistory = (
    trx: Parameters<OnSegmentUpdated>[0],
    context: Parameters<OnSegmentUpdated>[1] | undefined,
    change: Parameters<OnSegmentUpdated>[2],
  ) => recordSegmentChanges(trx, context ?? { actor: null }, change);
  for (const segmentEvent of [SegmentAddedEvent, SegmentEditedEvent, SegmentDeletedEvent]) {
    eventBus.register(segmentEvent, {
      inTransaction: [recordSegmentHistory],
    });
  }
}
