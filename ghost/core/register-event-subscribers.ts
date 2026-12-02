import type { EventBus } from '#support/events';
import {
  MemberCommentEvent,
  type MemberCommentEventPayload,
} from './shared/events/member-comment-event';

export interface LastSeenAtUpdaterEventHandlers {
  handleMemberComment(event: MemberCommentEventPayload): Promise<void>;
}

export interface RegisterInInitServicesDependencies {
  eventBus: EventBus;
  lastSeenAtUpdater: LastSeenAtUpdaterEventHandlers;
}

/**
 * Registers typed event subscribers for services initialized in `initServices`.
 *
 * `boot.js` calls this at the end of `initServices`, after every service's `init()`
 * has finished. Because legacy listeners registered inside their owning service's
 * `init()`, a subscriber wired here misses any event emitted during `initServices`
 * before this call. This does not affect `member.commented`; each migration slice
 * must check its events for emits during boot and either state the exception or
 * move the registration call.
 */
export function registerInInitServices({
  eventBus,
  lastSeenAtUpdater,
}: RegisterInInitServicesDependencies): void {
  eventBus.register(MemberCommentEvent, {
    afterCommit: [(event) => lastSeenAtUpdater.handleMemberComment(event)],
  });
}
