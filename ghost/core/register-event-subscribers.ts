import type { Knex } from 'knex';
import type { GhostEventBus } from './shared/event-bus';
import type { OnAppInstallationUpdated } from './server/services/app-installations/changes';
import type { OnGiftLinkUpdated } from './server/services/gift-links/changes';
import type { OnDefinitionUpdated } from './server/services/members-metafields/metafields/changes';
import type { OnSegmentUpdated } from './server/services/segments/changes';
import type { OnStripeCheckoutConfigUpdated } from './server/services/stripe-checkout-config/changes';
import {
  AppChangesApprovedEvent,
  AppInstalledEvent,
  AppUninstalledEvent,
} from './server/services/app-installations/events';
import {
  GiftLinkAddedEvent,
  GiftLinkResetEvent,
  GiftLinksRemovedEvent,
} from './server/services/gift-links/events';
import {
  MemberMetafieldDefinitionDeletedEvent,
  MemberMetafieldDefinitionEditedEvent,
  MemberMetafieldDefinitionsAddedEvent,
  MemberMetafieldDefinitionsReorderedEvent,
} from './server/services/members-metafields/events';
import { StripeCheckoutConfigSavedEvent } from './server/services/stripe-checkout-config/events';
import { StartAutomationsPollEvent } from './shared/events/start-automations-poll-event';
import {
  SendGiftDeliveryEvent,
  type SendGiftDeliveryEventPayload,
} from './shared/events/send-gift-delivery-event';
import { StartGiftDeliveryFlushEvent } from './shared/events/start-gift-delivery-flush-event';
import { StartGiftReminderFlushEvent } from './shared/events/start-gift-reminder-flush-event';
import {
  SegmentAddedEvent,
  SegmentDeletedEvent,
  SegmentEditedEvent,
} from './server/services/segments/events';
import {
  EmailSuppressedEvent,
  type EmailSuppressedEventPayload,
} from './shared/events/email-suppressed-event';
import {
  EmailBouncedEvent,
  type EmailBouncedEventPayload,
} from './shared/events/email-bounced-event';
import { EmailOpenedEvent, type EmailOpenedEventPayload } from './shared/events/email-opened-event';
import {
  SpamComplaintEvent,
  type SpamComplaintEventPayload,
} from './shared/events/spam-complaint-event';
import {
  RedirectEvent,
  type RedirectEventPayload,
} from './server/services/link-redirection/redirect-event';
import {
  OfferCodeChangeEvent,
  type OfferCodeChangeEventPayload,
} from './server/services/offers/domain/events/offer-code-change-event';
import {
  OfferCreatedEvent,
  type OfferCreatedEventPayload,
} from './server/services/offers/domain/events/offer-created-event';
import {
  TierCreatedEvent,
  type TierCreatedEventPayload,
} from './server/services/tiers/tier-created-event';
import {
  TierNameChangeEvent,
  type TierNameChangeEventPayload,
} from './server/services/tiers/tier-name-change-event';
import {
  TierPriceChangeEvent,
  type TierPriceChangeEventPayload,
} from './server/services/tiers/tier-price-change-event';
import {
  LabelAddedToMembersEvent,
  type LabelAddedToMembersEventPayload,
} from './shared/events/label-added-to-members-event';
import {
  MemberAddedEvent,
  MemberDeletedEvent,
  MemberEditedEvent,
} from './server/models/events/member-events';
import { TagAddedEvent, TagDeletedEvent, TagEditedEvent } from './server/models/events/tag-events';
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
} from './server/models/events/post-events';
import {
  forSettingKey,
  SettingsAddedEvent,
  SettingsDeletedEvent,
  SettingsEditedEvent,
  type ModelEventOptions,
  type SettingsAddedEventPayload,
  type SettingsDeletedEventPayload,
  type SettingsEditedEventPayload,
} from './server/models/events/settings-events';
import {
  MentionCreatedEvent,
  type MentionCreatedEventPayload,
} from './server/services/mentions/mention-created-event';
import {
  MilestoneCreatedEvent,
  type MilestoneCreatedEventPayload,
} from './server/services/milestones/milestone-created-event';
import {
  MemberCommentEvent,
  type MemberCommentEventPayload,
} from './shared/events/member-comment-event';
import {
  MemberLinkClickEvent,
  type MemberLinkClickEventPayload,
} from './shared/events/member-link-click-event';
import {
  MemberPageViewEvent,
  type MemberPageViewEventPayload,
} from './shared/events/member-page-view-event';
import {
  MemberCreatedEvent,
  type MemberCreatedEventPayload,
} from './shared/events/member-created-event';
import {
  SubscriptionActivatedEvent,
  type SubscriptionActivatedEventPayload,
} from './shared/events/subscription-activated-event';
import {
  SubscriptionCancelledEvent,
  type SubscriptionCancelledEventPayload,
} from './shared/events/subscription-cancelled-event';
import {
  RouteRegisteredEvent,
  type RouteRegisteredEventPayload,
} from './shared/events/route-registered-event';
import { RoutesResetEvent } from './shared/events/routes-reset-event';
import { SiteChangedEvent } from './shared/events/site-changed-event';
import { SlackTestEvent } from './shared/events/slack-test-event';

