import assert from 'node:assert/strict';
import sinon from 'sinon';

const EVENT_BUS_PATH = require.resolve('../../../../../core/shared/event-bus');
const MILESTONES_PATH = require.resolve('../../../../../core/server/services/milestones');
const SLACK_NOTIFICATIONS_PATH =
  require.resolve('../../../../../core/server/services/milestones/slack-notifications');

describe('Milestones Service', function () {
  let previousEventBusModule: NodeJS.Module | undefined;
  let milestonesService: { api: unknown; init(): Promise<void>; initAndRun(): Promise<unknown> };
  let slackNotifications: { init(): void };

  beforeEach(function () {
    previousEventBusModule = require.cache[EVENT_BUS_PATH];
    delete require.cache[EVENT_BUS_PATH];
    require(EVENT_BUS_PATH).init({
      logger: { error: () => {}, warn: () => {} },
      afterCommit: (_tx: unknown, fn: () => unknown) => fn(),
    });
    milestonesService = require(MILESTONES_PATH);
    slackNotifications = require(SLACK_NOTIFICATIONS_PATH);
  });

  afterEach(function () {
    sinon.restore();
    milestonesService.api = null;
    delete require.cache[EVENT_BUS_PATH];
    if (previousEventBusModule) {
      require.cache[EVENT_BUS_PATH] = previousEventBusModule;
    }
  });

  it('Provides expected public API', function () {
    assert.ok(milestonesService.initAndRun);
  });

  it('starts Slack notifications once when first initialized', async function () {
    const slackInit = sinon.stub(slackNotifications, 'init');
    milestonesService.api = null;

    await milestonesService.init();
    await milestonesService.init();

    assert.ok(milestonesService.api);
    sinon.assert.calledOnce(slackInit);
  });
});
