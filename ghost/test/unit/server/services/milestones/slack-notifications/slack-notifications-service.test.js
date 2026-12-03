const assert = require('node:assert/strict');
const sinon = require('sinon');
const SlackNotificationsService = require('../../../../../../core/server/services/milestones/slack-notifications/slack-notifications-service');
const ObjectId = require('bson-objectid').default;

describe('SlackNotificationsService', function () {
  describe('Constructor', function () {
    it("doesn't throw", function () {
      new SlackNotificationsService({});
    });
  });

  describe('Slack notifications service', function () {
    let service;
    let slackNotificationStub;
    let loggingSpy;

    const config = {
      isEnabled: true,
      webhookUrl: 'https://slack-webhook.example',
      minThreshold: 1000,
    };

    beforeEach(function () {
      slackNotificationStub = sinon.stub().resolves();
      loggingSpy = sinon.spy();
    });

    afterEach(function () {
      sinon.restore();
    });

    describe('handleMilestoneCreated', function () {
      it('handles milestone created event', async function () {
        service = new SlackNotificationsService({
          logging: {
            warn: () => {},
            error: loggingSpy,
          },
          siteUrl: 'https://ghost.example',
          config,
          slackNotifications: {
            notifyMilestoneReceived: slackNotificationStub,
          },
        });

        await service.handleMilestoneCreated({
          milestone: {
            id: new ObjectId().toHexString(),
            type: 'arr',
            value: 10000,
            currency: 'usd',
            createdAt: new Date(),
            emailSentAt: new Date(),
          },
          meta: {
            currentValue: 13980,
          },
        });

        assert(loggingSpy.callCount === 0);
        sinon.assert.calledOnce(slackNotificationStub);
      });

      it('does not send notification when milestones is disabled in hostSettings', async function () {
        service = new SlackNotificationsService({
          logging: {
            warn: () => {},
            error: loggingSpy,
          },
          siteUrl: 'https://ghost.example',
          config: {
            isEnabled: false,
            webhookUrl: 'https://slack-webhook.example',
          },
          slackNotifications: {
            notifyMilestoneReceived: slackNotificationStub,
          },
        });

        await service.handleMilestoneCreated({ milestone: {} });

        assert(loggingSpy.callCount === 0);
        assert(slackNotificationStub.callCount === 0);
      });

      it('does not send notification when milestone value below notification threshold', async function () {
        service = new SlackNotificationsService({
          logging: {
            warn: () => {},
            error: loggingSpy,
          },
          siteUrl: 'https://ghost.example',
          config: {
            isEnabled: false,
            webhookUrl: 'https://slack-webhook.example',
          },
          slackNotifications: {
            notifyMilestoneReceived: slackNotificationStub,
          },
        });

        await service.handleMilestoneCreated({
          milestone: {
            id: new ObjectId().toHexString(),
            type: 'arr',
            value: 1000,
            currency: 'usd',
            createdAt: new Date(),
            emailSentAt: new Date(),
          },
          meta: {
            currentValue: 1398,
          },
        });

        assert(loggingSpy.callCount === 0);
        assert(slackNotificationStub.callCount === 0);
      });

      it('does not send notification when no url in hostSettings provided', async function () {
        service = new SlackNotificationsService({
          logging: {
            warn: () => {},
            error: loggingSpy,
          },
          siteUrl: 'https://ghost.example',
          config: {
            isEnabled: true,
            webhookUrl: null,
          },
          slackNotifications: {
            notifyMilestoneReceived: slackNotificationStub,
          },
        });

        await service.handleMilestoneCreated({ milestone: {} });

        assert(loggingSpy.callCount === 0);
        assert(slackNotificationStub.callCount === 0);
      });

      it('logs error when event handling fails', async function () {
        service = new SlackNotificationsService({
          logging: {
            warn: () => {},
            error: loggingSpy,
          },
          siteUrl: 'https://ghost.example',
          config,
          slackNotifications: {
            async notifyMilestoneReceived() {
              throw new Error('test');
            },
          },
        });

        await service.handleMilestoneCreated({
          milestone: {
            type: 'members',
            name: 'members-10000',
            value: 10000,
            createdAt: new Date(),
          },
        });

        const loggingSpyCall = loggingSpy.getCall(0).args[0];
        sinon.assert.calledOnce(loggingSpy);
        assert(loggingSpyCall instanceof Error);
      });
    });
  });
});
