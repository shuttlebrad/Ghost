import type { Knex } from 'knex';
import type { EmailSuppressedEventPayload } from '../../../../shared/events/email-suppressed-event';

/** The typed events the members API handles. Boot registers each method as a subscriber. */
export interface MembersApiEventHandlers {
  handleEmailSuppressed(
    event: EmailSuppressedEventPayload,
    options: { transacting: Knex.Transaction },
  ): Promise<void>;
}
