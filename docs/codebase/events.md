# Events

Ghost Core has a typed in-process event bus. A producer emits an event to say
that something happened, and boot decides who is told. The producer does not
know its subscribers.

An event is defined once, with a name and a Zod schema. The definition gives
emitters and subscribers the payload type, and the bus checks each payload
against it. Definitions use `defineEvent` from `#support/events`, and the
bus is `EventBus` from `#foundation/events`. The
[Support](../../framework/support/README.md#events) and
[Foundation](../../framework/foundation/README.md#events) READMEs are the API
reference, and this guide covers how Ghost uses them.

- `provideEventBus()` in
  [`ghost/bootstrap/event-bus.ts`](../../ghost/bootstrap/event-bus.ts) builds
  Ghost's one bus, with the logger and
  [`afterCommit`](../../ghost/core/server/lib/after-commit.ts).
  [`boot.js`](../../ghost/core/boot.js) calls it before `initCore`, clears its
  subscribers and adds it to `site` as `eventBus`.
- [`ghost/core/register-event-subscribers.ts`](../../ghost/core/register-event-subscribers.ts)
  is the one place subscribers are registered.

## Emitting

`eventBus.emit(event, payload, { transacting? })` checks the payload against
the event's schema and delivers it to the event's subscribers.

- **Without `transacting`**, subscribers are called before `emit` returns. An
  `async` subscriber runs up to its first `await`.
- **With `transacting`**, subscribers are called once the outermost
  transaction has committed, and not at all if it rolls back with an error.
  Pass it whenever the emitter is inside a transaction, so subscribers do not
  hear about a change that was not saved. A rollback without an error is the
  [exception](#what-the-bus-does-not-do).

The emitter does not wait for subscribers, and a subscriber's failure is
logged and affects neither the emitter nor the other subscribers.

A service root that emits takes the bus as
`Pick<SiteDependencies, 'eventBus'>` and passes it to the classes that emit,
as the [services guide](../../ghost/core/server/services/README.md#what-boot-hands-a-root)
describes.

[`member.commented`](../../ghost/core/shared/events/member-comment-event.ts)
is the example to read. The
[comments service](../../ghost/core/server/services/comments/comments-service.js)
emits it and does not know that the members events service updates the
member's last-seen time from it, in `handleMemberComment` on
[`LastSeenAtUpdater`](../../ghost/core/server/services/members-events/last-seen-at-updater.js).

## What the bus does not do

- **Delivery is at most once.** A subscriber that throws is logged and not
  retried. A process that stops between the commit and the delivery loses the
  event. For a subscriber that must run if the change was saved, emit through
  the [event outbox](#events-that-must-not-be-lost), and read
  [what it guarantees](#what-it-guarantees) first.
- **A subscriber cannot write in the emitter's transaction.** It runs after
  the commit, so its write is a separate write that can fail on its own. A
  write that must be saved or rolled back with the change belongs in the code
  that makes the change.
- **A rollback without an error is not seen as a rollback.** Under Knex's
  defaults `trx.rollback()` with no argument resolves the transaction as if it
  had committed, so subscribers still hear about that change. Roll back by
  throwing from the transaction, or with `trx.rollback(error)`.

## Events that must not be lost

Some reactions must happen if the change happened: once a suppression is
stored, the member's email must be disabled. On the bus that reaction is
started from memory after the commit, so a process that stops between the two
loses it and nothing notices.

The event outbox, [`EventOutbox`](../../ghost/core/server/lib/event-outbox/event-outbox.ts),
records the event in the emitter's transaction as one
[job](jobs.md) per subscriber, and the jobs service delivers each after the
commit. The change and its deliveries are saved or rolled back together. Boot
builds one outbox from the jobs service and the bus and passes it to the code
that emits and to subscriber registration.

```ts
// register-event-subscribers.ts
eventOutbox.register(EmailSuppressedEvent, 'members.disable-email', (event) =>
  membersApi.handleEmailSuppressed(event),
);

// the emitter, inside its transaction
await eventOutbox.emit(EmailSuppressedEvent, payload, { transacting });
```

A subscriber is called with the payload and with `{ eventId }`, which
identifies the emit. The Mailgun subscriber above does not need it;
[Making a subscriber safe to repeat](#making-a-subscriber-safe-to-repeat) says
when one does.

- **`emit` needs the transaction and is awaited**, because it writes. It
  rejects a payload that fails the schema, or that could not be read back from
  JSON, and stores nothing; let that roll the transaction back.
- **`emit` also emits on the bus** with the same transaction, so an event's
  ordinary subscribers still hear it after the commit, at most once.
- **A subscriber has a name**, such as `members.disable-email`. The name is
  stored with each delivery, so renaming or removing a subscriber fails the
  deliveries already stored for it.
- **`eventId` is stored with each delivery too**, so a subscriber is given the
  same id every time one delivery runs. Every subscriber of one emit gets the
  same id, and two emits never share one.
- **Register before the first emit.** `emit` stores a delivery for each
  subscriber registered at that moment, so an event emitted earlier in boot
  than `registerInInitServices` stores none.

The Mailgun suppression is the example of the pattern, not a rule that every
event should follow.
[`mailgun-email-suppression-list.js`](../../ghost/core/server/services/email-suppression-list/mailgun-email-suppression-list.js)
stores the suppression and emits
[`email.suppressed`](../../ghost/core/shared/events/email-suppressed-event.ts)
in one transaction, and `handleEmailSuppressed` in
[`members-api.js`](../../ghost/core/server/services/members/members-api/members-api.js)
is its subscriber.

Use the outbox when losing the reaction leaves data wrong and nothing else
would put it right. Most events do not need it: the bus is simpler, and a
delivery through the outbox is a job, with a job's cost and delay. A write that
must be visible the moment the change commits, such as an audit row or a flag
the next request reads, belongs in the emitter's own transaction as a direct
call, not in a subscriber of either kind.

### What it guarantees

The guarantee is the jobs service's, and depends on `services:jobs:outbox`,
the jobs outbox's config, which the [jobs guide](jobs.md#testing) describes:

| Setup                                               | Process stops between commit and delivery | Process stops during the subscriber                              | Subscriber throws                                                            |
| --------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Jobs outbox off (the default, and always on SQLite) | Lost                                      | Lost                                                             | Logged, not retried                                                          |
| Jobs outbox on, `keepUntilSettled` off              | Delivered: the row survives               | Lost: the row is deleted when it is handed over                  | Logged, not retried: the row has already gone                                |
| Jobs outbox on, `keepUntilSettled` on (MySQL)       | Delivered                                 | Delivered again once the lease runs out (two minutes by default) | Retried after a growing wait, for up to 24 hours from the emit; then removed |

- **With the jobs outbox off, delivery is at most once**, as on the bus. The
  outbox then adds only that the event is checked before it is emitted and
  that its subscriber runs as a job.
- **Only with `keepUntilSettled` on is a delivery run until it succeeds**, and
  then not for ever. `DeliverEventJob` sets `replayAfterRestart` and
  `retryAfterFailure`, and both act only where the jobs outbox keeps a row
  until its job settles. In the other two setups a subscriber that throws is
  logged, reported to Sentry and not run again.
- **A retry waits longer each time, and stops after 24 hours.** The jobs guide
  gives the [waits and the log events](jobs.md#retrying-a-job-that-throws). A
  delivery that still fails once it is 24 hours old is removed and reported as
  a final failure, so a subscriber that fails for longer than that loses the
  event.
- **A subscriber that can never succeed is retried all the same**: one that
  was renamed or removed, or a stored payload the schema no longer reads. Each
  attempt is logged and reported until the 24 hours are up.
- **An older process can fail a delivery during a rolling deploy**, when it
  takes one for a subscriber it does not know. With `keepUntilSettled` on the
  delivery is retried, and a newer process can take it; otherwise it is lost.

### A subscriber runs outside any transaction

The outbox does not open a transaction around a subscriber, and the emitter's
has already committed. This is deliberate.

A transaction around the subscriber would stay open for as long as the
subscriber runs. Many subscribers call another system: a payment provider, a
webhook, an email service. The transaction would then hold its row locks while
Ghost waits for that system to answer, and for the length of its outage when
it does not. Other requests that need those rows would wait with it.

It is still correct without one, because of the order things happen in. In
the setup that [keeps rows until their jobs settle](#what-it-guarantees), a
delivery's row is removed only after the subscriber has returned without
throwing. If the process stops while the subscriber runs, or the subscriber
throws, the row is still there and the delivery runs again. In the other
setups a delivery is at most once whatever the subscriber does, and a
transaction around it would not change that.

The price is that a subscriber can run more than once for one emit: when the
process stops after the subscriber's work is done and before the row is
removed, when the subscriber throws part of the way through, or when a
process stalls for longer than the lease and another starts the same delivery.
So a subscriber must be safe to repeat. A subscriber that writes several
things together opens its own transaction for them, and keeps calls to other
systems out of it.

### Making a subscriber safe to repeat

There are three ways, and a subscriber uses the first that fits.

1. **Make the write the same the second time.** Setting a flag, or setting a
   field to a value the payload gives, leaves the same result however often it
   runs. Use this whenever the reaction can be written that way; it needs no
   `eventId`. `members.disable-email` sets `email_disabled` to true.
2. **Give another system a key to deduplicate on.** When the subscriber calls
   a system that accepts one, such as an idempotency key on a payment API or
   an id header on a webhook, pass a key built from `eventId` and the
   subscriber's name. The key is stored with the delivery, so it is the same
   on every attempt, and the other system drops the repeat. The subscriber's
   name is part of the key because every subscriber of the event gets the same
   `eventId`. How long that system remembers a key is its own rule: check it
   against the 24 hours a delivery can be retried for.
3. **Record `eventId` with a local write that is not the same the second
   time.** Inserting a row or adding to a counter doubles on a repeat. Do the
   write in the subscriber's own transaction, and in that transaction also
   record `eventId` somewhere with a unique key: a column on the row it
   inserts, or a table the subscriber owns. A repeat finds the id already
   recorded and skips the write. The unique key matters because two runs can
   overlap: the second to commit fails on it and rolls its write back.

The second way looks like this, with a made-up event and payment API:

```ts
eventOutbox.register(OrderPaidEvent, 'receipts.charge-fee', async (event, { eventId }) => {
  await paymentApi.charge(event.orderId, { idempotencyKey: `receipts.charge-fee:${eventId}` });
});
```

None of these makes a call safe when the other system has no deduplication,
such as sending an email. Recording `eventId` locally cannot be made part of
that call, so there is a gap on one side of it, and the subscriber chooses
which:

- **Call first, record after.** A stop between the two repeats the call, so
  it can happen twice and is never skipped. Choose this when a duplicate is
  only a nuisance and a miss is not acceptable.
- **Record first, in its own committed write, then call.** A stop or a failure
  between the two leaves the id recorded, so the repeat skips the call and it
  can be lost. Choose this when a duplicate does more harm than a miss.

### Rules for an event emitted through the outbox

- **The payload survives JSON.** A delivery stores the payload as the schema
  encodes it (`z.encode`) and reads it back with `z.decode`. Where the payload
  holds a date, or anything else JSON cannot hold, that field is a Zod codec.
  The bus still checks the payload as it was emitted, with `safeParse`, so the
  codec must also read the emitted value: `email.suppressed` reads its
  `timestamp` from ISO text or from a `Date`. This is the one exception to
  "no codecs" under [Defining an event](#defining-an-event). Give each such
  event a test that encodes a sample, reads it back from JSON and compares, as
  [`email-suppressed-event.test.ts`](../../ghost/test/unit/shared/events/email-suppressed-event.test.ts)
  does.
- **The payload holds ids and small values, not records.** A delivery can be
  read long after it was written, and its row has a size limit, so a
  subscriber reads what it needs when it runs.
- **A schema change is a change to stored data.** A delivery written before a
  deploy is read after it. Add optional fields; do not rename or remove a
  field, or narrow one.
- **A subscriber is safe to run more than once, and twice at the same
  time.** A delivery can run again after a restart, after it throws, or while
  the first run is only stalled; the [jobs guide](jobs.md#testing) says when.
  See [Making a subscriber safe to repeat](#making-a-subscriber-safe-to-repeat).
- **A subscriber throws only when another attempt could succeed.** A throw
  asks for a retry. For a delivery it can never act on, such as a member that
  no longer exists, it returns.
- **Order is not guaranteed**, between events or between the subscribers of
  one event. A subscriber reads the current state and does not assume it is
  the state the event described.

## Defining an event

- **Where.** A definition lives in
  [`ghost/core/shared/events/`](../../ghost/core/shared/events/), which every
  layer can import.
- **Name.** `noun.past_tense`, such as `member.commented`. Names are unique
  across Core, and the completeness test rejects a duplicate.
- **Schema.** A schema is the domain shape of the payload: what subscribers
  read. It has no database row codecs, transforms, defaults or coercion,
  because the bus delivers the object that was emitted, not the parsed one.
  An event emitted through the event outbox may need a codec for a
  [value JSON cannot hold](#rules-for-an-event-emitted-through-the-outbox).
- **Synchronous schema.** Every check in the schema is synchronous. The bus
  validates with `safeParse`, which cannot wait for an async refinement.
- **Payload type.** Export `EventPayload<typeof TheEvent>` beside the
  definition. Subscribers import that type and never the definition.
- **Allowlist.** A service implementation may import only the files in
  `shared/events/` that `serviceDependencyAllowlist` in
  [`.dependency-cruiser.cjs`](../../.dependency-cruiser.cjs) names. Add the
  new definition there, with its reason, or `pnpm lint:boundaries` rejects the
  import.

## Subscribing a service

A service exposes a handler method and the type of the handlers it offers. It
never subscribes itself. `registerInInitServices` in
[`register-event-subscribers.ts`](../../ghost/core/register-event-subscribers.ts)
connects each event to its handlers with `eventBus.register(event, handler)`.

Boot calls it once every service in `initServices` has initialized and before
jobs start. A subscriber registered there misses an event emitted earlier in boot,
so check whether the event is emitted during boot.

A subscriber that [must not miss the event](#events-that-must-not-be-lost) is
registered in the same function, with `eventOutbox.register(event, name, handler)`.

## Testing

- **Assert `logger.warn` is not called.** A payload that fails its schema is
  logged and still delivered, so a test that ignores the logger passes with a
  wrong schema. Give the bus a stubbed logger and assert on it, or call
  `setThrowOnValidationError(true)`.
- **Get boot's bus from `getEventBus()`.** `provideEventBus()` keeps the bus
  on `globalThis`, so a test reaches the bus boot built whichever copy of the
  module it loads. A unit test of a root builds its own `EventBus` and passes
  it to `init`.
- **Wait with `allSettled()`.** `getEventBusForTests()` in
  [`ghost/test/utils/event-bus.ts`](../../ghost/test/utils/event-bus.ts)
  returns the bus's test helpers. The shared test setup already waits for the
  bus to settle after each test.
- **Test the registration.** The tests are under
  [`ghost/test/unit/register-event-subscribers/`](../../ghost/test/unit/register-event-subscribers/),
  with dependency helpers in
  [`ghost/test/utils/register-event-subscribers.ts`](../../ghost/test/utils/register-event-subscribers.ts).
  [`completeness.test.ts`](../../ghost/test/unit/register-event-subscribers/completeness.test.ts)
  fails when a defined event has no subscriber, on the bus or on the event
  outbox, and is not listed there as having none.
- **Test an outbox emitter with a real transaction.** Give the emitter an
  outbox stub, or an `EventOutbox` built from a stubbed `dispatch`, and assert
  that a failed `emit` rolls the change back, as
  [`mailgun-email-suppression-list.test.ts`](../../ghost/test/unit/server/services/email-suppression-list/mailgun-email-suppression-list.test.ts)
  does. A test that needs the subscriber to have run waits for its result,
  as for any [job](jobs.md#testing).

## Porting a domain event

Most of Core's events are still domain events: class instances dispatched
through
[`@tryghost/domain-events`](../../packages/domain-events/src/domain-events.ts),
with subscribers that register themselves. To port one:

1. Replace its class with a `defineEvent` definition. The payload is flat:
   the fields the class kept in `data` and its `timestamp` become fields of
   the schema, and the emitter sets `timestamp`.
2. Emit it through the bus. Keep the timing it had: `DomainEvents.dispatch`
   calls subscribers before it returns, as `emit` without `transacting` does.
3. Turn each listener into a handler method on its service, and register it
   in `register-event-subscribers.ts`. Keep the listener's own error handling.

Port one event per commit. Before adding `transacting` to an existing emit,
read every subscriber: one that relied on running before the emit returned
will now run later.

## Design notes

### Why Zod

One declaration gives both the static type, through `z.infer`, and the
runtime check. Every delivery is in-process today. If events are ever queued
across an upgrade, the schema is also where a payload's version would be
checked.

### Why not `node:events`

Domain events wrap a plain `EventEmitter`. An `EventEmitter` does not await an
async listener, so its rejection is unhandled. A listener that throws stops
the listeners after it and throws into the emitter. It has no notion of a
transaction, so a listener cannot wait for the emitter's commit. Payloads are
unchecked. Domain events catch and log a listener's error, but that solves
only one part.
