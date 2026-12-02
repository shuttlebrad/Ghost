import assert from 'node:assert/strict';
import sinon from 'sinon';
import { randomUUID } from 'node:crypto';
import { setImmediate as flushEventLoop } from 'node:timers/promises';

import { AutoFillingMap } from '../../../../../core/server/lib/auto-filling-map';
import type {
  InternalApiKey,
  InternalIntegrationSlug,
} from '../../../../../core/server/services/internal-keys';
import { StartAutomationsPollEvent } from '../../../../../core/shared/events/start-automations-poll-event';
import * as automationsApi from '../../../../../core/server/services/automations/automations-api';
import { poll } from '../../../../../core/server/services/automations/poll';
import { welcomeEmailAutomationPoll } from '../../../../../core/server/services/automations/welcome-email-automation-poll';
import { AutomationsService } from '../../../../../core/server/services/automations/service';

vi.mock(
  '../../../../../core/server/services/automations/automations-api',
  async (importOriginal) => ({
    ...(await importOriginal<typeof automationsApi>()),
    notify: vi.fn(),
  }),
);

vi.mock('../../../../../core/server/services/automations/poll', () => ({
  poll: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../../core/server/services/automations/welcome-email-automation-poll', () => ({
  welcomeEmailAutomationPoll: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../../../../core/server/services/member-welcome-emails', () => ({
  default: { service: {} },
}));

type InitOptions = Parameters<AutomationsService['init']>[0];
type DomainEvents = InitOptions['domainEvents'];
type DomainEventsStub = sinon.SinonStubbedInstance<DomainEvents>;
type EventBus = InitOptions['eventBus'];
type EventBusStub = sinon.SinonStubbedInstance<EventBus>;
type SchedulerAdapter = InitOptions['schedulerAdapter'];
type SchedulerAdapterStub = sinon.SinonStubbedInstance<SchedulerAdapter>;

