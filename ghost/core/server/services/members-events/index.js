const DomainEvents = require('@tryghost/domain-events');
const eventBus = require('../../../shared/event-bus');
const { MemberEditedEvent } = require('../../models/events/member-events');
const settingsCache = require('../../../shared/settings-cache');
const members = require('../members');
const config = require('../../../shared/config');

class MembersEventsServiceWrapper {
  init() {
    if (this.lastSeenAtUpdater) {
      // Prevent creating duplicate DomainEvents subscribers
      return;
    }

    // Wire up all the dependencies
    const LastSeenAtUpdater = require('./last-seen-at-updater');
    const LastSeenAtCache = require('./last-seen-at-cache');

    const db = require('../../data/db');

    // Create the last seen at cache and inject it into the last seen at updater
    this.lastSeenAtCache = new LastSeenAtCache({
      services: {
        settingsCache,
      },
    });

    // Create the last seen at updater
    this.lastSeenAtUpdater = new LastSeenAtUpdater({
      services: {
        settingsCache,
      },
      getMembersApi() {
        return members.api;
      },
      db,
      eventBus: eventBus.getInstance(),
      MemberEditedEvent,
      lastSeenAtCache: this.lastSeenAtCache,
      config,
    });

    // Subscribe to domain events
    this.lastSeenAtUpdater.subscribe(DomainEvents);
  }

  // Clear the last seen at cache
  // Utility used for testing purposes
  clearLastSeenAtCache() {
    if (this.lastSeenAtCache) {
      this.lastSeenAtCache.clear();
    }
  }
}

module.exports = new MembersEventsServiceWrapper();
