import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import sinon from 'sinon';
import { loadBootFunction } from './harness';

function createCoreHarness() {
  const settings = {
    init: sinon.stub().resolves(),
    syncEmailSettings: sinon.stub().resolves(),
  };
  const settingsCache = {};
  const registerInInitCoreSettings = sinon.stub();
  const registerInInitCore = sinon.stub();
  const eventBus = { emit: sinon.stub(), register: sinon.stub() };
  const signingKeys = { init: sinon.stub().resolves() };
  const i18n = { init: sinon.stub().resolves(), handleLocaleEdited: sinon.stub() };
  const modelListeners = { onTimezoneEdited: sinon.stub(), onNotificationsEdited: sinon.stub() };
  const giftLinks = { init: sinon.stub().resolves() };
  const integrations = { init: sinon.stub().resolves() };
  const stripeCheckoutConfig = { init: sinon.stub().resolves() };
  const applyImageUploadConfig = sinon.stub();
  const uploads = {};
  class MockActionLog {}
  const recordAppInstallationHistory = sinon.stub();
  const recordAppInstallationChanges = sinon.stub().returns(recordAppInstallationHistory);
  const recordGiftLinkHistory = sinon.stub();
  const recordGiftLinkChanges = sinon.stub().returns(recordGiftLinkHistory);
  const recordMemberDefinitionHistory = sinon.stub();
  const recordMemberDefinitionChanges = sinon.stub().returns(recordMemberDefinitionHistory);
  const recordStripeCheckoutConfigHistory = sinon.stub();
  const recordStripeCheckoutConfigChanges = sinon.stub().returns(recordStripeCheckoutConfigHistory);
  const initCore = loadBootFunction('initCore', {
    './server/services/adapter-manager': { default: { init() {} } },
    './server/lib/image/image-upload-config': { applyImageUploadConfig },
    './shared/url-utils': {},
    './server/services/limits': { init: async () => {} },
    './server/services/settings/settings-service': settings,
    './shared/settings-cache': settingsCache,
    './register-event-subscribers': { registerInInitCoreSettings, registerInInitCore },
    './server/services/signing-keys': { default: signingKeys },
    './server/services/internal-keys': { default: { init() {} } },
    './shared/i18n': i18n,
    './server/models/base/listeners': modelListeners,
    './server/lib/action-log/action-log': { ActionLog: MockActionLog },
    './server/lib/action-log/app-installations': { recordAppInstallationChanges },
    './server/lib/action-log/custom-fields': { recordMemberDefinitionChanges },
    './server/lib/action-log/gift-links': { recordGiftLinkChanges },
    './server/lib/action-log/stripe-checkout-config': { recordStripeCheckoutConfigChanges },
    './server/auth': { isBetterAuth: false },
    './server/services/gift-links': { default: giftLinks },
    './server/services/members-metafields': { init() {} },
    './server/services/app-installations': { default: { init() {} } },
    './server/services/export-requests': { default: { init() {} } },
    './server/services/invites': { default: { init() {} } },
    './server/services/integrations': { default: integrations },
    './server/services/stripe-checkout-config': { default: stripeCheckoutConfig },
  });
  return {
    init: (): Promise<void> =>
      initCore({ config: { get: (key: string) => (key === 'uploads' ? uploads : {}) }, eventBus }),
    applyImageUploadConfig,
    uploads,
    settings,
    settingsCache,
    registerInInitCoreSettings,
    registerInInitCore,
    recordAppInstallationHistory,
    recordGiftLinkHistory,
    recordMemberDefinitionHistory,
    recordStripeCheckoutConfigHistory,
    eventBus,
    signingKeys,
    i18n,
    modelListeners,
    giftLinks,
    integrations,
    stripeCheckoutConfig,
  };
}

for (const stage of ['init', 'syncEmailSettings'] as const) {
  it(`waits for settings.${stage} before initializing signing keys`, async function () {
    const boot = createCoreHarness();
    const ready = Promise.withResolvers<void>();
    boot.settings[stage].returns(ready.promise);
    const startup = boot.init();

    try {
      await setImmediate();
      sinon.assert.calledOnce(boot.settings[stage]);
      sinon.assert.notCalled(boot.signingKeys.init);
    } finally {
      ready.resolve();
      await Promise.allSettled([startup]);
    }
    await startup;

    sinon.assert.calledOnce(boot.signingKeys.init);
    sinon.assert.callOrder(
      boot.settings.init,
      boot.settings.syncEmailSettings,
      boot.signingKeys.init,
    );
  });
}

