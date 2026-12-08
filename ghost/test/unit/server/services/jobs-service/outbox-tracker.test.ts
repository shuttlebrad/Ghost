import assert from 'node:assert/strict';
import {
  OutboxTracker,
  RETRY_LIMIT_MS,
  RETRY_MAX_DELAY_MS,
  RETRY_MIN_DELAY_MS,
  retryDelayMs,
} from '../../../../../core/server/services/jobs-service/outbox-tracker';

const MINUTE = 60_000;

interface Row {
  type: string | null;
  ageMs: number;
}

function makeTracker({
  rows = {} as Record<string, Row>,
  retried = ['retried'],
  failRemove = false,
  failRetry = false,
  goneBeforeRetry = false,
  withRetries = true,
} = {}) {
  const removed: string[] = [];
  const found: string[] = [];
  const putBack: { id: string; delayMs: number }[] = [];
  const logs: Record<'error' | 'info' | 'warn', unknown[][]> = { error: [], info: [], warn: [] };
  const captured: { err: unknown; context?: unknown }[] = [];
  const tracker = new OutboxTracker({
    store: {
      async remove(id: string) {
        if (failRemove) {
          throw new Error('db down');
        }
        removed.push(id);
      },
      async find(id: string) {
        found.push(id);
        const row = rows[id];
        return row && { type: row.type, createdAt: new Date(Date.now() - row.ageMs) };
      },
      async retryLater(id: string, { delayMs }: { delayMs: number }) {
        if (failRetry) {
          throw new Error('db down');
        }
        if (goneBeforeRetry) {
          return undefined;
        }
        putBack.push({ id, delayMs });
        return `${id}-retry`;
      },
    },
    logging: {
      error: (...args: unknown[]) => {
        logs.error.push(args);
      },
      info: (...args: unknown[]) => {
        logs.info.push(args);
      },
      warn: (...args: unknown[]) => {
        logs.warn.push(args);
      },
    },
    sentry: { captureException: (err, context) => captured.push({ err, context }) },
    retries: withRetries ? (type) => retried.includes(type) : undefined,
  });
  return { tracker, removed, found, putBack, logs, captured };
}

const dead = (error: unknown = new Error('boom')) => ({ status: 'dead', error }) as const;

