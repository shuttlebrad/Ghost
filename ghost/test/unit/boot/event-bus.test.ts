import assert from 'node:assert/strict';
import sinon from 'sinon';
import { loadBootFunction } from './harness';

function anything(): unknown {
  const stub: unknown = new Proxy(function () {}, {
    get(_target, key) {
      if (key === 'then') {
        return undefined;
      }
      if (key === Symbol.iterator) {
        return function* () {};
      }
      return key === Symbol.toPrimitive ? () => '' : stub;
    },
    apply: () => stub,
    construct: () => stub as object,
  });
  return stub;
}

describe('Boot event bus wiring', function () {
  it('initializes shared/event-bus with logger and afterCommit before initCore and passes it to subscriber registration', async function () {
    const loggedErrors: unknown[] = [];
    const logger = {
      info: sinon.stub(),
      warn: sinon.stub(),
      error: sinon.stub().callsFake((err: unknown) => {
        loggedErrors.push(err);
      }),
    };
    const afterCommit = sinon.stub();
    const busInstance = { register: sinon.stub(), emit: sinon.stub() };
    const eventBusInit = sinon.stub().returns(busInstance);
    const databaseMakeReady = sinon.stub().resolves(null);
    const adapterManagerInit = sinon.stub();
    const settingsCache = { get: () => 'site-uuid' };
    const i18n = { init: sinon.stub().resolves(), handleLocaleEdited: sinon.stub() };
    const modelListeners = { onTimezoneEdited: sinon.stub(), onNotificationsEdited: sinon.stub() };
    const bridge = {
      init: sinon.stub(),
      handleLocaleEdited: sinon.stub(),
      handleLabsEdited: sinon.stub(),
      handleTimezoneEdited: sinon.stub(),
    };
    const stripe = { init: sinon.stub().resolves(), handleStripeSettingEdited: sinon.stub() };
    const emailService = {
      init: sinon.stub().resolves(),
      service: {},
      handleLocaleEdited: sinon.stub(),
    };
    const memberWelcomeEmailsService = { handleLocaleEdited: sinon.stub() };
    const automationsService = {
      init: sinon.stub(),
      handleAutomationsPoll: sinon.stub(),
      handleLabelAdded: sinon.stub(),
      handleWelcomeEmailAutomationPoll: sinon.stub(),
    };
    const giftService = {
      init() {},
      deliveryService: {},
      service: {},
      handleReminderFlush: sinon.stub(),
      handleSubscriptionActivated: sinon.stub(),
    };
    const lastSeenAtUpdater = { handleMemberComment: sinon.stub() };
    const membersApi = { members: {}, handleEmailSuppressed: sinon.stub() };
    const linkClickTracking = { handleRedirect: sinon.stub() };
    const offersModule = { handleOfferCreated: sinon.stub() };
    const paymentsService = {
      handleOfferCreated: sinon.stub(),
      handleTierCreated: sinon.stub(),
    };
    const staffService = {
      handleMemberCreated: sinon.stub(),
      handleMilestoneCreated: sinon.stub(),
      handleSubscriptionActivated: sinon.stub(),
      handleSubscriptionCancelled: sinon.stub(),
    };
    const verificationTrigger = { isVerified: () => false, handleMemberCreated: sinon.stub() };
    const mentionsSendingService = { handlePostEvent: sinon.stub() };
    const indexnowService = { handlePostEvent: sinon.stub() };
    const slackService = { handlePostEvent: sinon.stub(), handleTestEvent: sinon.stub() };
    const postScheduling = {
      handleScheduled: sinon.stub(),
      handleRescheduled: sinon.stub(),
      handleUnscheduled: sinon.stub(),
      rescheduleAll: sinon.stub().resolves(),
    };
    const linkRedirectRepository = { handleSiteChanged: sinon.stub() };
    const tagsPublicService = { handleSiteChanged: sinon.stub() };
    const postsPublicService = { handleSiteChanged: sinon.stub() };
    const webhooks = { listen: sinon.stub(), handleEvent: sinon.stub() };
    const emailSuppressionList = {
      init: sinon.stub().resolves(),
      handleEmailBounced: sinon.stub(),
      handleSpamComplaint: sinon.stub(),
    };
    const registerInInitCoreSettings = sinon.stub();
    const registerInInitCore = sinon.stub();
    const registerInInitServicesForFrontend = sinon.stub();
    const registerInInitExpressApps = sinon.stub();
    const registerInInitDynamicRouting = sinon.stub();
    const recommendations = { handleMentionCreated: sinon.stub() };
    const registerInInitServices = sinon.stub();
    class MockActionLog {}
    const recordAppInstallationHistory = sinon.stub();
    const recordAppInstallationChanges = sinon.stub().returns(recordAppInstallationHistory);
    const recordGiftLinkHistory = sinon.stub();
    const recordGiftLinkChanges = sinon.stub().returns(recordGiftLinkHistory);
    const recordMemberDefinitionHistory = sinon.stub();
    const recordMemberDefinitionChanges = sinon.stub().returns(recordMemberDefinitionHistory);
    const recordStripeCheckoutConfigHistory = sinon.stub();
    const recordStripeCheckoutConfigChanges = sinon
      .stub()
      .returns(recordStripeCheckoutConfigHistory);
    const recordSegmentHistory = sinon.stub();
    const recordSegmentChanges = sinon.stub().returns(recordSegmentHistory);
    const registerInInitBackgroundServices = sinon.stub();
    const registerInInitBackgroundServicesMilestones = sinon.stub();

    const config = {
      get: (key: string) => {
        if (key === 'prometheus:enabled') {
          return false;
        }
        return {};
      },
      getSubdir: () => '',
      getSiteUrl: () => 'http://localhost:2368',
    };

    const bootGhost = loadBootFunction(
      'bootGhost',
      {
        '@tryghost/version': {},
        './shared/config': config,
        '#foundation/logging': { provideLogger: () => logger },
        '../loggingrc': {},
        '@tryghost/metrics': { metric() {}, flush: async () => {} },
        './shared/flush': { flushLogsAndMetrics: async () => {} },
        './shared/sentry': { initQueryTracing() {} },
        './server/data/db/database-state-manager': function () {
          return { makeReady: databaseMakeReady, warning: null };
        },
        './shared/event-bus': { init: eventBusInit },
        './server/lib/after-commit': { afterCommit },
        './server/services/adapter-manager': {
          default: { init: adapterManagerInit, getAdapter: () => anything() },
        },
        './shared/settings-cache': settingsCache,
        './shared/i18n': i18n,
        './server/models/base/listeners': modelListeners,
        './bridge': bridge,
        './server/services/stripe': stripe,
        './server/services/email-service': emailService,
        './server/services/member-welcome-emails': {
          default: { init: sinon.stub().resolves(), service: memberWelcomeEmailsService },
        },
        './server/services/mentions': {
          default: {
            init: sinon.stub().resolves(),
            service: { controller: {}, sendingService: mentionsSendingService },
          },
        },
        './server/services/indexnow-ping': {
          default: { init: sinon.stub().resolves(), stop: sinon.stub(), service: indexnowService },
        },
        './server/services/slack-ping': {
          default: { init: sinon.stub().resolves(), stop: sinon.stub(), service: slackService },
        },
        './server/services/post-scheduling': {
          default: postScheduling,
        },
        './server/services/link-redirection': {
          default: {
            init: sinon.stub().resolves(),
            extras: { linkRedirectRepository: () => linkRedirectRepository },
          },
        },
        './server/services/offers': {
          init: async () => {},
          offersModule,
        },
        './server/services/tags-public': {
          default: { init: sinon.stub().resolves(), service: tagsPublicService },
        },
        './server/services/posts-public': {
          default: { init: sinon.stub().resolves(), service: postsPublicService },
        },
        './server/services/webhooks': webhooks,
        './register-event-subscribers': {
          registerInInitCoreSettings,
          registerInInitCore,
          registerInInitServicesForFrontend,
          registerInInitExpressApps,
          registerInInitDynamicRouting,
          registerInInitServices,
          registerInInitBackgroundServices,
          registerInInitBackgroundServicesMilestones,
        },
        './server/lib/action-log/action-log': { ActionLog: MockActionLog },
        './server/lib/action-log/app-installations': { recordAppInstallationChanges },
        './server/lib/action-log/custom-fields': { recordMemberDefinitionChanges },
        './server/lib/action-log/gift-links': { recordGiftLinkChanges },
        './server/lib/action-log/stripe-checkout-config': { recordStripeCheckoutConfigChanges },
        './server/lib/action-log/segments': { recordSegmentChanges },
        './server/services/automations': { automationsService },
        './server/services/email-suppression-list': emailSuppressionList,
        './server/services/gifts': giftService,
        './server/services/members-events': { init: async () => {}, lastSeenAtUpdater },
        './server/services/recommendations': {
          default: { init: async () => {}, service: recommendations },
        },
        './server/services/staff': { default: { init: async () => {}, service: staffService } },
        './server/services/members': {
          init: async () => {},
          api: Object.assign(membersApi, { paymentsService }),
          handleImportJob() {},
          verificationTrigger,
        },
        './server/services/link-tracking': { init: async () => {}, service: linkClickTracking },
        './server/notify': { notifyServerReady() {} },
        'node:assert/strict': assert,
      },
      {
        fallback: () => anything(),
        globals: {
          process: {
            env: { NODE_ENV: 'testing' },
            on() {},
            exit(code: number) {
              assert.fail(
                `bootGhost called process.exit(${code}): ${String(loggedErrors[0] ?? 'unknown')}`,
              );
            },
          },
        },
      },
    );

    await bootGhost({ backend: false, frontend: false, server: false });

    assert.deepEqual(loggedErrors, []);
    sinon.assert.calledOnceWithExactly(eventBusInit, {
      logger: sinon.match.same(logger),
      afterCommit: sinon.match.same(afterCommit),
    });
    sinon.assert.callOrder(
      eventBusInit,
      databaseMakeReady,
      adapterManagerInit,
      registerInInitCoreSettings,
      registerInInitCore,
      registerInInitServicesForFrontend,
      registerInInitDynamicRouting,
      registerInInitServices,
    );
    sinon.assert.notCalled(registerInInitExpressApps);
    sinon.assert.calledOnceWithExactly(registerInInitCoreSettings, {
      eventBus: sinon.match.same(busInstance),
      settingsCache: sinon.match.same(settingsCache),
    });
    sinon.assert.calledOnceWithExactly(registerInInitCore, {
      eventBus: sinon.match.same(busInstance),
      i18n: sinon.match.same(i18n),
      modelListeners: sinon.match.same(modelListeners),
      recordAppInstallationChanges: sinon.match.same(recordAppInstallationHistory),
      recordGiftLinkChanges: sinon.match.same(recordGiftLinkHistory),
      recordMemberDefinitionChanges: sinon.match.same(recordMemberDefinitionHistory),
      recordStripeCheckoutConfigChanges: sinon.match.same(recordStripeCheckoutConfigHistory),
    });
    sinon.assert.calledOnceWithExactly(registerInInitServicesForFrontend, {
      eventBus: sinon.match.same(busInstance),
      linkRedirectRepository: sinon.match.same(linkRedirectRepository),
      offersModule: sinon.match.same(offersModule),
    });
    sinon.assert.calledOnceWithExactly(registerInInitDynamicRouting, {
      eventBus: sinon.match.same(busInstance),
      bridge: sinon.match.same(bridge),
    });
    sinon.assert.calledOnceWithExactly(registerInInitServices, {
      eventBus: sinon.match.same(busInstance),
      automationsService: sinon.match.same(automationsService),
      emailSuppressionList: sinon.match.same(emailSuppressionList),
      giftService: sinon.match.same(giftService),
      lastSeenAtUpdater: sinon.match.same(lastSeenAtUpdater),
      membersApi: sinon.match.same(membersApi),
      recordSegmentChanges: sinon.match.same(recordSegmentHistory),
      linkClickTracking: sinon.match.same(linkClickTracking),
      paymentsService: sinon.match.same(paymentsService),
      recommendations: sinon.match.same(recommendations),
      staffService: sinon.match.same(staffService),
      verificationTrigger: sinon.match.same(verificationTrigger),
      stripe: sinon.match.same(stripe),
      emailService: sinon.match.same(emailService),
      memberWelcomeEmails: sinon.match.same(memberWelcomeEmailsService),
      mentionsSendingService: sinon.match.same(mentionsSendingService),
      indexnow: sinon.match.same(indexnowService),
      slack: sinon.match.same(slackService),
      postScheduling: sinon.match.same(postScheduling),
      tagsPublic: sinon.match.same(tagsPublicService),
      postsPublic: sinon.match.same(postsPublicService),
      webhooks: sinon.match.same(webhooks),
    });
    sinon.assert.notCalled(registerInInitBackgroundServices);
    sinon.assert.notCalled(registerInInitBackgroundServicesMilestones);
  });

  it('registers frontend sitemap subscribers before initializing the frontend app in initExpressApps', async function () {
    const parentApp = { use: sinon.stub() };
    const frontendApp = {};
    const frontendAppFactory = sinon.stub().returns(frontendApp);
    const vhost = sinon.stub().returns('vhost-mw');
    const sitemapManager = {
      handleSiteChanged: sinon.stub(),
      handleRouteRegistered: sinon.stub(),
      handleRoutesReset: sinon.stub(),
    };
    const urlService = { url: 'service' };
    const eventBus = { register: sinon.stub(), emit: sinon.stub() };
    const registerInInitExpressApps = sinon.stub();
    const config = {
      getFrontendMountPath: () => '/',
    };

    const initExpressApps = loadBootFunction('initExpressApps', {
      './server/web/parent/app': () => parentApp,
      '@tryghost/mw-vhost': vhost,
      './frontend/services/sitemap/handler': { manager: sitemapManager },
      './register-event-subscribers': { registerInInitExpressApps },
      './server/services/url': urlService,
      './server/web/parent/frontend': frontendAppFactory,
    });

    await initExpressApps({ frontend: true, backend: false, config, eventBus });

    sinon.assert.calledOnceWithExactly(registerInInitExpressApps, {
      eventBus: sinon.match.same(eventBus),
      sitemap: sinon.match.same(sitemapManager),
    });
    sinon.assert.calledOnceWithExactly(frontendAppFactory, {
      urlService: sinon.match.same(urlService),
    });
    sinon.assert.callOrder(registerInInitExpressApps, frontendAppFactory);
  });
});