export interface SettingsCacheEventHandlers {
  handleSettingAdded(event: SettingsAddedEventPayload): void;
  handleSettingDeleted(event: SettingsDeletedEventPayload): void;
  handleSettingEdited(event: SettingsEditedEventPayload): void;
}

export interface RegisterInInitCoreSettingsDependencies {
  eventBus: GhostEventBus;
  settingsCache: SettingsCacheEventHandlers;
}

export interface I18nLocaleEventHandlers {
  handleLocaleEdited(event: SettingsEditedEventPayload): Promise<unknown> | void;
}

export interface ModelListenersEventHandlers {
  onTimezoneEdited(event: SettingsEditedEventPayload): Promise<unknown> | void;
  onNotificationsEdited(event: SettingsEditedEventPayload): Promise<unknown> | void;
}

export interface RegisterInInitCoreDependencies {
  eventBus: GhostEventBus;
  i18n: I18nLocaleEventHandlers;
  modelListeners: ModelListenersEventHandlers;
  recordAppInstallationChanges: OnAppInstallationUpdated;
  recordGiftLinkChanges: OnGiftLinkUpdated;
  recordMemberDefinitionChanges: OnDefinitionUpdated;
  recordStripeCheckoutConfigChanges: OnStripeCheckoutConfigUpdated;
}

export interface LinkRedirectRepositoryEventHandlers {
  handleSiteChanged(): void;
}

export interface RegisterInInitServicesForFrontendDependencies {
  eventBus: GhostEventBus;
  linkRedirectRepository: LinkRedirectRepositoryEventHandlers;
  offersModule: OffersEventHandlers;
}

export interface SitemapEventHandlers {
  handleSiteChanged(): void;
  handleRouteRegistered(event: RouteRegisteredEventPayload): void;
  handleRoutesReset(): void;
}

export interface RegisterInInitExpressAppsDependencies {
  eventBus: GhostEventBus;
  sitemap: SitemapEventHandlers;
}

export interface BridgeEventHandlers {
  handleLocaleEdited(event: SettingsEditedEventPayload): Promise<unknown> | void;
  handleLabsEdited(): Promise<unknown> | void;
  handleTimezoneEdited(event: SettingsEditedEventPayload): Promise<unknown> | void;
}

export interface RegisterInInitDynamicRoutingDependencies {
  eventBus: GhostEventBus;
  bridge: BridgeEventHandlers;
}

export interface AutomationsEventHandlers {
  handleAutomationsPoll(): Promise<void> | void;
  handleLabelAdded(event: LabelAddedToMembersEventPayload): Promise<void>;
  handleWelcomeEmailAutomationPoll(): Promise<void> | void;
}