describe('OutboxTracker', function () {
  describe('a job that completed', function () {
    it('has its row removed', async function () {
      const { tracker, removed, putBack } = makeTracker({
        rows: { d1: { type: 'plain', ageMs: 0 } },
      });

      await tracker.onSettled('d1', { status: 'completed' });

      assert.deepEqual(removed, ['d1']);
      assert.deepEqual(putBack, []);
    });

    it('has its row removed without being read, whatever its type', async function () {
      const { tracker, removed, found, putBack } = makeTracker({
        rows: { d1: { type: 'retried', ageMs: 0 } },
      });

      await tracker.onSettled('d1', { status: 'completed' });

      assert.deepEqual(removed, ['d1']);
      assert.deepEqual(found, []);
      assert.deepEqual(putBack, []);
    });

    it('logs a row it could not remove instead of throwing', async function () {
      const { tracker, logs } = makeTracker({ failRemove: true });

      await tracker.onSettled('d1', { status: 'completed' });

      assert.equal(logs.error.length, 1);
      assert.match(String(logs.error[0][1]), /d1/);
    });
  });

  describe('a dead job of a type that is not retried', function () {
    it('has its row removed', async function () {
      const { tracker, removed, putBack, logs, captured } = makeTracker({
        rows: { d1: { type: 'plain', ageMs: 0 } },
      });

      await tracker.onSettled('d1', dead());

      assert.deepEqual(removed, ['d1']);
      assert.deepEqual(putBack, []);
      assert.deepEqual(logs, { error: [], info: [], warn: [] });
      assert.deepEqual(captured, []);
    });

    it('has its row removed when the tracker was given no retried types', async function () {
      const { tracker, removed, putBack } = makeTracker({
        rows: { d1: { type: 'retried', ageMs: 0 } },
        withRetries: false,
      });

      await tracker.onSettled('d1', dead());

      assert.deepEqual(removed, ['d1']);
      assert.deepEqual(putBack, []);
    });

    it('has its row removed when its type cannot be read', async function () {
      const { tracker, removed, putBack } = makeTracker({
        rows: { d1: { type: null, ageMs: 0 } },
      });

      await tracker.onSettled('d1', dead());

      assert.deepEqual(removed, ['d1']);
      assert.deepEqual(putBack, []);
    });

    it('does nothing when its row has already gone', async function () {
      const { tracker, removed, putBack, logs } = makeTracker();

      await tracker.onSettled('d1', dead());

      assert.deepEqual(removed, []);
      assert.deepEqual(putBack, []);
      assert.deepEqual(logs.error, []);
    });
  });

  describe('a dead job of a type that is retried', function () {
    it('has its row put back with a delay, and is not removed', async function () {
      const { tracker, removed, putBack } = makeTracker({
        rows: { d1: { type: 'retried', ageMs: 10 * MINUTE } },
      });

      await tracker.onSettled('d1', dead());

      assert.deepEqual(removed, []);
      assert.equal(putBack.length, 1);
      assert.equal(putBack[0].id, 'd1');
      // The row's age is read from the clock, so the delay is a little over it.
      assert.ok(putBack[0].delayMs >= 10 * MINUTE && putBack[0].delayMs < 11 * MINUTE);
    });

    it('logs the retry as a warning that names both dispatch ids, and not as a final failure', async function () {
      const { tracker, logs, captured } = makeTracker({
        rows: { d1: { type: 'retried', ageMs: 0 } },
      });

      await tracker.onSettled('d1', dead());

      assert.deepEqual(logs.error, []);
      assert.equal(logs.warn.length, 1);
      const [fields, message] = logs.warn[0] as [{ system: Record<string, unknown> }, string];
      assert.equal(fields.system.event, 'jobs_outbox.retry_scheduled');
      assert.equal(fields.system.dispatch_id, 'd1');
      assert.equal(fields.system.retry_dispatch_id, 'd1-retry');
      assert.equal(fields.system.job_type, 'retried');
      assert.equal(fields.system.retry_in_ms, RETRY_MIN_DELAY_MS);
      assert.match(message, /retried \(dispatch d1\) failed and will be retried in 30000ms/);
      // The jobs service reports each attempt's error; the tracker adds none.
      assert.deepEqual(captured, []);
    });

    it('is removed, logged and sent to Sentry as a final failure once its row is past the age limit', async function () {
      const error = new Error('boom');
      const { tracker, removed, putBack, logs, captured } = makeTracker({
        rows: { d1: { type: 'retried', ageMs: RETRY_LIMIT_MS } },
      });

      await tracker.onSettled('d1', dead(error));

      assert.deepEqual(removed, ['d1']);
      assert.deepEqual(putBack, []);
      assert.deepEqual(logs.warn, []);
      assert.equal(logs.error.length, 1);
      const [logged, fields, message] = logs.error[0] as [
        unknown,
        { system: Record<string, unknown> },
        string,
      ];
      assert.equal(logged, error);
      assert.equal(fields.system.event, 'jobs_outbox.retries_exhausted');
      assert.equal(fields.system.dispatch_id, 'd1');
      assert.equal(fields.system.job_type, 'retried');
      assert.match(message, /failed for the last time/);
      assert.match(message, /will not be retried/);
      assert.deepEqual(captured, [
        {
          err: error,
          context: { tags: { job_type: 'retried', dispatch_id: 'd1', final_failure: 'true' } },
        },
      ]);
    });

    it('is still retried just inside the age limit', async function () {
      const { tracker, removed, putBack } = makeTracker({
        rows: { d1: { type: 'retried', ageMs: RETRY_LIMIT_MS - MINUTE } },
      });

      await tracker.onSettled('d1', dead());

      assert.deepEqual(removed, []);
      assert.deepEqual(putBack, [{ id: 'd1', delayMs: RETRY_MAX_DELAY_MS }]);
    });

    it('logs a row it could not put back instead of throwing', async function () {
      const { tracker, logs } = makeTracker({
        rows: { d1: { type: 'retried', ageMs: 0 } },
        failRetry: true,
      });

      await tracker.onSettled('d1', dead());

      assert.deepEqual(logs.warn, []);
      assert.equal(logs.error.length, 1);
      assert.match(String(logs.error[0][1]), /d1 settled but its row remains/);
    });

    it('logs nothing when the row went before it could be put back', async function () {
      const { tracker, logs, removed } = makeTracker({
        rows: { d1: { type: 'retried', ageMs: 0 } },
        goneBeforeRetry: true,
      });

      await tracker.onSettled('d1', dead());

      assert.deepEqual(removed, []);
      assert.deepEqual(logs, { error: [], info: [], warn: [] });
    });
  });

  describe('retryDelayMs', function () {
    it('is the age of the row, so each wait is about twice the last', function () {
      assert.equal(retryDelayMs(2 * MINUTE), 2 * MINUTE);
      assert.equal(retryDelayMs(20 * MINUTE), 20 * MINUTE);
    });

    it('is never shorter than the minimum or longer than the maximum', function () {
      assert.equal(retryDelayMs(0), RETRY_MIN_DELAY_MS);
      assert.equal(retryDelayMs(1000), RETRY_MIN_DELAY_MS);
      assert.equal(retryDelayMs(5 * 60 * MINUTE), RETRY_MAX_DELAY_MS);
    });
  });
});
