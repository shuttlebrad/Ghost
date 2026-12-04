import assert from 'node:assert/strict';
import type { Knex } from 'knex';
import sinon from 'sinon';
import { EventBus } from '#support/events';
import {
  registerInInitBackgroundServices,
  registerInInitBackgroundServicesMilestones,
  registerInInitCore,
  registerInInitCoreSettings,
  registerInInitDynamicRouting,
  registerInInitExpressApps,
  registerInInitServices,
  registerInInitServicesForFrontend,
  type RegisterInInitCoreDependencies,
  type RegisterInInitServicesDependencies,
} from '../../core/register-event-subscribers';
import {
  AppChangesApprovedEvent,
  AppInstalledEvent,
  AppUninstalledEvent,
  type AppChangesApprovedEventPayload,
  type AppInstalledEventPayload,
  type AppUninstalledEventPayload,
} from '../../core/server/services/app-installations/events';
import type { Installation } from '../../core/server/services/app-installations/codec';
import {
  GiftLinkAddedEvent,
  GiftLinkResetEvent,
  GiftLinksRemovedEvent,
  type GiftLinkAddedEventPayload,
  type GiftLinkResetEventPayload,
  type GiftLinksRemovedEventPayload,
} from '../../core/server/services/gift-links/events';
import { GiftLinkToken } from '../../core/server/services/gift-links/models';
import {
  MemberMetafieldDefinitionDeletedEvent,
  MemberMetafieldDefinitionEditedEvent,
  MemberMetafieldDefinitionsAddedEvent,
  MemberMetafieldDefinitionsReorderedEvent,
  type MemberMetafieldDefinitionDeletedEventPayload,
  type MemberMetafieldDefinitionEditedEventPayload,
  type MemberMetafieldDefinitionsAddedEventPayload,
  type MemberMetafieldDefinitionsReorderedEventPayload,
} from '../../core/server/services/members-metafields/events';
import type { Definition } from '../../core/server/services/members-metafields/metafields/models';
import { CUSTOM_NAMESPACE, KeySchema } from '@tryghost/metafield-types/identity';
import {
  StripeCheckoutConfigSavedEvent,
  type StripeCheckoutConfigSavedEventPayload,
} from '../../core/server/services/stripe-checkout-config/events';
import {
  OfferCodeChangeEvent,
  type OfferCodeChangeEventPayload,
} from '../../core/server/services/offers/domain/events/offer-code-change-event';
import {
  OfferCreatedEvent,
  type OfferCreatedEventPayload,
} from '../../core/server/services/offers/domain/events/offer-created-event';
import {
  MemberAddedEvent,
  MemberDeletedEvent,
  MemberEditedEvent,
} from '../../core/server/models/events/member-events';
import {
  TagAddedEvent,
  TagDeletedEvent,
  TagEditedEvent,
} from '../../core/server/models/events/tag-events';
import {
  PageAddedEvent,
  PageDeletedEvent,
  PageEditedEvent,
  PagePublishedEditedEvent,
  PagePublishedEvent,
  PageRescheduledEvent,
  PageScheduledEvent,
  PageTagAttachedEvent,
  PageTagDetachedEvent,
  PageUnpublishedEvent,
  PageUnscheduledEvent,
  PostAddedEvent,
  PostDeletedEvent,
  PostEditedEvent,
  PostPublishedEditedEvent,
  PostPublishedEvent,
  PostRescheduledEvent,
  PostScheduledEvent,
  PostTagAttachedEvent,
  PostTagDetachedEvent,
  PostUnpublishedEvent,
  PostUnscheduledEvent,
  type PostEventPayload,
} from '../../core/server/models/events/post-events';
import {
  forSettingKey,
  SettingsAddedEvent,
  SettingsDeletedEvent,
  SettingsEditedEvent,
  type SettingKey,
  type SettingsAddedEventPayload,
  type SettingsDeletedEventPayload,
  type SettingsEditedEventPayload,
} from '../../core/server/models/events/settings-events';
import {
  SegmentAddedEvent,
  SegmentDeletedEvent,
  SegmentEditedEvent,
  type SegmentAddedEventPayload,
  type SegmentDeletedEventPayload,
  type SegmentEditedEventPayload,
} from '../../core/server/services/segments/events';
import { SegmentId, SegmentSlug } from '../../core/server/services/segments/models';
import {
  EmailSuppressedEvent,
  type EmailSuppressedEventPayload,
} from '../../core/shared/events/email-suppressed-event';
import {
  TierCreatedEvent,
  type TierCreatedEventPayload,
} from '../../core/server/services/tiers/tier-created-event';
import {
  TierNameChangeEvent,
  type TierNameChangeEventPayload,
} from '../../core/server/services/tiers/tier-name-change-event';
import {
  TierPriceChangeEvent,
  type TierPriceChangeEventPayload,
} from '../../core/server/services/tiers/tier-price-change-event';
import {
  LabelAddedToMembersEvent,
  type LabelAddedToMembersEventPayload,
} from '../../core/shared/events/label-added-to-members-event';
import {
  RedirectEvent,
  type RedirectEventPayload,
} from '../../core/server/services/link-redirection/redirect-event';
import { LinkRedirect } from '../../core/server/services/link-redirection/link-redirect';
import {
  EmailBouncedEvent,
  type EmailBouncedEventPayload,
} from '../../core/shared/events/email-bounced-event';
import {
  EmailOpenedEvent,
  type EmailOpenedEventPayload,
} from '../../core/shared/events/email-opened-event';
import {
  SpamComplaintEvent,
  type SpamComplaintEventPayload,
} from '../../core/shared/events/spam-complaint-event';
import {
  MentionCreatedEvent,
  type MentionCreatedEventPayload,
} from '../../core/server/services/mentions/mention-created-event';
import {
  MilestoneCreatedEvent,
  type MilestoneCreatedEventPayload,
} from '../../core/server/services/milestones/milestone-created-event';
import { StartAutomationsPollEvent } from '../../core/shared/events/start-automations-poll-event';
import {
  SendGiftDeliveryEvent,
  type SendGiftDeliveryEventPayload,
} from '../../core/shared/events/send-gift-delivery-event';
import { StartGiftDeliveryFlushEvent } from '../../core/shared/events/start-gift-delivery-flush-event';
import { StartGiftReminderFlushEvent } from '../../core/shared/events/start-gift-reminder-flush-event';
import {
  MemberCommentEvent,
  type MemberCommentEventPayload,
} from '../../core/shared/events/member-comment-event';
import type { RequestContext } from '../../core/shared/request-context';
import { RouteRegisteredEvent } from '../../core/shared/events/route-registered-event';
import { RoutesResetEvent } from '../../core/shared/events/routes-reset-event';
import { SiteChangedEvent } from '../../core/shared/events/site-changed-event';
import { SlackTestEvent } from '../../core/shared/events/slack-test-event';
import {
  MemberCreatedEvent,
  type MemberCreatedEventPayload,
} from '../../core/shared/events/member-created-event';
import {
  SubscriptionActivatedEvent,
  type SubscriptionActivatedEventPayload,
} from '../../core/shared/events/subscription-activated-event';
import {
  SubscriptionCancelledEvent,
  type SubscriptionCancelledEventPayload,
} from '../../core/shared/events/subscription-cancelled-event';
import {
  MemberLinkClickEvent,
  type MemberLinkClickEventPayload,
} from '../../core/shared/events/member-link-click-event';
import {
  MemberPageViewEvent,
  type MemberPageViewEventPayload,
} from '../../core/shared/events/member-page-view-event';
import {
  assertUniqueStaticEventNames,
  coreRoot,
  scanGhostCore,
} from '../utils/event-inventory-scanner';

const CacheManager = require('../../core/shared/settings-cache/cache-manager');
const publicSettings = require('../../core/shared/settings-cache/public');
const MemoryCache = require('../../core/server/adapters/cache/MemoryCache');