export interface GiftEventHandlers {
  handleDeliveryFlush(): Promise<void>;
  handleReminderFlush(): Promise<void>;
  handleSendGiftDelivery(event: SendGiftDeliveryEventPayload): Promise<void>;
  handleSubscriptionActivated(event: SubscriptionActivatedEventPayload): Promise<void>;
}

export interface EmailSuppressionListEventHandlers {
  handleEmailBounced(event: EmailBouncedEventPayload): Promise<void>;
  handleSpamComplaint(event: SpamComplaintEventPayload): Promise<void>;
}

export interface LastSeenAtUpdaterEventHandlers {
  handleEmailOpened(event: EmailOpenedEventPayload): Promise<void>;
  handleMemberComment(event: MemberCommentEventPayload): Promise<void>;
  handleMemberLinkClick(event: MemberLinkClickEventPayload): Promise<void>;
  handleMemberPageView(event: MemberPageViewEventPayload): Promise<void>;
  shouldUpdateForClickTracking(): boolean;
}

export interface MembersApiEventHandlers {
  handleEmailSuppressed(
    event: EmailSuppressedEventPayload,
    options?: { transacting?: Knex.Transaction },
  ): Promise<void>;
}

export interface LinkClickTrackingEventHandlers {
  handleRedirect(event: RedirectEventPayload): Promise<void>;
}

export interface OffersEventHandlers {
  handleOfferCodeChange(event: OfferCodeChangeEventPayload): void;
  handleOfferCreated(event: OfferCreatedEventPayload): void;
}

export interface PaymentsEventHandlers {
  handleOfferCreated(event: OfferCreatedEventPayload): Promise<void>;
  handleTierCreated(event: TierCreatedEventPayload): Promise<void>;
  handleTierNameChange(event: TierNameChangeEventPayload): Promise<void>;
  handleTierPriceChange(event: TierPriceChangeEventPayload): Promise<void>;
}

export interface StaffEventHandlers {
  handleMemberCreated(event: MemberCreatedEventPayload): Promise<void>;
  handleMilestoneCreated(event: MilestoneCreatedEventPayload): Promise<void>;
  handleSubscriptionActivated(event: SubscriptionActivatedEventPayload): Promise<void>;
  handleSubscriptionCancelled(event: SubscriptionCancelledEventPayload): Promise<void>;
}

export interface VerificationTriggerEventHandlers {
  isVerified(): boolean;
  handleMemberCreated(event: MemberCreatedEventPayload): Promise<void>;
}

export interface StripeSettingEventHandlers {
  handleStripeSettingEdited(): Promise<unknown> | void;
}

export interface EmailServiceLocaleEventHandlers {
  handleLocaleEdited(event: SettingsEditedEventPayload): Promise<unknown> | void;
}

export interface MemberWelcomeEmailLocaleEventHandlers {
  handleLocaleEdited(event: SettingsEditedEventPayload): Promise<unknown> | void;
}

export interface MentionsSendingEventHandlers {
  handlePostEvent(event: PostEventPayload): Promise<void> | void;
}

export interface IndexNowEventHandlers {
  handlePostEvent(event: PostEventPayload): Promise<void> | void;
}

export interface SlackEventHandlers {
  handlePostEvent(event: PostEventPayload): Promise<void> | void;
  handleTestEvent(): Promise<void> | void;
}

export interface WebhooksEventHandlers {
  handleEvent(
    eventName: string,
    event?: { model?: unknown; options?: ModelEventOptions },
  ): Promise<void> | void;
}

export interface PublicCacheEventHandlers {
  handleSiteChanged(): void;
}

export interface PostSchedulingEventHandlers {
  handleScheduled(resource: 'post' | 'page', event: PostEventPayload): Promise<void> | void;
  handleRescheduled(resource: 'post' | 'page', event: PostEventPayload): Promise<void> | void;
  handleUnscheduled(resource: 'post' | 'page', event: PostEventPayload): Promise<void> | void;
}