it('waits for signing-key initialization before continuing or resolving initCore', async function () {
  const boot = createCoreHarness();
  const ready = Promise.withResolvers<void>();
  boot.signingKeys.init.returns(ready.promise);
  let completed = false;
  const startup = boot.init().then(() => {
    completed = true;
  });

  try {
    await setImmediate();
    sinon.assert.calledOnce(boot.signingKeys.init);
    sinon.assert.notCalled(boot.i18n.init);
    assert.equal(completed, false);
  } finally {
    ready.resolve();
    await Promise.allSettled([startup]);
  }
  await startup;

  sinon.assert.calledOnce(boot.i18n.init);
  assert.equal(completed, true);
});

it('propagates the original signing-key initialization error without continuing initCore', async function () {
  const boot = createCoreHarness();
  const failure = new Error('signing-key initialization failed');
  boot.signingKeys.init.rejects(failure);

  await assert.rejects(boot.init(), (error) => error === failure);

  sinon.assert.calledOnce(boot.signingKeys.init);
  sinon.assert.notCalled(boot.i18n.init);
});

it('waits for i18n initialization before continuing or resolving initCore', async function () {
  const boot = createCoreHarness();
  const ready = Promise.withResolvers<void>();
  boot.i18n.init.returns(ready.promise);
  let completed = false;
  const startup = boot.init().then(() => {
    completed = true;
  });

  try {
    await setImmediate();
    sinon.assert.calledOnce(boot.i18n.init);
    sinon.assert.notCalled(boot.giftLinks.init);
    assert.equal(completed, false);
  } finally {
    ready.resolve();
    await Promise.allSettled([startup]);
  }
  await startup;

  sinon.assert.calledOnce(boot.giftLinks.init);
  assert.equal(completed, true);
});

it('propagates the original i18n initialization error without continuing initCore', async function () {
  const boot = createCoreHarness();
  const failure = new Error('i18n initialization failed');
  boot.i18n.init.rejects(failure);

  await assert.rejects(boot.init(), (error) => error === failure);

  sinon.assert.calledOnce(boot.i18n.init);
  sinon.assert.notCalled(boot.giftLinks.init);
});

it('waits for Integrations initialization before continuing or resolving initCore', async function () {
  const boot = createCoreHarness();
  const ready = Promise.withResolvers<void>();
  boot.integrations.init.returns(ready.promise);
  let completed = false;
  const startup = boot.init().then(() => {
    completed = true;
  });

  try {
    await setImmediate();
    sinon.assert.calledOnce(boot.integrations.init);
    sinon.assert.notCalled(boot.stripeCheckoutConfig.init);
    assert.equal(completed, false);
  } finally {
    ready.resolve();
    await Promise.allSettled([startup]);
  }
  await startup;

  sinon.assert.calledOnce(boot.stripeCheckoutConfig.init);
  assert.equal(completed, true);
});

it('propagates the original Integrations initialization error without continuing initCore', async function () {
  const boot = createCoreHarness();
  const failure = new Error('Integrations initialization failed');
  boot.integrations.init.rejects(failure);

  await assert.rejects(boot.init(), (error) => error === failure);

  sinon.assert.calledOnce(boot.integrations.init);
  sinon.assert.notCalled(boot.stripeCheckoutConfig.init);
});

it('applies the uploads config to image handling before anything initializes', async function () {
  const boot = createCoreHarness();
  await boot.init();

  sinon.assert.calledOnceWithExactly(boot.applyImageUploadConfig, sinon.match.same(boot.uploads));
  sinon.assert.callOrder(boot.applyImageUploadConfig, boot.settings.init);
});

it('registers core settings event subscribers immediately after settings.init and before syncEmailSettings', async function () {
  const boot = createCoreHarness();
  await boot.init();

  sinon.assert.calledOnceWithExactly(boot.registerInInitCoreSettings, {
    eventBus: sinon.match.same(boot.eventBus),
    settingsCache: sinon.match.same(boot.settingsCache),
  });
  sinon.assert.callOrder(
    boot.settings.init,
    boot.registerInInitCoreSettings,
    boot.settings.syncEmailSettings,
  );
  sinon.assert.calledOnceWithExactly(boot.registerInInitCore, {
    eventBus: sinon.match.same(boot.eventBus),
    i18n: sinon.match.same(boot.i18n),
    modelListeners: sinon.match.same(boot.modelListeners),
    recordAppInstallationChanges: sinon.match.same(boot.recordAppInstallationHistory),
    recordGiftLinkChanges: sinon.match.same(boot.recordGiftLinkHistory),
    recordMemberDefinitionChanges: sinon.match.same(boot.recordMemberDefinitionHistory),
    recordStripeCheckoutConfigChanges: sinon.match.same(boot.recordStripeCheckoutConfigHistory),
  });
  sinon.assert.callOrder(boot.i18n.init, boot.registerInInitCore, boot.giftLinks.init);
});