const EVENTS_WITHOUT_SUBSCRIBERS = new Set<string>([
  'member.label.attached',
  'member.label.detached',
  'tag.attached',
  'tag.detached',
  'user.added',
  'user.edited',
  'user.deleted',
  'user.activated',
  'user.activated.edited',
  'user.deactivated',
  'user.attached',
  'user.detached',
  'label.added',
  'label.edited',
  'label.deleted',
  'label.attached',
  'label.detached',
  'email.added',
  'email.edited',
  'email.deleted',
  'webhook.added',
  'webhook.edited',
  'webhook.deleted',
  'integration.added',
  'comment.added',
  'comment_like.added',
  'comment_report.added',
  'theme.uploaded',
]);

function makeSettingPayload(key: SettingKey, value: unknown = 'value'): SettingsEditedEventPayload {
  return {
    key,
    model: {
      attributes: { key, value },
      _previousAttributes: {},
      get: (k: string) => (k === 'key' ? key : value),
      previous: () => undefined,
      toJSON: () => ({ key, value, type: typeof value === 'boolean' ? 'boolean' : 'string' }),
    },
    options: { context: { internal: true } },
  };
}

function createInitCoreDeps<
  TOverrides extends Partial<Omit<RegisterInInitCoreDependencies, 'eventBus'>> = Record<
    never,
    never
  >,
>(overrides: TOverrides = {} as TOverrides) {
  const deps = {
    i18n: { handleLocaleEdited: sinon.stub() },
    modelListeners: {
      onTimezoneEdited: sinon.stub(),
      onNotificationsEdited: sinon.stub(),
    },
    recordAppInstallationChanges: sinon.stub().resolves(),
    recordGiftLinkChanges: sinon.stub().resolves(),
    recordMemberDefinitionChanges: sinon.stub().resolves(),
    recordStripeCheckoutConfigChanges: sinon.stub().resolves(),
  };
  return {
    ...deps,
    ...overrides,
  };
}

function createInitServicesDeps<
  TOverrides extends Partial<Omit<RegisterInInitServicesDependencies, 'eventBus'>> = Record<
    never,
    never
  >,
>(overrides: TOverrides = {} as TOverrides) {
  const deps = {
    automationsService: {
      handleAutomationsPoll: sinon.stub().resolves(),
      handleLabelAdded: sinon.stub().resolves(),
      handleWelcomeEmailAutomationPoll: sinon.stub().resolves(),
    },
    emailSuppressionList: {
      handleEmailBounced: sinon.stub().resolves(),
      handleSpamComplaint: sinon.stub().resolves(),
    },
    giftService: {
      handleDeliveryFlush: sinon.stub().resolves(),
      handleReminderFlush: sinon.stub().resolves(),
      handleSendGiftDelivery: sinon.stub().resolves(),
      handleSubscriptionActivated: sinon.stub().resolves(),
    },
    lastSeenAtUpdater: {
      handleEmailOpened: sinon.stub().resolves(),
      handleMemberComment: sinon.stub().resolves(),
      handleMemberLinkClick: sinon.stub().resolves(),
      handleMemberPageView: sinon.stub().resolves(),
      shouldUpdateForClickTracking: sinon.stub().returns(true),
    },
    membersApi: { handleEmailSuppressed: sinon.stub().resolves() },
    recordSegmentChanges: sinon.stub().resolves(),
    linkClickTracking: {
      handleRedirect: sinon.stub().resolves(),
    },
    paymentsService: {
      handleOfferCreated: sinon.stub().resolves(),
      handleTierCreated: sinon.stub().resolves(),
      handleTierNameChange: sinon.stub().resolves(),
      handleTierPriceChange: sinon.stub().resolves(),
    },
    recommendations: {
      handleMentionCreated: sinon.stub().resolves(),
    },
    staffService: {
      handleMemberCreated: sinon.stub().resolves(),
      handleMilestoneCreated: sinon.stub().resolves(),
      handleSubscriptionActivated: sinon.stub().resolves(),
      handleSubscriptionCancelled: sinon.stub().resolves(),
    },
    verificationTrigger: {
      isVerified: sinon.stub().returns(false),
      handleMemberCreated: sinon.stub().resolves(),
    },
    stripe: { handleStripeSettingEdited: sinon.stub() },
    emailService: { handleLocaleEdited: sinon.stub() },
    memberWelcomeEmails: { handleLocaleEdited: sinon.stub() },
    mentionsSendingService: { handlePostEvent: sinon.stub() },
    indexnow: { handlePostEvent: sinon.stub() },
    slack: { handlePostEvent: sinon.stub(), handleTestEvent: sinon.stub() },
    postScheduling: {
      handleScheduled: sinon.stub(),
      handleRescheduled: sinon.stub(),
      handleUnscheduled: sinon.stub(),
    },
    tagsPublic: { handleSiteChanged: sinon.stub() },
    postsPublic: { handleSiteChanged: sinon.stub() },
    webhooks: { handleEvent: sinon.stub() },
  };
  return {
    ...deps,
    ...overrides,
  };
}