export interface RecommendationsEventHandlers {
  handleMentionCreated(event: MentionCreatedEventPayload): Promise<void>;
}

export interface RegisterInInitServicesDependencies {
  eventBus: GhostEventBus;
  automationsService: AutomationsEventHandlers;
  emailSuppressionList: EmailSuppressionListEventHandlers;
  giftService: GiftEventHandlers;
  lastSeenAtUpdater: LastSeenAtUpdaterEventHandlers;
  membersApi: MembersApiEventHandlers;
  recordSegmentChanges: OnSegmentUpdated;
  linkClickTracking: LinkClickTrackingEventHandlers;
  paymentsService: PaymentsEventHandlers;
  recommendations: RecommendationsEventHandlers;
  staffService: StaffEventHandlers;
  verificationTrigger: VerificationTriggerEventHandlers;
  stripe: StripeSettingEventHandlers;
  emailService: EmailServiceLocaleEventHandlers;
  memberWelcomeEmails: MemberWelcomeEmailLocaleEventHandlers;
  mentionsSendingService: MentionsSendingEventHandlers;
  indexnow: IndexNowEventHandlers;
  slack: SlackEventHandlers;
  postScheduling: PostSchedulingEventHandlers;
  tagsPublic: PublicCacheEventHandlers;
  postsPublic: PublicCacheEventHandlers;
  webhooks: WebhooksEventHandlers;
}

export interface ActivityPubEventHandlers {
  configureActivityPub(): Promise<unknown> | void;
}

export interface MilestoneSlackNotificationsEventHandlers {
  handleMilestoneCreated(event: MilestoneCreatedEventPayload): Promise<void>;
}

export interface RegisterInInitBackgroundServicesDependencies {
  eventBus: GhostEventBus;
  activitypub: ActivityPubEventHandlers;
}

export interface RegisterInInitBackgroundServicesMilestonesDependencies {
  eventBus: GhostEventBus;
  milestoneSlackNotifications?: MilestoneSlackNotificationsEventHandlers | null;
}

const STRIPE_SETTING_KEYS = [
  'stripe_publishable_key',
  'stripe_secret_key',
  'stripe_connect_publishable_key',
  'stripe_connect_secret_key',
] as const;

const ACTIVITYPUB_SETTING_KEYS = ['labs', 'social_web', 'is_private'] as const;

/**
 * Registers typed settings cache subscribers right after `settings.init()`.
 *
 * Called in `initCore` immediately after `settings.init()` so `syncEmailSettings`
 * and `signingKeys.init()` keep updating the cache synchronously on commit, and
 * before any later `SettingsEditedEvent` subscriber runs.
 */
export function registerInInitCoreSettings({
  eventBus,
  settingsCache,
}: RegisterInInitCoreSettingsDependencies): void {
  // CacheManager relies on synchronous no-transacting dispatch so cache reads
  // right after Settings writes see the new value; passing transacting from
  // the producer would defer this to a microtask and break callers silently.
  eventBus.register(SettingsAddedEvent, {
    afterCommit: [(event) => settingsCache.handleSettingAdded(event)],
  });
  eventBus.register(SettingsDeletedEvent, {
    afterCommit: [(event) => settingsCache.handleSettingDeleted(event)],
  });
  eventBus.register(SettingsEditedEvent, {
    afterCommit: [(event) => settingsCache.handleSettingEdited(event)],
  });
}

/**
 * Registers typed event subscribers for core modules initialized in `initCore`.
 */