describe('automations service', function () {
  let automations: AutomationsService;
  let domainEvents: DomainEventsStub;
  let eventBus: EventBusStub;
  let schedulerAdapter: SchedulerAdapterStub;
  let initOptions: InitOptions;

  beforeEach(function () {
    const internalKeys = new AutoFillingMap<InternalIntegrationSlug, Promise<InternalApiKey>>(
      (slug) => Promise.reject(new Error(`Test internalKeys not seeded for slug ${slug}`)),
    );
    internalKeys.set('ghost-scheduler', Promise.resolve({ id: 'k1', secret: 'aaaa' }));

    automations = new AutomationsService();
    domainEvents = {
      subscribe: sinon.stub(),
    };
    eventBus = {
      emit: sinon.stub(),
    };
    schedulerAdapter = {
      schedule: sinon.stub(),
      register: sinon.stub(),
    };
    initOptions = {
      domainEvents,
      eventBus,
      apiUrl: 'https://fake.example.com/ghost/api/admin',
      schedulerAdapter,
      siteUuid: randomUUID(),
      internalKeys,
    };
  });

  afterEach(function () {
    sinon.restore();
    vi.resetAllMocks();
  });

  describe('init', function () {
    it('emits a StartAutomationsPollEvent', async function () {
      automations.init(initOptions);
      await flushEventLoop();
      sinon.assert.calledOnceWithExactly(eventBus.emit, StartAutomationsPollEvent, {});
    });

    it('does not call domainEvents.subscribe across repeated init calls', function () {
      automations.init(initOptions);
      automations.init(initOptions);
      automations.init(initOptions);
      automations.init(initOptions);
      automations.init(initOptions);
      sinon.assert.notCalled(domainEvents.subscribe);
    });
  });

  describe('poll handlers', function () {
    it('are no-ops before init', async function () {
      await automations.handleAutomationsPoll();
      await automations.handleWelcomeEmailAutomationPoll();

      expect(poll).not.toHaveBeenCalled();
      expect(welcomeEmailAutomationPoll).not.toHaveBeenCalled();
    });

    it('invokes poll and prevents overlapping invocations with one queued follow-up', async function () {
      const firstRun = Promise.withResolvers<void>();
      vi.mocked(poll).mockReturnValueOnce(firstRun.promise).mockResolvedValue(undefined);

      automations.init(initOptions);

      const call1 = automations.handleAutomationsPoll();
      const call2 = automations.handleAutomationsPoll();
      const call3 = automations.handleAutomationsPoll();

      expect(poll).toHaveBeenCalledTimes(1);

      firstRun.resolve();
      await Promise.all([call1, call2, call3]);

      expect(poll).toHaveBeenCalledTimes(2);
    });

    it('invokes welcomeEmailAutomationPoll and prevents overlapping invocations with one queued follow-up', async function () {
      const firstRun = Promise.withResolvers<void>();
      vi.mocked(welcomeEmailAutomationPoll)
        .mockReturnValueOnce(firstRun.promise)
        .mockResolvedValue(undefined);

      automations.init(initOptions);

      const call1 = automations.handleWelcomeEmailAutomationPoll();
      const call2 = automations.handleWelcomeEmailAutomationPoll();
      const call3 = automations.handleWelcomeEmailAutomationPoll();

      expect(welcomeEmailAutomationPoll).toHaveBeenCalledTimes(1);

      firstRun.resolve();
      await Promise.all([call1, call2, call3]);

      expect(welcomeEmailAutomationPoll).toHaveBeenCalledTimes(2);
    });
  });

  describe('label additions', function () {
    it('notifies automations with the label and members', async function () {
      const notify = vi.mocked(automationsApi.notify).mockResolvedValue(undefined);
      const event = {
        labelId: 'label',
        memberIds: ['member-1', 'member-2'],
        isBulk: false,
      };
      await automations.handleLabelAdded(event);

      expect(notify).toHaveBeenCalledExactlyOnceWith({ eventName: 'label_added', ...event });
    });
  });

  describe('enqueueing poll', function () {
    beforeEach(async function () {
      automations.init(initOptions);
      await flushEventLoop();
      eventBus.emit.resetHistory();
    });

    it('emits a StartAutomationsPollEvent if date is in the past', async function () {
      const past = new Date(Date.now() - 1000);
      await automations.__testOnlyEnqueuePollAt(past);

      sinon.assert.calledOnceWithExactly(eventBus.emit, StartAutomationsPollEvent, {});

      sinon.assert.notCalled(schedulerAdapter.schedule);
    });

    it('emits a StartAutomationsPollEvent if date is now', async function () {
      const now = new Date('2026-01-01T00:00:00.000Z');
      sinon.useFakeTimers({ now, toFake: ['Date'] });

      await automations.__testOnlyEnqueuePollAt(now);

      sinon.assert.calledOnceWithExactly(eventBus.emit, StartAutomationsPollEvent, {});

      sinon.assert.notCalled(schedulerAdapter.schedule);
    });

    it('schedules an in-memory timer if date is in the future', async function () {
      const clock = sinon.useFakeTimers(new Date('2026-01-01T00:00:00.000Z').getTime());
      const future = new Date(Date.now() + 1000);

      await automations.__testOnlyEnqueuePollAt(future);
      await clock.tickAsync(999);

      sinon.assert.notCalled(eventBus.emit);

      await clock.tickAsync(1);

      sinon.assert.calledOnceWithExactly(eventBus.emit, StartAutomationsPollEvent, {});
    });

    it('can schedule a timer for far in the future, avoiding setTimeout limits', async function () {
      const clock = sinon.useFakeTimers(new Date('2026-01-01T00:00:00.000Z').getTime());
      const thirtyDays = 30 * 24 * 60 * 60 * 1000;
      const future = new Date(Date.now() + thirtyDays);

      await automations.__testOnlyEnqueuePollAt(future);

      await clock.tickAsync(thirtyDays - 1);

      sinon.assert.notCalled(eventBus.emit);

      await clock.tickAsync(1);

      sinon.assert.calledOnceWithExactly(eventBus.emit, StartAutomationsPollEvent, {});
    });

    it('cancels future in-memory timers if the date is sooner than the previous date', async function () {
      const clock = sinon.useFakeTimers(new Date('2026-01-01T00:00:00.000Z').getTime());
      const later = new Date(Date.now() + 10_000);
      const sooner = new Date(Date.now() + 5000);

      await automations.__testOnlyEnqueuePollAt(later);
      await automations.__testOnlyEnqueuePollAt(sooner);
      await clock.tickAsync(4999);

      sinon.assert.notCalled(eventBus.emit);

      await clock.tickAsync(1);

      sinon.assert.calledOnceWithExactly(eventBus.emit, StartAutomationsPollEvent, {});

      await clock.tickAsync(5000);

      sinon.assert.calledOnce(eventBus.emit);
    });

    it("doesn't cancel future in-memory timers if the date is later than a previous date", async function () {
      const clock = sinon.useFakeTimers(new Date('2026-01-01T00:00:00.000Z').getTime());
      const sooner = new Date(Date.now() + 5000);
      const later = new Date(Date.now() + 10_000);

      await automations.__testOnlyEnqueuePollAt(sooner);
      await automations.__testOnlyEnqueuePollAt(later);
      await clock.tickAsync(4999);

      sinon.assert.notCalled(eventBus.emit);

      await clock.tickAsync(1);

      sinon.assert.calledOnceWithExactly(eventBus.emit, StartAutomationsPollEvent, {});

      await clock.tickAsync(5000);

      sinon.assert.calledOnce(eventBus.emit);
    });

    it('reaches out to the scheduler for dates in the future', async function () {
      const future = new Date(Date.now() + 10_000);
      await automations.__testOnlyEnqueuePollAt(future);

      sinon.assert.calledOnceWithExactly(
        schedulerAdapter.schedule,
        sinon.match({
          time: sinon.match(
            (value) => value >= future.getTime() && value < future.getTime() + 15 * 60 * 1000,
          ),
          url: sinon.match(
            (value) => typeof value === 'string' && new URL(value).searchParams.has('token'),
          ),
          extra: {
            httpMethod: 'PUT',
            idempotencyKey: sinon.match.string,
          },
        }),
      );

      sinon.assert.neverCalledWith(eventBus.emit, StartAutomationsPollEvent, {});
    });

    it('uses the same idempotency key when requesting the same time', async function () {
      const future = new Date(Date.now() + 10_000);

      await automations.__testOnlyEnqueuePollAt(future);
      await automations.__testOnlyEnqueuePollAt(future);
      await automations.__testOnlyEnqueuePollAt(future);

      sinon.assert.calledThrice(schedulerAdapter.schedule);

      const idempotencyKeys = schedulerAdapter.schedule
        .getCalls()
        .map((call) => call.args[0].extra.idempotencyKey);
      assert.equal(new Set(idempotencyKeys).size, 1);
    });
  });

  describe('rescheduleAll', function () {
    it('emits a fresh StartAutomationsPollEvent', async function () {
      automations.init(initOptions);
      await flushEventLoop();
      eventBus.emit.resetHistory();

      await automations.rescheduleAll();

      sinon.assert.calledOnceWithExactly(eventBus.emit, StartAutomationsPollEvent, {});
    });

    it('is a no-op before init', async function () {
      await automations.rescheduleAll();
      sinon.assert.notCalled(eventBus.emit);
    });
  });
});
