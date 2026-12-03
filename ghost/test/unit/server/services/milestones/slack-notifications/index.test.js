const { configUtils } = require('../../../../../utils/e2e-framework');
const assert = require('node:assert/strict');
const nock = require('nock');
const { EventBus } = require('#support/events');
const {
  registerInInitBackgroundServicesMilestones,
} = require('../../../../../../core/register-event-subscribers');
const {
  MilestoneCreatedEvent,
} = require('../../../../../../core/server/services/milestones/milestone-created-event');
const slackNotifications = require('../../../../../../core/server/services/milestones/slack-notifications');

describe('Slack Notifications Service', function () {
  let scope;

  beforeEach(function () {
    configUtils.set('hostSettings', {
      milestones: { enabled: true, url: 'https://testhooks.slack.com/', minThreshold: '100' },
    });

    scope = nock('https://testhooks.slack.com/').post('/').reply(200, { ok: true });
  });

  afterEach(async function () {
    nock.cleanAll();
    await configUtils.restore();
  });

  it('Can send a milestone created event', async function () {
    const eventBus = new EventBus({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    await slackNotifications.init();
    registerInInitBackgroundServicesMilestones({
      eventBus,
      milestoneSlackNotifications: slackNotifications.api,
    });

    eventBus.emit(MilestoneCreatedEvent, {
      milestone: {
        type: 'arr',
        currency: 'usd',
        name: 'arr-1000-usd',
        value: 1000,
        createdAt: new Date(),
        emailSentAt: new Date(),
      },
      meta: {
        currentValue: 1005,
      },
    });

    // Wait for the dispatched events (because this happens async)
    await eventBus.forTests().allSettled();

    assert.equal(scope.isDone(), true);
  });
});