describe('register-event-subscribers', function () {
  afterEach(function () {
    sinon.restore();
  });

  it('registers SettingsAddedEvent, SettingsDeletedEvent, and SettingsEditedEvent for settingsCache', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const settingsCache = {
      handleSettingAdded: sinon.stub(),
      handleSettingDeleted: sinon.stub(),
      handleSettingEdited: sinon.stub(),
    };

    registerInInitCoreSettings({ eventBus, settingsCache });

    const payload = makeSettingPayload('title', 'Ghost') as SettingsAddedEventPayload;

    eventBus.emit(SettingsAddedEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(settingsCache.handleSettingAdded, sinon.match.same(payload));

    const deletedPayload = {
      ...payload,
      _previousAttributes: { key: 'title', value: 'Ghost' },
    } as unknown as SettingsDeletedEventPayload;
    eventBus.emit(SettingsDeletedEvent, deletedPayload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      settingsCache.handleSettingDeleted,
      sinon.match.same(deletedPayload),
    );

    const editedPayload = makeSettingPayload('title', 'Updated');
    eventBus.emit(SettingsEditedEvent, editedPayload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      settingsCache.handleSettingEdited,
      sinon.match.same(editedPayload),
    );
  });

  it('filters SettingsEditedEvent payloads with forSettingKey across single and array keys', async function () {
    const receivedSingle: SettingsEditedEventPayload[] = [];
    const receivedMulti: SettingsEditedEventPayload[] = [];

    const singleHandler = forSettingKey('locale', (payload) => {
      receivedSingle.push(payload);
    });
    const multiHandler = forSettingKey(['labs', 'social_web'], (payload) => {
      receivedMulti.push(payload);
    });

    const titlePayload = makeSettingPayload('title');
    const localePayload = makeSettingPayload('locale', 'fr');
    const labsPayload = makeSettingPayload('labs', '{}');
    const socialWebPayload = makeSettingPayload('social_web', true);

    await singleHandler(titlePayload);
    await singleHandler(localePayload);
    await multiHandler(titlePayload);
    await multiHandler(labsPayload);
    await multiHandler(socialWebPayload);

    assert.deepEqual(receivedSingle, [localePayload]);
    assert.deepEqual(receivedMulti, [labsPayload, socialWebPayload]);
  });

  it('routes SettingsEditedEvent across core, dynamic routing, services, and background phases by setting key', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const i18n = { handleLocaleEdited: sinon.stub() };
    const modelListeners = {
      onTimezoneEdited: sinon.stub(),
      onNotificationsEdited: sinon.stub(),
    };
    const bridge = {
      handleLocaleEdited: sinon.stub(),
      handleLabsEdited: sinon.stub(),
      handleTimezoneEdited: sinon.stub(),
    };
    const stripe = { handleStripeSettingEdited: sinon.stub() };
    const emailService = { handleLocaleEdited: sinon.stub() };
    const memberWelcomeEmails = { handleLocaleEdited: sinon.stub() };
    const mentionsSendingService = { handlePostEvent: sinon.stub() };
    const indexnow = { handlePostEvent: sinon.stub() };
    const slack = { handlePostEvent: sinon.stub(), handleTestEvent: sinon.stub() };
    const postScheduling = {
      handleScheduled: sinon.stub(),
      handleRescheduled: sinon.stub(),
      handleUnscheduled: sinon.stub(),
    };
    const tagsPublic = { handleSiteChanged: sinon.stub() };
    const postsPublic = { handleSiteChanged: sinon.stub() };
    const webhooks = { handleEvent: sinon.stub() };
    const activitypub = { configureActivityPub: sinon.stub() };

    registerInInitCore({ eventBus, ...createInitCoreDeps({ i18n, modelListeners }) });
    registerInInitDynamicRouting({ eventBus, bridge });
    registerInInitServices({
      eventBus,
      ...createInitServicesDeps({
        stripe,
        emailService,
        memberWelcomeEmails,
        mentionsSendingService,
        indexnow,
        slack,
        postScheduling,
        tagsPublic,
        postsPublic,
        webhooks,
      }),
    });
    registerInInitBackgroundServices({ eventBus, activitypub });

    const localePayload = makeSettingPayload('locale', 'fr');
    const timezonePayload = makeSettingPayload('timezone', 'Europe/Paris');
    const notificationsPayload = makeSettingPayload('notifications', '[]');
    const labsPayload = makeSettingPayload('labs', '{}');
    const stripePayload = makeSettingPayload('stripe_secret_key', 'sk_test_123');
    const socialWebPayload = makeSettingPayload('social_web', true);
    const isPrivatePayload = makeSettingPayload('is_private', true);
    const unrelatedPayload = makeSettingPayload('title', 'No-op');

    for (const payload of [
      localePayload,
      timezonePayload,
      notificationsPayload,
      labsPayload,
      stripePayload,
      socialWebPayload,
      isPrivatePayload,
      unrelatedPayload,
    ]) {
      eventBus.emit(SettingsEditedEvent, payload);
    }
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(i18n.handleLocaleEdited, sinon.match.same(localePayload));
    sinon.assert.calledOnceWithExactly(bridge.handleLocaleEdited, sinon.match.same(localePayload));
    sinon.assert.calledOnceWithExactly(
      emailService.handleLocaleEdited,
      sinon.match.same(localePayload),
    );
    sinon.assert.calledOnceWithExactly(
      memberWelcomeEmails.handleLocaleEdited,
      sinon.match.same(localePayload),
    );
    sinon.assert.calledOnceWithExactly(
      modelListeners.onTimezoneEdited,
      sinon.match.same(timezonePayload),
    );
    sinon.assert.calledOnceWithExactly(
      bridge.handleTimezoneEdited,
      sinon.match.same(timezonePayload),
    );
    sinon.assert.calledOnceWithExactly(
      modelListeners.onNotificationsEdited,
      sinon.match.same(notificationsPayload),
    );
    sinon.assert.calledOnce(bridge.handleLabsEdited);
    sinon.assert.calledOnce(stripe.handleStripeSettingEdited);
    sinon.assert.calledThrice(activitypub.configureActivityPub);
  });

  it('recomputes dependent calculated fields synchronously before later SettingsEditedEvent subscribers run', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const cache = new CacheManager({ publicSettings });
    cache.init(
      {
        models: [
          {
            get: () => 'members_signup_access',
            toJSON: () => ({ key: 'members_signup_access', value: 'all', type: 'string' }),
          },
        ],
      },
      [
        {
          key: 'members_enabled',
          dependents: ['members_signup_access'],
          getSetting: () => ({
            key: 'members_enabled',
            type: 'boolean',
            value: cache.get('members_signup_access') !== 'none',
          }),
        },
      ],
      new MemoryCache(),
      {},
    );

    const observedInSubscriber: Array<{ signup: unknown; enabled: unknown }> = [];
    registerInInitCoreSettings({ eventBus, settingsCache: cache });
    eventBus.register(SettingsEditedEvent, {
      afterCommit: [
        forSettingKey('members_signup_access', () => {
          observedInSubscriber.push({
            signup: cache.get('members_signup_access'),
            enabled: cache.get('members_enabled'),
          });
        }),
      ],
    });

    assert.equal(cache.get('members_enabled'), true);
    eventBus.emit(SettingsEditedEvent, makeSettingPayload('members_signup_access', 'none'));
    await eventBus.forTests().allSettled();

    assert.deepEqual(observedInSubscriber, [{ signup: 'none', enabled: false }]);
  });

  it('registers EmailBouncedEvent and forwards the original payload to emailSuppressionList', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: EmailBouncedEventPayload = {
      email: 'member@example.com',
      memberId: 'member-1',
      emailId: 'email-1',
      emailRecipientId: 'recipient-1',
      error: {
        message: 'Bounced',
        code: 605,
        enhancedCode: '5.1.1',
      },
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
    };
    eventBus.emit(EmailBouncedEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.emailSuppressionList.handleEmailBounced,
      sinon.match.same(payload),
    );
  });

  it('registers EmailOpenedEvent and forwards the original payload to lastSeenAtUpdater', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: EmailOpenedEventPayload = {
      email: 'member@example.com',
      memberId: 'member-1',
      emailId: 'email-1',
      emailRecipientId: 'recipient-1',
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
    };
    eventBus.emit(EmailOpenedEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.lastSeenAtUpdater.handleEmailOpened,
      sinon.match.same(payload),
    );
  });

  it('registers SpamComplaintEvent and forwards the original payload to emailSuppressionList', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: SpamComplaintEventPayload = {
      email: 'member@example.com',
      memberId: 'member-1',
      emailId: 'email-1',
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
    };
    eventBus.emit(SpamComplaintEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.emailSuppressionList.handleSpamComplaint,
      sinon.match.same(payload),
    );
  });

  it('registers MemberCommentEvent and forwards the original payload to lastSeenAtUpdater', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: MemberCommentEventPayload = {
      memberId: 'member-1',
      postId: 'post-1',
      commentId: 'comment-1',
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
    };
    eventBus.emit(MemberCommentEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.lastSeenAtUpdater.handleMemberComment,
      sinon.match.same(payload),
    );
  });

  it('registers EmailSuppressedEvent in transaction, forwards payload to membersApi, and skips afterCommit on rejection', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const trx = { executionPromise: Promise.resolve() } as unknown as Knex.Transaction;
    const payload: EmailSuppressedEventPayload = {
      emailAddress: 'member@example.com',
      emailId: 'email-1',
      reason: 'bounce',
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
    };
    await eventBus.emitInTransaction(EmailSuppressedEvent, payload, { transacting: trx });
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.membersApi.handleEmailSuppressed,
      sinon.match.same(payload),
      {
        transacting: sinon.match.same(trx),
      },
    );

    const afterCommitSpy = sinon.stub();
    eventBus.register(EmailSuppressedEvent, { afterCommit: [afterCommitSpy] });
    const failure = new Error('member update failed');
    deps.membersApi.handleEmailSuppressed.rejects(failure);

    await assert.rejects(
      () => eventBus.emitInTransaction(EmailSuppressedEvent, payload, { transacting: trx }),
      (err) => err === failure,
    );
    await eventBus.forTests().allSettled();
    sinon.assert.notCalled(afterCommitSpy);
  });

  it('forwards app installation change events to recordAppInstallationChanges in transaction and defaults absent context', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitCoreDeps();

    registerInInitCore({ eventBus, ...deps });

    const manifest = {
      id: 'com.example.podcast',
      name: 'Podcast',
      description: 'Publish episodes.',
      author: { name: 'Example Audio', url: 'https://example.com' },
      accent_color: '#ff5500',
      icon: { name: 'audio-lines' },
      surfaces: [{ type: 'admin_page', url: 'https://podcast.example/admin' }],
      scopes: [],
      manifest_url: 'https://podcast.example/manifest.json',
      identity_key: {
        kty: 'OKP',
        crv: 'Ed25519',
        x: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      },
      backend_key: { kty: 'OKP', crv: 'Ed25519', x: 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB' },
      development: false,
    } as Installation['manifest'];

    const baseInstallation: Installation = {
      id: 'install-1',
      app_id: 'com.example.podcast',
      identity_key_thumbprint: 'thumb-1',
      status: 'active',
      manifest_id: 'manifest-1',
      pending_manifest_id: null,
      revision: 0,
      created_at: new Date('2026-01-01T00:00:00.000Z'),
      updated_at: new Date('2026-01-01T00:00:00.000Z'),
      manifest_url: 'https://podcast.example/manifest.json',
      manifest,
      icon_data_url: null,
    };
    const approvedInstallation: Installation = {
      ...baseInstallation,
      manifest_id: 'manifest-2',
      revision: 1,
      manifest: { ...manifest, name: 'Podcasts' },
      updated_at: new Date('2026-01-02T00:00:00.000Z'),
    };
    const uninstalledInstallation: Installation = {
      ...approvedInstallation,
      status: 'uninstalled',
      revision: 2,
      updated_at: new Date('2026-01-03T00:00:00.000Z'),
    };

    const trx = { executionPromise: Promise.resolve() } as unknown as Knex.Transaction;
    const context: RequestContext = { actor: { id: 'user-1', type: 'user' } };

    const installedPayload: AppInstalledEventPayload = {
      type: 'AppInstalled',
      verb: 'added',
      next: baseInstallation,
    };
    await eventBus.emitInTransaction(AppInstalledEvent, installedPayload, {
      transacting: trx,
      context,
    });
    sinon.assert.calledOnceWithExactly(
      deps.recordAppInstallationChanges,
      sinon.match.same(trx),
      sinon.match.same(context),
      sinon.match.same(installedPayload),
    );

    const approvedPayload: AppChangesApprovedEventPayload = {
      type: 'AppChangesApproved',
      verb: 'edited',
      previous: baseInstallation,
      next: approvedInstallation,
      approvedManifest: { id: 'manifest-2', name: 'Podcasts' },
    };
    await eventBus.emitInTransaction(AppChangesApprovedEvent, approvedPayload, {
      transacting: trx,
    });
    sinon.assert.calledTwice(deps.recordAppInstallationChanges);
    assert.deepEqual(deps.recordAppInstallationChanges.secondCall.args, [
      trx,
      { actor: null },
      approvedPayload,
    ]);

    const uninstalledPayload: AppUninstalledEventPayload = {
      type: 'AppUninstalled',
      verb: 'edited',
      previous: approvedInstallation,
      next: uninstalledInstallation,
    };
    await eventBus.emitInTransaction(AppUninstalledEvent, uninstalledPayload, {
      transacting: trx,
      context,
    });
    sinon.assert.calledThrice(deps.recordAppInstallationChanges);
    sinon.assert.calledWithExactly(
      deps.recordAppInstallationChanges.thirdCall,
      sinon.match.same(trx),
      sinon.match.same(context),
      sinon.match.same(uninstalledPayload),
    );
  });

  it('forwards gift link change events to recordGiftLinkChanges in transaction and defaults absent context', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitCoreDeps();

    registerInInitCore({ eventBus, ...deps });

    const token = GiftLinkToken.parse('token-1');
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const emptyPost = { id: 'post-1', title: 'First post', giftLinks: [] };
    const linkedPost = {
      id: 'post-1',
      title: 'First post',
      giftLinks: [{ token, createdAt }],
    };
    const resetPost = {
      id: 'post-1',
      title: 'First post',
      giftLinks: [{ token: GiftLinkToken.parse('token-2'), createdAt }],
    };
    const trx = { executionPromise: Promise.resolve() } as unknown as Knex.Transaction;
    const context: RequestContext = { actor: { id: 'user-1', type: 'user' } };

    const addedPayload: GiftLinkAddedEventPayload = {
      type: 'GiftLinkAdded',
      verb: 'edited',
      previous: emptyPost,
      next: linkedPost,
    };
    await eventBus.emitInTransaction(GiftLinkAddedEvent, addedPayload, {
      transacting: trx,
      context,
    });
    sinon.assert.calledOnceWithExactly(
      deps.recordGiftLinkChanges,
      sinon.match.same(trx),
      sinon.match.same(context),
      sinon.match.same(addedPayload),
    );

    const resetPayload: GiftLinkResetEventPayload = {
      type: 'GiftLinkReset',
      verb: 'edited',
      previous: linkedPost,
      next: resetPost,
    };
    await eventBus.emitInTransaction(GiftLinkResetEvent, resetPayload, { transacting: trx });
    sinon.assert.calledTwice(deps.recordGiftLinkChanges);
    assert.deepEqual(deps.recordGiftLinkChanges.secondCall.args, [
      trx,
      { actor: null },
      resetPayload,
    ]);

    const removedPayload: GiftLinksRemovedEventPayload = {
      type: 'GiftLinksRemoved',
      changes: [
        {
          type: 'GiftLinkRemoved',
          verb: 'edited',
          previous: resetPost,
          next: emptyPost,
        },
      ],
    };
    await eventBus.emitInTransaction(GiftLinksRemovedEvent, removedPayload, {
      transacting: trx,
      context,
    });
    sinon.assert.calledThrice(deps.recordGiftLinkChanges);
    sinon.assert.calledWithExactly(
      deps.recordGiftLinkChanges.thirdCall,
      sinon.match.same(trx),
      sinon.match.same(context),
      sinon.match.same(removedPayload),
    );
  });

  it('forwards Stripe Checkout config saved events to recordStripeCheckoutConfigChanges in transaction and defaults absent context', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitCoreDeps();

    registerInInitCore({ eventBus, ...deps });

    const trx = { executionPromise: Promise.resolve() } as unknown as Knex.Transaction;
    const context: RequestContext = { actor: { id: 'user-1', type: 'user' } };
    const previousConfig = { design: null, shipping: null, phone: null };
    const nextConfig = {
      design: {
        buttonColor: '#15171a',
        backgroundColor: '#ffffff',
        borderStyle: 'rounded' as const,
        fontFamily: 'inter' as const,
      },
      shipping: null,
      phone: null,
    };

    const payload: StripeCheckoutConfigSavedEventPayload = {
      type: 'StripeCheckoutConfigSaved',
      verb: 'edited',
      previous: previousConfig,
      next: nextConfig,
      configId: 'config-1',
    };
    await eventBus.emitInTransaction(StripeCheckoutConfigSavedEvent, payload, {
      transacting: trx,
      context,
    });
    sinon.assert.calledOnceWithExactly(
      deps.recordStripeCheckoutConfigChanges,
      sinon.match.same(trx),
      sinon.match.same(context),
      sinon.match.same(payload),
    );

    await eventBus.emitInTransaction(StripeCheckoutConfigSavedEvent, payload, {
      transacting: trx,
    });
    sinon.assert.calledTwice(deps.recordStripeCheckoutConfigChanges);
    assert.deepEqual(deps.recordStripeCheckoutConfigChanges.secondCall.args, [
      trx,
      { actor: null },
      payload,
    ]);
  });

  it('forwards member metafield definition change events to recordMemberDefinitionChanges in transaction and defaults absent context', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitCoreDeps();

    registerInInitCore({ eventBus, ...deps });

    const baseDefinition: Definition = {
      id: 'def-1',
      namespace: CUSTOM_NAMESPACE,
      key: KeySchema.parse('company'),
      name: 'Company',
      type: 'short_text',
      settings: undefined,
      status: 'active',
      access: { member: 'none' },
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: null,
    };
    const editedDefinition: Definition = {
      ...baseDefinition,
      name: 'Employer',
      status: 'archived',
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    };
    const trx = { executionPromise: Promise.resolve() } as unknown as Knex.Transaction;
    const context: RequestContext = { actor: { id: 'user-1', type: 'user' } };

    const addedPayload: MemberMetafieldDefinitionsAddedEventPayload = {
      type: 'DefinitionsAdded',
      changes: [{ type: 'DefinitionAdded', verb: 'added', next: baseDefinition }],
    };
    await eventBus.emitInTransaction(MemberMetafieldDefinitionsAddedEvent, addedPayload, {
      transacting: trx,
      context,
    });
    sinon.assert.calledOnceWithExactly(
      deps.recordMemberDefinitionChanges,
      sinon.match.same(trx),
      sinon.match.same(context),
      sinon.match.same(addedPayload),
    );

    const editedPayload: MemberMetafieldDefinitionEditedEventPayload = {
      type: 'DefinitionEdited',
      verb: 'edited',
      previous: baseDefinition,
      next: editedDefinition,
    };
    await eventBus.emitInTransaction(MemberMetafieldDefinitionEditedEvent, editedPayload, {
      transacting: trx,
    });
    sinon.assert.calledTwice(deps.recordMemberDefinitionChanges);
    assert.deepEqual(deps.recordMemberDefinitionChanges.secondCall.args, [
      trx,
      { actor: null },
      editedPayload,
    ]);

    const reorderedPayload: MemberMetafieldDefinitionsReorderedEventPayload = {
      type: 'DefinitionsReordered',
      verb: 'edited',
      namespace: CUSTOM_NAMESPACE,
      previous: [editedDefinition],
      next: [editedDefinition],
    };
    await eventBus.emitInTransaction(MemberMetafieldDefinitionsReorderedEvent, reorderedPayload, {
      transacting: trx,
      context,
    });
    sinon.assert.calledThrice(deps.recordMemberDefinitionChanges);
    sinon.assert.calledWithExactly(
      deps.recordMemberDefinitionChanges.thirdCall,
      sinon.match.same(trx),
      sinon.match.same(context),
      sinon.match.same(reorderedPayload),
    );

    const deletedPayload: MemberMetafieldDefinitionDeletedEventPayload = {
      type: 'DefinitionDeleted',
      verb: 'deleted',
      previous: editedDefinition,
    };
    await eventBus.emitInTransaction(MemberMetafieldDefinitionDeletedEvent, deletedPayload, {
      transacting: trx,
      context,
    });
    assert.equal(deps.recordMemberDefinitionChanges.callCount, 4);
    sinon.assert.calledWithExactly(
      deps.recordMemberDefinitionChanges.getCall(3),
      sinon.match.same(trx),
      sinon.match.same(context),
      sinon.match.same(deletedPayload),
    );
  });

  it('forwards segment change events to recordSegmentChanges in transaction and defaults absent context', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const baseSegment = {
      id: SegmentId.parse('segment-1'),
      name: 'Paid Members',
      slug: SegmentSlug.parse('paid-members'),
      filter: 'status:paid',
      created_at: new Date('2026-01-01T00:00:00Z'),
      updated_at: new Date('2026-01-01T00:00:00Z'),
    };
    const editedSegment = {
      ...baseSegment,
      name: 'VIP Members',
      updated_at: new Date('2026-01-02T00:00:00Z'),
    };
    const trx = { executionPromise: Promise.resolve() } as unknown as Knex.Transaction;
    const context: RequestContext = { actor: { id: 'user-1', type: 'user' } };

    const addedPayload: SegmentAddedEventPayload = {
      type: 'SegmentAdded',
      verb: 'added',
      next: baseSegment,
    };
    await eventBus.emitInTransaction(SegmentAddedEvent, addedPayload, {
      transacting: trx,
      context,
    });
    sinon.assert.calledOnceWithExactly(
      deps.recordSegmentChanges,
      sinon.match.same(trx),
      sinon.match.same(context),
      sinon.match.same(addedPayload),
    );

    const editedPayload: SegmentEditedEventPayload = {
      type: 'SegmentEdited',
      verb: 'edited',
      previous: baseSegment,
      next: editedSegment,
    };
    await eventBus.emitInTransaction(SegmentEditedEvent, editedPayload, { transacting: trx });
    sinon.assert.calledTwice(deps.recordSegmentChanges);
    assert.deepEqual(deps.recordSegmentChanges.secondCall.args, [
      trx,
      { actor: null },
      editedPayload,
    ]);

    const deletedPayload: SegmentDeletedEventPayload = {
      type: 'SegmentDeleted',
      verb: 'deleted',
      previous: editedSegment,
    };
    await eventBus.emitInTransaction(SegmentDeletedEvent, deletedPayload, {
      transacting: trx,
      context,
    });
    sinon.assert.calledThrice(deps.recordSegmentChanges);
    sinon.assert.calledWithExactly(
      deps.recordSegmentChanges.thirdCall,
      sinon.match.same(trx),
      sinon.match.same(context),
      sinon.match.same(deletedPayload),
    );
  });

  it('propagates recordSegmentChanges rejections and skips afterCommit on segment events', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const failure = new Error('action log insert failed');
    const deps = createInitServicesDeps({
      recordSegmentChanges: sinon.stub().rejects(failure),
    });

    registerInInitServices({ eventBus, ...deps });

    const afterCommitSpy = sinon.stub();
    eventBus.register(SegmentAddedEvent, { afterCommit: [afterCommitSpy] });

    const trx = { executionPromise: Promise.resolve() } as unknown as Knex.Transaction;
    const payload: SegmentAddedEventPayload = {
      type: 'SegmentAdded',
      verb: 'added',
      next: {
        id: SegmentId.parse('segment-2'),
        name: 'Free Members',
        slug: SegmentSlug.parse('free-members'),
        filter: 'status:free',
        created_at: new Date('2026-01-01T00:00:00Z'),
        updated_at: new Date('2026-01-01T00:00:00Z'),
      },
    };

    await assert.rejects(
      () => eventBus.emitInTransaction(SegmentAddedEvent, payload, { transacting: trx }),
      (err) => err === failure,
    );
    await eventBus.forTests().allSettled();
    sinon.assert.notCalled(afterCommitSpy);
  });

  it('registers MentionCreatedEvent and forwards the original payload to recommendations', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: MentionCreatedEventPayload = {
      mention: {
        id: 'mention-1',
        source: new URL('https://source.example/.well-known/recommendations.json'),
        verified: true,
        sourceTitle: 'Source Title',
        sourceSiteTitle: 'Source Site',
        sourceAuthor: null,
        sourceExcerpt: null,
        sourceFavicon: null,
        sourceFeaturedImage: null,
      },
    };
    eventBus.emit(MentionCreatedEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.recommendations.handleMentionCreated,
      sinon.match.same(payload),
    );
  });
  it('registers MemberPageViewEvent and forwards the original payload to lastSeenAtUpdater', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: MemberPageViewEventPayload = {
      memberId: 'member-1',
      memberLastSeenAt: null,
      url: '/welcome/',
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
    };
    eventBus.emit(MemberPageViewEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.lastSeenAtUpdater.handleMemberPageView,
      sinon.match.same(payload),
    );
  });

  it('registers TierCreatedEvent and forwards the original payload to paymentsService', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: TierCreatedEventPayload = {
      tier: {
        id: { toHexString: () => 'tier-1' },
        name: 'Gold',
        type: 'paid',
        currency: 'USD',
        getPrice: () => 500,
      },
    };
    eventBus.emit(TierCreatedEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.paymentsService.handleTierCreated,
      sinon.match.same(payload),
    );
  });

  it('registers TierPriceChangeEvent and forwards the original payload to paymentsService', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: TierPriceChangeEventPayload = {
      tier: {
        id: { toHexString: () => 'tier-1' },
        name: 'Gold',
        type: 'paid',
        currency: 'USD',
        getPrice: () => 500,
      },
    };
    eventBus.emit(TierPriceChangeEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.paymentsService.handleTierPriceChange,
      sinon.match.same(payload),
    );
  });

  it('registers TierNameChangeEvent and forwards the original payload to paymentsService', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: TierNameChangeEventPayload = {
      tier: {
        id: { toHexString: () => 'tier-1' },
        name: 'Gold',
        type: 'paid',
        currency: 'USD',
        getPrice: () => 500,
      },
    };
    eventBus.emit(TierNameChangeEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.paymentsService.handleTierNameChange,
      sinon.match.same(payload),
    );
  });

  it('registers OfferCreatedEvent across frontend and services in registration order with the original payload', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const offersModule = {
      handleOfferCodeChange: sinon.stub(),
      handleOfferCreated: sinon.stub(),
    };
    const deps = createInitServicesDeps();

    registerInInitServicesForFrontend({
      eventBus,
      linkRedirectRepository: { handleSiteChanged: sinon.stub() },
      offersModule,
    });
    registerInInitServices({ eventBus, ...deps });

    const payload: OfferCreatedEventPayload = {
      offer: {
        id: 'offer-1',
        code: { value: 'spring' },
      },
    };
    eventBus.emit(OfferCreatedEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(offersModule.handleOfferCreated, sinon.match.same(payload));
    sinon.assert.calledOnceWithExactly(
      deps.paymentsService.handleOfferCreated,
      sinon.match.same(payload),
    );
    sinon.assert.callOrder(
      offersModule.handleOfferCreated,
      deps.paymentsService.handleOfferCreated,
    );
  });

  it('registers MemberCreatedEvent with staffService first and verificationTrigger when unverified', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: MemberCreatedEventPayload = {
      memberId: 'member-1',
      batchId: null,
      source: 'member',
    };
    eventBus.emit(MemberCreatedEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.callOrder(
      deps.staffService.handleMemberCreated,
      deps.verificationTrigger.handleMemberCreated,
    );
    sinon.assert.calledOnceWithExactly(
      deps.staffService.handleMemberCreated,
      sinon.match.same(payload),
    );
    sinon.assert.calledOnceWithExactly(
      deps.verificationTrigger.handleMemberCreated,
      sinon.match.same(payload),
    );
  });

  it('omits verificationTrigger from MemberCreatedEvent when the site is already verified', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();
    deps.verificationTrigger.isVerified.returns(true);

    registerInInitServices({ eventBus, ...deps });

    const payload: MemberCreatedEventPayload = {
      memberId: 'member-1',
      source: 'api',
    };
    eventBus.emit(MemberCreatedEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.staffService.handleMemberCreated,
      sinon.match.same(payload),
    );
    sinon.assert.notCalled(deps.verificationTrigger.handleMemberCreated);
  });

  it('registers SubscriptionActivatedEvent with giftService before staffService', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: SubscriptionActivatedEventPayload = {
      source: 'member',
      memberId: 'member-1',
      subscriptionId: 'sub-1',
      tierId: 'tier-1',
      offerId: null,
      batchId: null,
    };
    eventBus.emit(SubscriptionActivatedEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.callOrder(
      deps.giftService.handleSubscriptionActivated,
      deps.staffService.handleSubscriptionActivated,
    );
    sinon.assert.calledOnceWithExactly(
      deps.giftService.handleSubscriptionActivated,
      sinon.match.same(payload),
    );
    sinon.assert.calledOnceWithExactly(
      deps.staffService.handleSubscriptionActivated,
      sinon.match.same(payload),
    );
  });

  it('registers SubscriptionCancelledEvent and forwards the original payload to staffService', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: SubscriptionCancelledEventPayload = {
      source: 'member',
      memberId: 'member-1',
      tierId: 'tier-1',
      subscriptionId: 'sub-1',
      cancelNow: false,
      expiryAt: new Date('2026-02-01T00:00:00.000Z'),
      canceledAt: new Date('2026-01-01T00:00:00.000Z'),
    };
    eventBus.emit(SubscriptionCancelledEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.staffService.handleSubscriptionCancelled,
      sinon.match.same(payload),
    );
  });

  it('registers LabelAddedToMembersEvent and forwards the original payload to automationsService', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: LabelAddedToMembersEventPayload = {
      labelId: 'label-1',
      memberIds: ['member-1', 'member-2'],
      isBulk: true,
    };
    eventBus.emit(LabelAddedToMembersEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.automationsService.handleLabelAdded,
      sinon.match.same(payload),
    );
  });

  it('registers post and page publish lifecycle events in legacy listener order', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const order: string[] = [];
    const mentionsSendingService = {
      handlePostEvent: sinon.stub().callsFake(() => {
        order.push('mentions');
      }),
    };
    const indexnow = {
      handlePostEvent: sinon.stub().callsFake(() => {
        order.push('indexnow');
      }),
    };
    const slack = {
      handlePostEvent: sinon.stub().callsFake(() => {
        order.push('slack');
      }),
      handleTestEvent: sinon.stub(),
    };
    const webhooks = {
      handleEvent: sinon.stub().callsFake((eventName: string) => {
        order.push(`webhooks:${eventName}`);
      }),
    };

    registerInInitServices({
      eventBus,
      ...createInitServicesDeps({
        mentionsSendingService,
        indexnow,
        slack,
        webhooks,
      }),
    });

    const payload: PostEventPayload = {
      model: {
        get: () => 'published',
        previous: () => 'draft',
        toJSON: () => ({ id: 'post-1', status: 'published', type: 'post' }),
      },
      options: { context: { user: 'user-1' } },
    };

    eventBus.emit(PostPublishedEvent, payload);
    eventBus.emit(PostPublishedEditedEvent, payload);
    eventBus.emit(PostUnpublishedEvent, payload);
    eventBus.emit(PagePublishedEvent, payload);
    eventBus.emit(PagePublishedEditedEvent, payload);
    eventBus.emit(PageUnpublishedEvent, payload);
    await eventBus.forTests().allSettled();

    assert.deepEqual(order, [
      'mentions',
      'webhooks:post.published',
      'indexnow',
      'slack',
      'mentions',
      'webhooks:post.published.edited',
      'indexnow',
      'mentions',
      'webhooks:post.unpublished',
      'mentions',
      'webhooks:page.published',
      'mentions',
      'webhooks:page.published.edited',
      'mentions',
      'webhooks:page.unpublished',
    ]);
    sinon.assert.callCount(mentionsSendingService.handlePostEvent, 6);
    sinon.assert.alwaysCalledWithExactly(
      mentionsSendingService.handlePostEvent,
      sinon.match.same(payload),
    );
    sinon.assert.calledTwice(indexnow.handlePostEvent);
    sinon.assert.calledOnceWithExactly(slack.handlePostEvent, sinon.match.same(payload));
    sinon.assert.callCount(webhooks.handleEvent, 6);
    sinon.assert.calledWithExactly(
      webhooks.handleEvent.firstCall,
      'post.published',
      sinon.match.same(payload),
    );
  });

  it('registers post and page scheduling events in legacy listener order', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const order: string[] = [];
    const postScheduling = {
      handleScheduled: sinon.stub().callsFake((resource: string) => {
        order.push(`schedule:${resource}`);
      }),
      handleRescheduled: sinon.stub().callsFake((resource: string) => {
        order.push(`reschedule:${resource}`);
      }),
      handleUnscheduled: sinon.stub().callsFake((resource: string) => {
        order.push(`unschedule:${resource}`);
      }),
    };
    const webhooks = {
      handleEvent: sinon.stub().callsFake((eventName: string) => {
        order.push(`webhooks:${eventName}`);
      }),
    };

    registerInInitServices({
      eventBus,
      ...createInitServicesDeps({
        postScheduling,
        webhooks,
      }),
    });

    const payload: PostEventPayload = {
      model: {
        get: () => 'scheduled',
        previous: () => 'draft',
        toJSON: () => ({ id: 'post-1', status: 'scheduled', type: 'post' }),
      },
      options: { context: { user: 'user-1' } },
    };

    eventBus.emit(PostScheduledEvent, payload);
    eventBus.emit(PostRescheduledEvent, payload);
    eventBus.emit(PostUnscheduledEvent, payload);
    eventBus.emit(PageScheduledEvent, payload);
    eventBus.emit(PageRescheduledEvent, payload);
    eventBus.emit(PageUnscheduledEvent, payload);
    await eventBus.forTests().allSettled();

    assert.deepEqual(order, [
      'schedule:post',
      'webhooks:post.scheduled',
      'reschedule:post',
      'webhooks:post.rescheduled',
      'unschedule:post',
      'webhooks:post.unscheduled',
      'schedule:page',
      'webhooks:page.scheduled',
      'reschedule:page',
      'webhooks:page.rescheduled',
      'unschedule:page',
      'webhooks:page.unscheduled',
    ]);
    sinon.assert.calledWithExactly(postScheduling.handleScheduled.firstCall, 'post', payload);
    sinon.assert.calledWithExactly(postScheduling.handleScheduled.secondCall, 'page', payload);
    sinon.assert.calledWithExactly(postScheduling.handleRescheduled.firstCall, 'post', payload);
    sinon.assert.calledWithExactly(postScheduling.handleRescheduled.secondCall, 'page', payload);
    sinon.assert.calledWithExactly(postScheduling.handleUnscheduled.firstCall, 'post', payload);
    sinon.assert.calledWithExactly(postScheduling.handleUnscheduled.secondCall, 'page', payload);
  });

  it('registers post and page CRUD and tag relation events for webhooks', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const webhooks = { handleEvent: sinon.stub() };

    registerInInitServices({
      eventBus,
      ...createInitServicesDeps({ webhooks }),
    });

    const payload: PostEventPayload = {
      model: {
        get: () => undefined,
        previous: () => undefined,
        toJSON: () => ({ id: 'post-1' }),
      },
      options: { context: { user: 'user-1' } },
    };
    const webhookOnlyEvents = [
      PostAddedEvent,
      PostDeletedEvent,
      PostEditedEvent,
      PageAddedEvent,
      PageDeletedEvent,
      PageEditedEvent,
      PostTagAttachedEvent,
      PostTagDetachedEvent,
      PageTagAttachedEvent,
      PageTagDetachedEvent,
      MemberAddedEvent,
      MemberDeletedEvent,
      MemberEditedEvent,
      TagAddedEvent,
      TagDeletedEvent,
      TagEditedEvent,
    ];

    for (const eventDef of webhookOnlyEvents) {
      eventBus.emit(eventDef, payload);
    }
    await eventBus.forTests().allSettled();

    assert.deepEqual(
      webhooks.handleEvent.getCalls().map((call) => call.args),
      webhookOnlyEvents.map((eventDef) => [eventDef.name, payload]),
    );
  });

  it('registers SiteChangedEvent across frontend services, express apps, and services in legacy order', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const order: string[] = [];
    const linkRedirectRepository = {
      handleSiteChanged: sinon.stub().callsFake(() => {
        order.push('linkRedirectRepository');
      }),
    };
    const sitemap = {
      handleSiteChanged: sinon.stub().callsFake(() => {
        order.push('sitemap');
      }),
      handleRouteRegistered: sinon.stub(),
      handleRoutesReset: sinon.stub(),
    };
    const tagsPublic = {
      handleSiteChanged: sinon.stub().callsFake(() => {
        order.push('tagsPublic');
      }),
    };
    const postsPublic = {
      handleSiteChanged: sinon.stub().callsFake(() => {
        order.push('postsPublic');
      }),
    };
    const webhooks = {
      handleEvent: sinon.stub().callsFake((eventName: string) => {
        order.push(`webhooks:${eventName}`);
      }),
    };

    registerInInitServicesForFrontend({
      eventBus,
      linkRedirectRepository,
      offersModule: {
        handleOfferCodeChange: sinon.stub(),
        handleOfferCreated: sinon.stub(),
      },
    });
    registerInInitExpressApps({ eventBus, sitemap });
    registerInInitServices({
      eventBus,
      ...createInitServicesDeps({
        tagsPublic,
        postsPublic,
        webhooks,
      }),
    });

    eventBus.emit(SiteChangedEvent, {});
    await eventBus.forTests().allSettled();

    assert.deepEqual(order, [
      'linkRedirectRepository',
      'sitemap',
      'tagsPublic',
      'postsPublic',
      'webhooks:site.changed',
    ]);
    sinon.assert.calledOnce(linkRedirectRepository.handleSiteChanged);
    sinon.assert.calledOnce(sitemap.handleSiteChanged);
    sinon.assert.calledOnce(tagsPublic.handleSiteChanged);
    sinon.assert.calledOnce(postsPublic.handleSiteChanged);
    sinon.assert.calledOnceWithExactly(webhooks.handleEvent, 'site.changed');
  });

  it('registers RouteRegisteredEvent and RoutesResetEvent in initExpressApps for sitemap', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const sitemap = {
      handleSiteChanged: sinon.stub(),
      handleRouteRegistered: sinon.stub(),
      handleRoutesReset: sinon.stub(),
    };

    registerInInitExpressApps({ eventBus, sitemap });

    const payload = { path: '/about/', type: 'StaticRoutesRouter', id: 'sr1' };
    eventBus.emit(RouteRegisteredEvent, payload);
    eventBus.emit(RoutesResetEvent, {});
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(sitemap.handleRouteRegistered, sinon.match.same(payload));
    sinon.assert.calledOnce(sitemap.handleRoutesReset);
  });

  it('registers SlackTestEvent for slack.handleTestEvent', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const slack = {
      handlePostEvent: sinon.stub(),
      handleTestEvent: sinon.stub(),
    };

    registerInInitServices({
      eventBus,
      ...createInitServicesDeps({ slack }),
    });

    eventBus.emit(SlackTestEvent, {});
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnce(slack.handleTestEvent);
    sinon.assert.notCalled(slack.handlePostEvent);
  });

  it('registers OfferCodeChangeEvent in initServicesForFrontend and forwards the original payload to offersModule', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const offersModule = {
      handleOfferCodeChange: sinon.stub(),
      handleOfferCreated: sinon.stub(),
    };

    registerInInitServicesForFrontend({
      eventBus,
      linkRedirectRepository: { handleSiteChanged: sinon.stub() },
      offersModule,
    });

    const payload: OfferCodeChangeEventPayload = {
      offerId: 'offer-1',
      previousCode: { value: 'spring' },
      currentCode: { value: 'summer' },
    };
    eventBus.emit(OfferCodeChangeEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      offersModule.handleOfferCodeChange,
      sinon.match.same(payload),
    );
  });

  it('registers RedirectEvent and forwards the original payload to linkClickTracking', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const url = new URL('https://example.com/r/abc?m=member-1');
    const link = new LinkRedirect({
      from: new URL('https://example.com/r/abc'),
      to: new URL('https://example.com/dest'),
    });
    const payload: RedirectEventPayload = {
      url,
      link,
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
    };
    eventBus.emit(RedirectEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.linkClickTracking.handleRedirect,
      sinon.match.same(payload),
    );
    assert.equal(deps.linkClickTracking.handleRedirect.firstCall.args[0].url, url);
    assert.equal(deps.linkClickTracking.handleRedirect.firstCall.args[0].link, link);
  });

  it('registers MemberLinkClickEvent when click tracking last_seen_at updates are enabled', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: MemberLinkClickEventPayload = {
      memberId: 'member-1',
      memberLastSeenAt: null,
      linkId: 'link-1',
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
    };
    eventBus.emit(MemberLinkClickEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.lastSeenAtUpdater.handleMemberLinkClick,
      sinon.match.same(payload),
    );
  });

  it('skips MemberLinkClickEvent registration when click tracking last_seen_at updates are disabled', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const lastSeenAtUpdater = {
      handleEmailOpened: sinon.stub().resolves(),
      handleMemberComment: sinon.stub().resolves(),
      handleMemberLinkClick: sinon.stub().resolves(),
      handleMemberPageView: sinon.stub().resolves(),
      shouldUpdateForClickTracking: sinon.stub().returns(false),
    };

    registerInInitServices({
      eventBus,
      ...createInitServicesDeps({ lastSeenAtUpdater }),
    });

    eventBus.emit(MemberLinkClickEvent, {
      memberId: 'member-1',
      memberLastSeenAt: null,
      linkId: 'link-1',
      timestamp: new Date('2026-01-01T00:00:00.000Z'),
    });
    await eventBus.forTests().allSettled();

    sinon.assert.notCalled(lastSeenAtUpdater.handleMemberLinkClick);
  });

  it('registers MilestoneCreatedEvent in init and background phases in order and ignores missing Slack notifications', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();
    const milestoneSlackNotifications = {
      handleMilestoneCreated: sinon.stub().resolves(),
    };

    registerInInitServices({ eventBus, ...deps });
    registerInInitBackgroundServicesMilestones({
      eventBus,
      milestoneSlackNotifications: undefined,
    });
    registerInInitBackgroundServicesMilestones({ eventBus, milestoneSlackNotifications });

    const payload: MilestoneCreatedEventPayload = {
      milestone: {
        type: 'members',
        value: 1000,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        emailSentAt: new Date('2026-01-01T00:00:00.000Z'),
      },
      meta: {
        currentValue: 1005,
      },
    };
    eventBus.emit(MilestoneCreatedEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.staffService.handleMilestoneCreated,
      sinon.match.same(payload),
    );
    sinon.assert.calledOnceWithExactly(
      milestoneSlackNotifications.handleMilestoneCreated,
      sinon.match.same(payload),
    );
    sinon.assert.callOrder(
      deps.staffService.handleMilestoneCreated,
      milestoneSlackNotifications.handleMilestoneCreated,
    );
  });

  it('registers StartAutomationsPollEvent handlers in order', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    eventBus.emit(StartAutomationsPollEvent, {});
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(deps.automationsService.handleAutomationsPoll);
    sinon.assert.calledOnceWithExactly(deps.automationsService.handleWelcomeEmailAutomationPoll);
    sinon.assert.callOrder(
      deps.automationsService.handleAutomationsPoll,
      deps.automationsService.handleWelcomeEmailAutomationPoll,
    );
  });

  it('registers StartGiftReminderFlushEvent and invokes giftService.handleReminderFlush', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    eventBus.emit(StartGiftReminderFlushEvent, {});
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(deps.giftService.handleReminderFlush);
  });

  it('registers StartGiftDeliveryFlushEvent and invokes giftService.handleDeliveryFlush', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    eventBus.emit(StartGiftDeliveryFlushEvent, {});
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(deps.giftService.handleDeliveryFlush);
  });

  it('registers SendGiftDeliveryEvent and forwards the original payload to giftService.handleSendGiftDelivery', async function () {
    const eventBus = new EventBus<Knex.Transaction, RequestContext>({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    const deps = createInitServicesDeps();

    registerInInitServices({ eventBus, ...deps });

    const payload: SendGiftDeliveryEventPayload = {
      deliveryId: 'delivery-1',
    };
    eventBus.emit(SendGiftDeliveryEvent, payload);
    await eventBus.forTests().allSettled();

    sinon.assert.calledOnceWithExactly(
      deps.giftService.handleSendGiftDelivery,
      sinon.match.same(payload),
    );
  });

  it(
    'accounts for every defined typed event in registration or the explicit no-subscriber list',
    { timeout: 15000 },
    function () {
      const { definedEvents } = scanGhostCore(coreRoot);
      assertUniqueStaticEventNames(definedEvents);
      const definedNames = definedEvents.map((def) => def.name!);
      assert.ok(definedNames.length > 0, 'the scan finds defined typed events');
      assert.ok(definedNames.includes('email.suppressed'));
      assert.ok(definedNames.includes('automations.poll_requested'));
      assert.ok(definedNames.includes('email.bounced'));
      assert.ok(definedNames.includes('email.opened'));
      assert.ok(definedNames.includes('email.spam_complained'));
      assert.ok(definedNames.includes('member.commented'));
      assert.ok(definedNames.includes('app_installation.installed'));
      assert.ok(definedNames.includes('app_installation.changes_approved'));
      assert.ok(definedNames.includes('app_installation.uninstalled'));
      assert.ok(definedNames.includes('gift_link.added'));
      assert.ok(definedNames.includes('gift_link.reset'));
      assert.ok(definedNames.includes('gift_links.removed'));
      assert.ok(definedNames.includes('member_metafield_definitions.added'));
      assert.ok(definedNames.includes('member_metafield_definition.edited'));
      assert.ok(definedNames.includes('member_metafield_definition.deleted'));
      assert.ok(definedNames.includes('member_metafield_definitions.reordered'));
      assert.ok(definedNames.includes('stripe_checkout_config.saved'));
      assert.ok(definedNames.includes('segment.added'));
      assert.ok(definedNames.includes('segment.edited'));
      assert.ok(definedNames.includes('segment.deleted'));
      assert.ok(definedNames.includes('mention.created'));
      assert.ok(definedNames.includes('milestone.created'));

      const eventBus = new EventBus<Knex.Transaction, RequestContext>({
        logger: { error: () => {}, warn: () => {} },
        afterCommit: (_tx, fn) => fn(),
      });
      const registerSpy = sinon.spy(eventBus, 'register');
      const settingsCache = {
        handleSettingAdded: sinon.stub(),
        handleSettingDeleted: sinon.stub(),
        handleSettingEdited: sinon.stub(),
      };
      const i18n = { handleLocaleEdited: sinon.stub() };
      const modelListeners = {
        onTimezoneEdited: sinon.stub(),
        onNotificationsEdited: sinon.stub(),
      };
      const bridge = {
        handleLocaleEdited: sinon.stub(),
        handleLabsEdited: sinon.stub(),
        handleTimezoneEdited: sinon.stub(),
      };
      const activitypub = { configureActivityPub: sinon.stub() };
      const milestoneSlackNotifications = {
        handleMilestoneCreated: sinon.stub().resolves(),
      };
      const offersModule = {
        handleOfferCodeChange: sinon.stub(),
        handleOfferCreated: sinon.stub(),
      };
      const deps = createInitServicesDeps();

      // Call every boot registration phase here as slices add them, or the
      // completeness check below will flag their events as unregistered.
      registerInInitCoreSettings({ eventBus, settingsCache });
      registerInInitCore({ eventBus, ...createInitCoreDeps({ i18n, modelListeners }) });
      registerInInitServicesForFrontend({
        eventBus,
        linkRedirectRepository: { handleSiteChanged: sinon.stub() },
        offersModule,
      });
      registerInInitExpressApps({
        eventBus,
        sitemap: {
          handleSiteChanged: sinon.stub(),
          handleRouteRegistered: sinon.stub(),
          handleRoutesReset: sinon.stub(),
        },
      });
      registerInInitDynamicRouting({ eventBus, bridge });
      registerInInitServices({ eventBus, ...deps });
      registerInInitBackgroundServices({ eventBus, activitypub });
      registerInInitBackgroundServicesMilestones({ eventBus, milestoneSlackNotifications });

      const registeredNames = new Set<string>();
      for (const call of registerSpy.getCalls()) {
        const [eventDef, rawPhases] = call.args;
        const phases = rawPhases as {
          afterCommit?: readonly unknown[];
          inTransaction?: readonly unknown[];
        };
        if (
          (phases.afterCommit && phases.afterCommit.length > 0) ||
          (phases.inTransaction && phases.inTransaction.length > 0)
        ) {
          registeredNames.add(eventDef.name);
        }
      }

      for (const name of definedNames) {
        const isRegistered = registeredNames.has(name);
        const isListedWithoutSubscribers = EVENTS_WITHOUT_SUBSCRIBERS.has(name);
        assert.notEqual(
          isRegistered,
          isListedWithoutSubscribers,
          `Event "${name}" must be either registered with a subscriber or listed in EVENTS_WITHOUT_SUBSCRIBERS`,
        );
      }

      const definedSet = new Set(definedNames);
      for (const name of EVENTS_WITHOUT_SUBSCRIBERS) {
        assert.ok(
          definedSet.has(name),
          `EVENTS_WITHOUT_SUBSCRIBERS entry "${name}" does not match any defined event`,
        );
      }
    },
  );
});