export function registerInInitCore({
  eventBus,
  i18n,
  modelListeners,
  recordAppInstallationChanges,
  recordGiftLinkChanges,
  recordMemberDefinitionChanges,
  recordStripeCheckoutConfigChanges,
}: RegisterInInitCoreDependencies): void {
  eventBus.register(SettingsEditedEvent, {
    afterCommit: [
      forSettingKey('locale', (event) => i18n.handleLocaleEdited(event)),
      forSettingKey('timezone', (event) => modelListeners.onTimezoneEdited(event)),
      forSettingKey('notifications', (event) => modelListeners.onNotificationsEdited(event)),
    ],
  });

  const recordAppInstallationHistory = (
    trx: Parameters<OnAppInstallationUpdated>[0],
    context: Parameters<OnAppInstallationUpdated>[1] | undefined,
    change: Parameters<OnAppInstallationUpdated>[2],
  ) => recordAppInstallationChanges(trx, context ?? { actor: null }, change);
  for (const appInstallationEvent of [
    AppInstalledEvent,
    AppChangesApprovedEvent,
    AppUninstalledEvent,
  ]) {
    eventBus.register(appInstallationEvent, {
      inTransaction: [recordAppInstallationHistory],
    });
  }

  const recordGiftLinkHistory = (
    trx: Parameters<OnGiftLinkUpdated>[0],
    context: Parameters<OnGiftLinkUpdated>[1] | undefined,
    change: Parameters<OnGiftLinkUpdated>[2],
  ) => recordGiftLinkChanges(trx, context ?? { actor: null }, change);
  for (const giftLinkEvent of [GiftLinkAddedEvent, GiftLinkResetEvent, GiftLinksRemovedEvent]) {
    eventBus.register(giftLinkEvent, {
      inTransaction: [recordGiftLinkHistory],
    });
  }

  const recordMemberDefinitionHistory = (
    trx: Parameters<OnDefinitionUpdated>[0],
    context: Parameters<OnDefinitionUpdated>[1] | undefined,
    change: Parameters<OnDefinitionUpdated>[2],
  ) => recordMemberDefinitionChanges(trx, context ?? { actor: null }, change);
  for (const memberDefinitionEvent of [
    MemberMetafieldDefinitionsAddedEvent,
    MemberMetafieldDefinitionEditedEvent,
    MemberMetafieldDefinitionDeletedEvent,
    MemberMetafieldDefinitionsReorderedEvent,
  ]) {
    eventBus.register(memberDefinitionEvent, {
      inTransaction: [recordMemberDefinitionHistory],
    });
  }

  const recordStripeCheckoutConfigHistory = (
    trx: Parameters<OnStripeCheckoutConfigUpdated>[0],
    context: Parameters<OnStripeCheckoutConfigUpdated>[1] | undefined,
    change: Parameters<OnStripeCheckoutConfigUpdated>[2],
  ) => recordStripeCheckoutConfigChanges(trx, context ?? { actor: null }, change);
  eventBus.register(StripeCheckoutConfigSavedEvent, {
    inTransaction: [recordStripeCheckoutConfigHistory],
  });
}

/**
 * Registers typed event subscribers for services initialized in `initServicesForFrontend`.
 */
export function registerInInitServicesForFrontend({
  eventBus,
  linkRedirectRepository,
  offersModule,
}: RegisterInInitServicesForFrontendDependencies): void {
  eventBus.register(OfferCodeChangeEvent, {
    afterCommit: [(event) => offersModule.handleOfferCodeChange(event)],
  });
  eventBus.register(OfferCreatedEvent, {
    afterCommit: [(event) => offersModule.handleOfferCreated(event)],
  });
  eventBus.register(SiteChangedEvent, {
    afterCommit: [() => linkRedirectRepository.handleSiteChanged()],
  });
}

/**
 * Registers typed event subscribers for the frontend app mounted in `initExpressApps`.
 */
