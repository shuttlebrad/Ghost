import assert from 'node:assert/strict';
import sinon from 'sinon';
import ObjectID from 'bson-objectid';

const models = require('../../../../../core/server/models');
const linkRedirection = require('../../../../../core/server/services/link-redirection').default;
const linkTracking = require('../../../../../core/server/services/link-tracking');
const LinkClickTrackingService = require('../../../../../core/server/services/link-tracking/link-click-tracking-service');
const { MemberLinkClickEvent } = require('../../../../../core/shared/events');
const eventBusPath = require.resolve('../../../../../core/shared/event-bus');

describe('LinkTrackingServiceWrapper', function () {
  let savedEventBusModule: NodeModule | undefined;
  let emit: sinon.SinonSpy;

  beforeEach(function () {
    savedEventBusModule = require.cache[eventBusPath];
    delete require.cache[eventBusPath];
    const eventBus = require(eventBusPath).init({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx: unknown, fn: () => unknown) => fn(),
    });
    emit = sinon.spy(eventBus, 'emit');
  });

  afterEach(function () {
    sinon.restore();
    delete require.cache[eventBusPath];
    if (savedEventBusModule) {
      require.cache[eventBusPath] = savedEventBusModule;
    }
  });

  function stubLinkRedirection() {
    sinon.stub(linkRedirection, 'service').get(() => ({}));
    sinon.stub(linkRedirection.extras, 'linkRedirectRepository').returns({});
  }

  it('waits for the same initialization when called concurrently', async function () {
    stubLinkRedirection();

    let finishInitialization!: () => void;
    const initialization = new Promise<void>((resolve) => {
      finishInitialization = resolve;
    });
    const originalInit = LinkClickTrackingService.prototype.init;
    const init = sinon.stub(LinkClickTrackingService.prototype, 'init').callsFake(function (
      this: InstanceType<typeof LinkClickTrackingService>,
      ...args: Parameters<typeof originalInit>
    ) {
      originalInit.apply(this, args);
      return initialization;
    });
    const wrapper = new linkTracking.LinkTrackingServiceWrapper();

    const firstInit = wrapper.init();
    const secondInit = wrapper.init();
    let secondInitFinished = false;
    secondInit.then(() => {
      secondInitFinished = true;
    });

    sinon.assert.calledOnce(init);
    assert.equal(wrapper.service, undefined);
    await Promise.resolve();
    assert.equal(secondInitFinished, false);

    finishInitialization();
    await Promise.all([firstInit, secondInit]);

    assert.ok(wrapper.service);
  });

  it('allows initialization to be retried after a failure', async function () {
    stubLinkRedirection();

    const init = sinon.stub(LinkClickTrackingService.prototype, 'init');
    init.onFirstCall().rejects(new Error('Initialization failed'));
    init.onSecondCall().resolves();
    const wrapper = new linkTracking.LinkTrackingServiceWrapper();

    await assert.rejects(wrapper.init(), /Initialization failed/);
    await wrapper.init();

    sinon.assert.calledTwice(init);
    assert.ok(wrapper.service);
  });

  it('wires automation click persistence and analytics to the same transaction', async function () {
    stubLinkRedirection();

    const member = {
      id: 'member-id',
      get: sinon.stub().returns(null),
    };
    sinon.stub(models.Member, 'findOne').resolves(member);
    sinon.stub(models.MemberClickEvent, 'add').resolves({ id: ObjectID().toHexString() });
    const trackEmailClicked = sinon.stub().resolves();

    const executionPromise = Promise.resolve();
    const transacting = { executionPromise };
    const transaction = sinon
      .stub(models.Base, 'transaction')
      .callsFake(async (...args: unknown[]) => {
        const callback = args[0] as (trx: typeof transacting) => Promise<unknown>;
        return await callback(transacting);
      });

    const wrapper = new linkTracking.LinkTrackingServiceWrapper({
      automationsApi: { trackEmailClicked },
    });
    await wrapper.init();

    const clickedAt = new Date('2026-07-29T12:34:56.000Z');
    const linkId = ObjectID();
    await wrapper.service.handleRedirect({
      url: new URL('https://example.com/destination?m=memberUuid&step=run-step-id'),
      link: {
        link_id: linkId,
        automationActionRevisionId: 'revision-id',
      },
      timestamp: clickedAt,
    });

    sinon.assert.calledOnce(transaction);
    sinon.assert.calledOnceWithExactly(
      models.MemberClickEvent.add,
      {
        redirect_id: linkId.toHexString(),
        member_id: 'member-id',
      },
      { transacting },
    );
    sinon.assert.calledOnceWithExactly(
      trackEmailClicked,
      {
        automationActionRevisionId: 'revision-id',
        automationRunStepId: 'run-step-id',
        memberId: 'member-id',
        clickedAt,
      },
      { transacting },
    );
    sinon.assert.calledOnceWithExactly(
      emit,
      MemberLinkClickEvent,
      {
        memberId: 'member-id',
        memberLastSeenAt: null,
        linkId: linkId.toHexString(),
        timestamp: clickedAt,
      },
      { transacting },
    );
  });
});
