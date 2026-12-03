import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import sinon from 'sinon';
import { loadBootFunction } from './harness';

function createFrontendServicesHarness() {
  const routeSettings = { init: sinon.stub().resolves() };
  const customRedirects = { init: sinon.stub().resolves() };
  const linkRedirectRepository = { handleSiteChanged: sinon.stub() };
  const linkRedirects = {
    init: sinon.stub().resolves(),
    extras: { linkRedirectRepository: () => linkRedirectRepository },
  };
  const customThemeSettings = { init: sinon.stub().resolves() };
  const themes = { init: sinon.stub().resolves() };
  const offersModule = { handleOfferCreated: sinon.stub() };
  const offers = { init: sinon.stub().resolves(), offersModule };
  const registerInInitServicesForFrontend = sinon.stub();
  const eventBus = { emit: sinon.stub(), register: sinon.stub() };
  // Exercise the production orchestration without booting the services it starts.
  const initServicesForFrontend = loadBootFunction('initServicesForFrontend', {
    'node:assert/strict': assert,
    './server/services/route-settings': routeSettings,
    './server/services/custom-redirects': customRedirects,
    './server/services/link-redirection': { default: linkRedirects },
    './server/services/custom-theme-settings': { default: customThemeSettings },
    './server/services/themes': themes,
    './server/services/offers': offers,
    './register-event-subscribers': { registerInInitServicesForFrontend },
  });
  return {
    init: (): Promise<void> =>
      initServicesForFrontend({ bootLogger: { metric: sinon.stub() }, eventBus }),
    themes,
    offers,
    linkRedirectRepository,
    offersModule,
    registerInInitServicesForFrontend,
    eventBus,
  };
}

describe('Frontend services startup', function () {
  it('initializes offers after themes and registers frontend event subscribers before finishing', async function () {
    const boot = createFrontendServicesHarness();
    const ready = Promise.withResolvers<void>();
    boot.offers.init.returns(ready.promise);
    let finished = false;
    const startup = boot.init().then(() => {
      finished = true;
    });

    try {
      // Drain runnable continuations while offers remains pending.
      await setImmediate();
      sinon.assert.calledOnce(boot.offers.init);
      sinon.assert.callOrder(boot.themes.init, boot.offers.init);
      sinon.assert.notCalled(boot.registerInInitServicesForFrontend);
      assert.equal(finished, false, 'Frontend services finished before offers were ready');
    } finally {
      ready.resolve();
      await startup;
    }

    assert.equal(finished, true);
    sinon.assert.calledOnceWithExactly(boot.registerInInitServicesForFrontend, {
      eventBus: sinon.match.same(boot.eventBus),
      linkRedirectRepository: sinon.match.same(boot.linkRedirectRepository),
      offersModule: sinon.match.same(boot.offersModule),
    });
    sinon.assert.callOrder(boot.offers.init, boot.registerInInitServicesForFrontend);
  });

  it('propagates the original offers startup error', async function () {
    const boot = createFrontendServicesHarness();
    const failure = new Error('Offers could not be loaded');
    boot.offers.init.rejects(failure);

    await assert.rejects(boot.init(), (error) => error === failure);
    sinon.assert.calledOnce(boot.offers.init);
    sinon.assert.notCalled(boot.registerInInitServicesForFrontend);
  });
});
