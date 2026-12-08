import assert from 'node:assert/strict';
import DeliverEventJob from '../../../../../core/server/lib/event-outbox/deliver-event-job';

describe('DeliverEventJob', function () {
  it('has a stable type, and is replayed after a restart and retried after a failure', function () {
    assert.equal(DeliverEventJob.type, 'deliver-event');
    assert.equal(DeliverEventJob.replayAfterRestart, true);
    assert.equal(DeliverEventJob.retryAfterFailure, true);
  });

  it('survives the payload JSON round-trip', function () {
    const job = new DeliverEventJob({
      eventId: 'event-1',
      event: 'thing.happened',
      subscriber: 'things.react',
      payload: { thingId: 'thing-1', at: '2026-01-01T00:00:00.000Z', tags: ['a'], none: null },
    });

    const rehydrated = new DeliverEventJob(JSON.parse(JSON.stringify(job)));

    assert.deepEqual({ ...rehydrated }, { ...job });
    assert.deepEqual(
      { ...rehydrated },
      {
        eventId: 'event-1',
        event: 'thing.happened',
        subscriber: 'things.react',
        payload: { thingId: 'thing-1', at: '2026-01-01T00:00:00.000Z', tags: ['a'], none: null },
      },
    );
  });
});
