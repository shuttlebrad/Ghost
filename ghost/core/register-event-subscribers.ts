import type { EventBus } from '#support/events';

export interface RegisterInInitServicesDependencies {
  eventBus: EventBus;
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
export function registerInInitServices(_deps: RegisterInInitServicesDependencies): void {
  // Subscribers for services initialized in `initServices` are wired here.
}