export function registerInInitExpressApps({
  eventBus,
  sitemap,
}: RegisterInInitExpressAppsDependencies): void {
  // Sitemap handlers rely on synchronous no-transacting dispatch during
  // boot/routing updates; passing transacting from a producer would defer
  // registration to a microtask and break callers silently.
  eventBus.register(SiteChangedEvent, {
    afterCommit: [() => sitemap.handleSiteChanged()],
  });
  eventBus.register(RouteRegisteredEvent, {
    afterCommit: [(event) => sitemap.handleRouteRegistered(event)],
  });
  eventBus.register(RoutesResetEvent, {
    afterCommit: [() => sitemap.handleRoutesReset()],
  });
}

/**
 * Registers typed event subscribers for the frontend bridge initialized in `initDynamicRouting`.
 */
export function registerInInitDynamicRouting({
  eventBus,
  bridge,
}: RegisterInInitDynamicRoutingDependencies): void {
  eventBus.register(SettingsEditedEvent, {
    afterCommit: [
      forSettingKey('locale', (event) => bridge.handleLocaleEdited(event)),
      forSettingKey('labs', () => bridge.handleLabsEdited()),
      forSettingKey('timezone', (event) => bridge.handleTimezoneEdited(event)),
    ],
  });
}

/**
 * Registers typed event subscribers for services initialized in `initServices`.
 *
 * `boot.js` calls this at the end of `initServices`, after every service's `init()`
 * has finished. Because legacy listeners registered inside their owning service's
 * `init()`, a subscriber wired here misses any event emitted during `initServices`
 * before this call. None of `email.suppressed`, `member.commented`, `member.created`,
 * `mention.created`, `milestone.created` (Staff notifications; milestones initialize in `initBackgroundServices`),
 * `segment.*`, `stripe_*key` edits, `locale` edits, `member.*` events, `tag.*` events,
 * or `site.changed` are emitted during `initServices`.
 */
