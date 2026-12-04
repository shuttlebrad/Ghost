import type { Knex } from 'knex';
import { defineService } from '../../../support/define-service';
import type { GhostEventBus } from '../../../shared/event-bus';
import type { RequestContext } from '../../../shared/request-context';
import type { GiftLinkChange } from './changes';
import { GiftLinkAddedEvent, GiftLinkResetEvent, GiftLinksRemovedEvent } from './events';
import { GiftLinksService } from './service';

function emitGiftLinkChange(
  eventBus: GhostEventBus,
  trx: Knex.Transaction,
  context: RequestContext,
  change: GiftLinkChange,
): Promise<void> {
  switch (change.type) {
    case 'GiftLinkAdded':
      return eventBus.emitInTransaction(
        GiftLinkAddedEvent,
        {
          type: change.type,
          verb: 'edited',
          previous: change.previous,
          next: change.next,
        },
        { transacting: trx, context },
      );
    case 'GiftLinkReset':
      return eventBus.emitInTransaction(
        GiftLinkResetEvent,
        {
          type: change.type,
          verb: 'edited',
          previous: change.previous,
          next: change.next,
        },
        { transacting: trx, context },
      );
    case 'GiftLinksRemoved':
      return eventBus.emitInTransaction(
        GiftLinksRemovedEvent,
        {
          type: change.type,
          changes: change.changes.map((item) => ({
            type: item.type,
            verb: 'edited' as const,
            previous: item.previous,
            next: item.next,
          })),
        },
        { transacting: trx, context },
      );
  }
}

// Constructed by init() at boot, not at import: knex and the event bus are only available once
// boot has connected the database and initialized the bus.
export default defineService('Gift Links', () => {
  const { knex } = require('../../data/db');
  const eventBus: GhostEventBus = require('../../../shared/event-bus').getInstance();
  // Each change is emitted in the command's transaction so staff history commits or rolls back with it.
  return new GiftLinksService({
    knex,
    onGiftLinkUpdated: (trx, context, change) => emitGiftLinkChange(eventBus, trx, context, change),
  });
});
