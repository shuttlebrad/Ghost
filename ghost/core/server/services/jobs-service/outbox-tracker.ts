import type { JobSettlement } from '@tryghost/adapter-base-jobs';
import type { JobsErrorReporter, JobsLogger } from './jobs-service';

export interface SettledRowStore {
  remove(id: string): Promise<void>;
  find(id: string): Promise<{ type: string | null; createdAt: Date } | undefined>;
  retryLater(id: string, options: { delayMs: number }): Promise<string | undefined>;
}

// The table has no attempt count, so retries are bounded by the row's age,
// counted from its first dispatch. A job that fails is tried again after a
// delay equal to that age, within these bounds, so each wait is about twice
// the last: roughly 30s, 1m, 2m, 4m and so on up to an hour, then hourly.
export const RETRY_MIN_DELAY_MS = 30_000;
export const RETRY_MAX_DELAY_MS = 60 * 60_000;
// A job that fails once its row is this old is not tried again. That allows
// about thirty attempts.
export const RETRY_LIMIT_MS = 24 * 60 * 60_000;

export function retryDelayMs(ageMs: number): number {
  return Math.min(RETRY_MAX_DELAY_MS, Math.max(RETRY_MIN_DELAY_MS, ageMs));
}

export interface OutboxTrackerOptions {
  store: SettledRowStore;
  logging: JobsLogger;
  sentry?: JobsErrorReporter;
  // Whether a job type set retryAfterFailure. Left out, no type is retried.
  retries?: (type: string) => boolean;
}

// Ends an outbox row's life once its job has settled, completed or dead. The
// row stays until then so a job lost after hand-off can be handed over again.
// A dead job of a type that sets retryAfterFailure has its row put back to be
// handed over again later instead, until the row is RETRY_LIMIT_MS old.
export class OutboxTracker {
  readonly #store: SettledRowStore;
  readonly #logging: JobsLogger;
  readonly #sentry?: JobsErrorReporter;
  readonly #retries: (type: string) => boolean;

  constructor({ store, logging, sentry, retries = () => false }: OutboxTrackerOptions) {
    this.#store = store;
    this.#logging = logging;
    this.#sentry = sentry;
    this.#retries = retries;
  }

  // A failure leaves the row to be handed over again; it never changes the
  // job's own outcome
  onSettled = async (id: string, settlement: JobSettlement): Promise<void> => {
    try {
      if (settlement.status === 'dead') {
        await this.#onDead(id, settlement.error);
      } else {
        await this.#store.remove(id);
      }
    } catch (err) {
      this.#logging.error(err, `[Jobs Outbox] job ${id} settled but its row remains`);
    }
  };

  // The jobs service has already logged this attempt's error and sent it to
  // Sentry. What is logged here says what happens to the job next.
  async #onDead(id: string, error: unknown): Promise<void> {
    const row = await this.#store.find(id);
    if (!row) {
      return;
    }
    const { type, createdAt } = row;
    if (type === null || !this.#retries(type)) {
      await this.#store.remove(id);
      return;
    }

    const ageMs = Date.now() - createdAt.getTime();
    if (ageMs >= RETRY_LIMIT_MS) {
      await this.#store.remove(id);
      this.#logging.error(
        error,
        {
          system: {
            event: 'jobs_outbox.retries_exhausted',
            dispatch_id: id,
            job_type: type,
            age_ms: ageMs,
          },
        },
        `[Jobs Outbox] ${type} (dispatch ${id}) failed for the last time, ${ageMs}ms after it was dispatched; it will not be retried and its row is removed`,
      );
      this.#sentry?.captureException(error, {
        tags: { job_type: type, dispatch_id: id, final_failure: 'true' },
      });
      return;
    }

    const delayMs = retryDelayMs(ageMs);
    const retryId = await this.#store.retryLater(id, { delayMs });
    if (retryId === undefined) {
      return;
    }
    this.#logging.warn(
      {
        system: {
          event: 'jobs_outbox.retry_scheduled',
          dispatch_id: id,
          retry_dispatch_id: retryId,
          job_type: type,
          age_ms: ageMs,
          retry_in_ms: delayMs,
        },
      },
      `[Jobs Outbox] ${type} (dispatch ${id}) failed and will be retried in ${delayMs}ms as dispatch ${retryId}`,
    );
  }
}