export function registerInInitServices({
  eventBus,
  automationsService,
  emailSuppressionList,
  giftService,
  lastSeenAtUpdater,
  membersApi,
  recordSegmentChanges,
  linkClickTracking,
  paymentsService,
  recommendations,
  staffService,
  verificationTrigger,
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
}: RegisterInInitServicesDependencies): void {
  eventBus.register(EmailSuppressedEvent, {
    inTransaction: [
      (trx, _context, event) => membersApi.handleEmailSuppressed(event, { transacting: trx }),
    ],
  });

  eventBus.register(EmailBouncedEvent, {
    afterCommit: [(event) => emailSuppressionList.handleEmailBounced(event)],
  });
  eventBus.register(EmailOpenedEvent, {
    afterCommit: [(event) => lastSeenAtUpdater.handleEmailOpened(event)],
  });
  eventBus.register(SpamComplaintEvent, {
    afterCommit: [(event) => emailSuppressionList.handleSpamComplaint(event)],
  });
  eventBus.register(LabelAddedToMembersEvent, {
    afterCommit: [(event) => automationsService.handleLabelAdded(event)],
  });
  eventBus.register(MemberCommentEvent, {
    afterCommit: [(event) => lastSeenAtUpdater.handleMemberComment(event)],
  });

  const recordSegmentHistory = (
    trx: Parameters<OnSegmentUpdated>[0],
    context: Parameters<OnSegmentUpdated>[1] | undefined,
    change: Parameters<OnSegmentUpdated>[2],
  ) => recordSegmentChanges(trx, context ?? { actor: null }, change);
  for (const segmentEvent of [SegmentAddedEvent, SegmentEditedEvent, SegmentDeletedEvent]) {
    eventBus.register(segmentEvent, {
      inTransaction: [recordSegmentHistory],
    });
  }

  eventBus.register(MentionCreatedEvent, {
    afterCommit: [(event) => recommendations.handleMentionCreated(event)],
  });
  eventBus.register(StartAutomationsPollEvent, {
    afterCommit: [
      () => automationsService.handleAutomationsPoll(),
      () => automationsService.handleWelcomeEmailAutomationPoll(),
    ],
  });
  eventBus.register(StartGiftReminderFlushEvent, {
    afterCommit: [() => giftService.handleReminderFlush()],
  });
  eventBus.register(StartGiftDeliveryFlushEvent, {
    afterCommit: [() => giftService.handleDeliveryFlush()],
  });
  eventBus.register(SendGiftDeliveryEvent, {
    afterCommit: [(event) => giftService.handleSendGiftDelivery(event)],
  });
  eventBus.register(MilestoneCreatedEvent, {
    afterCommit: [(event) => staffService.handleMilestoneCreated(event)],
  });
  if (lastSeenAtUpdater.shouldUpdateForClickTracking()) {
    eventBus.register(MemberLinkClickEvent, {
      afterCommit: [(event) => lastSeenAtUpdater.handleMemberLinkClick(event)],
    });
  }
  eventBus.register(MemberPageViewEvent, {
    afterCommit: [(event) => lastSeenAtUpdater.handleMemberPageView(event)],
  });
  eventBus.register(RedirectEvent, {
    afterCommit: [(event) => linkClickTracking.handleRedirect(event)],
  });
  eventBus.register(OfferCreatedEvent, {
    afterCommit: [(event) => paymentsService.handleOfferCreated(event)],
  });
  eventBus.register(TierCreatedEvent, {
    afterCommit: [(event) => paymentsService.handleTierCreated(event)],
  });
  eventBus.register(TierNameChangeEvent, {
    afterCommit: [(event) => paymentsService.handleTierNameChange(event)],
  });
  eventBus.register(TierPriceChangeEvent, {
    afterCommit: [(event) => paymentsService.handleTierPriceChange(event)],
  });
  const memberCreatedHandlers: Array<(event: MemberCreatedEventPayload) => Promise<void>> = [
    (event) => staffService.handleMemberCreated(event),
  ];
  if (!verificationTrigger.isVerified()) {
    memberCreatedHandlers.push((event) => verificationTrigger.handleMemberCreated(event));
  }
  eventBus.register(MemberCreatedEvent, {
    afterCommit: memberCreatedHandlers,
  });
  eventBus.register(SubscriptionActivatedEvent, {
    afterCommit: [
      (event) => giftService.handleSubscriptionActivated(event),
      (event) => staffService.handleSubscriptionActivated(event),
    ],
  });
  eventBus.register(SubscriptionCancelledEvent, {
    afterCommit: [(event) => staffService.handleSubscriptionCancelled(event)],
  });
  eventBus.register(SettingsEditedEvent, {
    afterCommit: [
      forSettingKey(STRIPE_SETTING_KEYS, () => stripe.handleStripeSettingEdited()),
      forSettingKey('locale', (event) => emailService.handleLocaleEdited(event)),
      forSettingKey('locale', (event) => memberWelcomeEmails.handleLocaleEdited(event)),
    ],
  });
  eventBus.register(PostPublishedEvent, {
    afterCommit: [
      (event) => mentionsSendingService.handlePostEvent(event),
      (event) => webhooks.handleEvent(PostPublishedEvent.name, event),
      (event) => indexnow.handlePostEvent(event),
      (event) => slack.handlePostEvent(event),
    ],
  });
  eventBus.register(PostPublishedEditedEvent, {
    afterCommit: [
      (event) => mentionsSendingService.handlePostEvent(event),
      (event) => webhooks.handleEvent(PostPublishedEditedEvent.name, event),
      (event) => indexnow.handlePostEvent(event),
    ],
  });
  eventBus.register(PostUnpublishedEvent, {
    afterCommit: [
      (event) => mentionsSendingService.handlePostEvent(event),
      (event) => webhooks.handleEvent(PostUnpublishedEvent.name, event),
    ],
  });
  eventBus.register(PagePublishedEvent, {
    afterCommit: [
      (event) => mentionsSendingService.handlePostEvent(event),
      (event) => webhooks.handleEvent(PagePublishedEvent.name, event),
    ],
  });
  eventBus.register(PagePublishedEditedEvent, {
    afterCommit: [
      (event) => mentionsSendingService.handlePostEvent(event),
      (event) => webhooks.handleEvent(PagePublishedEditedEvent.name, event),
    ],
  });
  eventBus.register(PageUnpublishedEvent, {
    afterCommit: [
      (event) => mentionsSendingService.handlePostEvent(event),
      (event) => webhooks.handleEvent(PageUnpublishedEvent.name, event),
    ],
  });
  eventBus.register(PostScheduledEvent, {
    afterCommit: [
      (event) => postScheduling.handleScheduled('post', event),
      (event) => webhooks.handleEvent(PostScheduledEvent.name, event),
    ],
  });
  eventBus.register(PostRescheduledEvent, {
    afterCommit: [
      (event) => postScheduling.handleRescheduled('post', event),
      (event) => webhooks.handleEvent(PostRescheduledEvent.name, event),
    ],
  });
  eventBus.register(PostUnscheduledEvent, {
    afterCommit: [
      (event) => postScheduling.handleUnscheduled('post', event),
      (event) => webhooks.handleEvent(PostUnscheduledEvent.name, event),
    ],
  });
  eventBus.register(PageScheduledEvent, {
    afterCommit: [
      (event) => postScheduling.handleScheduled('page', event),
      (event) => webhooks.handleEvent(PageScheduledEvent.name, event),
    ],
  });
  eventBus.register(PageRescheduledEvent, {
    afterCommit: [
      (event) => postScheduling.handleRescheduled('page', event),
      (event) => webhooks.handleEvent(PageRescheduledEvent.name, event),
    ],
  });
  eventBus.register(PageUnscheduledEvent, {
    afterCommit: [
      (event) => postScheduling.handleUnscheduled('page', event),
      (event) => webhooks.handleEvent(PageUnscheduledEvent.name, event),
    ],
  });
  for (const webhookOnlyEvent of [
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
  ]) {
    eventBus.register(webhookOnlyEvent, {
      afterCommit: [(event) => webhooks.handleEvent(webhookOnlyEvent.name, event)],
    });
  }
  eventBus.register(SiteChangedEvent, {
    afterCommit: [
      () => tagsPublic.handleSiteChanged(),
      () => postsPublic.handleSiteChanged(),
      () => webhooks.handleEvent(SiteChangedEvent.name),
    ],
  });
  eventBus.register(SlackTestEvent, {
    afterCommit: [() => slack.handleTestEvent()],
  });
}

