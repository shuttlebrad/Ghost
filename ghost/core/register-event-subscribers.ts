import type { EventOutbox } from './server/lib/event-outbox/event-outbox';
import type { LastSeenAtUpdaterEventHandlers } from './server/services/members-events/event-handlers';
import type { MembersApiEventHandlers } from './server/services/members/members-api/event-handlers';
import type { GhostEventBus } from './site-dependencies';
import { EmailSuppressedEvent } from './shared/events/email-suppressed-event';
import { MemberCommentEvent } from './shared/events/member-comment-event';

export interface RegisterInInitServicesDependencies {
  eventBus: GhostEventBus;
  /** For a subscriber that must run if the change its event reports was saved. */
  eventOutbox: Pick<EventOutbox, 'register'>;
  lastSeenAtUpdater: LastSeenAtUpdaterEventHandlers;
  membersApi: MembersApiEventHandlers;
}

/**
 * Registers typed event subscribers that belong to services initialized in `initServices`.
 *
 * `boot.js` calls this in `initServices` once the subscribers' dependencies have initialized
 * and before jobs start. A subscriber registered here misses any event emitted earlier in
 * boot, so check whether the event is emitted during boot before registering its subscriber here.
 */
export function registerInInitServices({
  eventBus,
  eventOutbox,
  lastSeenAtUpdater,
  membersApi,
}: RegisterInInitServicesDependencies): void {
  // The name is stored with each delivery, so renaming it loses the deliveries already stored.
  eventOutbox.register(EmailSuppressedEvent, 'members.disable-email', (event) =>
    membersApi.handleEmailSuppressed(event),
  );

  eventBus.register(MemberCommentEvent, (event) => lastSeenAtUpdater.handleMemberComment(event));
}