/**
 * Registers typed event subscribers for ActivityPub initialized in `initBackgroundServices`.
 *
 * `boot.js` calls this immediately after `activitypub.init()` so `SettingsEditedEvent`
 * updates for `labs`, `social_web`, and `is_private` are handled without missing edits
 * during the remaining background jobs setup.
 */
export function registerInInitBackgroundServices({
  eventBus,
  activitypub,
}: RegisterInInitBackgroundServicesDependencies): void {
  eventBus.register(SettingsEditedEvent, {
    afterCommit: [
      forSettingKey(ACTIVITYPUB_SETTING_KEYS, () => activitypub.configureActivityPub()),
    ],
  });
}

/**
 * Registers typed event subscribers for milestones initialized at the end of `initBackgroundServices`.
 *
 * `boot.js` calls this immediately after `milestonesService.initAndRun()` synchronously
 * initializes `milestones/slack-notifications` (and before the milestone timer runs).
 * `initBackgroundServices` returns early under `NODE_ENV=test*`, preserving the legacy
 * behavior where milestone Slack notifications do not subscribe during test boots.
 */
export function registerInInitBackgroundServicesMilestones({
  eventBus,
  milestoneSlackNotifications,
}: RegisterInInitBackgroundServicesMilestonesDependencies): void {
  if (milestoneSlackNotifications) {
    eventBus.register(MilestoneCreatedEvent, {
      afterCommit: [(event) => milestoneSlackNotifications.handleMilestoneCreated(event)],
    });
  }
}
