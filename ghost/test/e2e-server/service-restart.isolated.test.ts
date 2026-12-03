import assert from 'node:assert/strict';
import sinon from 'sinon';
import {
  PostPublishedEditedEvent,
  PostPublishedEvent,
} from '../../core/server/models/events/post-events';
import type indexNowRoot from '../../core/server/services/indexnow-ping';
import type slackPingRoot from '../../core/server/services/slack-ping';
import { SlackTestEvent } from '../../core/shared/events/slack-test-event';

const { agentProvider } = require('../utils/e2e-framework');
const { getEventBus } = require('../utils/event-bus');
const indexnow: typeof indexNowRoot = require('../../core/server/services/indexnow-ping').default;
const slack: typeof slackPingRoot = require('../../core/server/services/slack-ping').default;

describe('Service roots across boots in one process', function () {
  afterEach(function () {
    sinon.restore();
  });

  it('stops with the server and starts the same instances on the next boot', async function () {
    const { ghostServer } = await agentProvider.getAgentsWithFrontend();
    const indexnowService = indexnow.service;
    const slackService = slack.service;
    const indexnowPing = sinon.stub(indexnowService, 'ping').resolves();
    const slackPing = sinon.stub(slackService, 'ping');

    const emitPostEventsAndMeasure = () => {
      indexnowPing.resetHistory();
      slackPing.resetHistory();
      const bus = getEventBus();
      const postModel = {
        get: (field: string) => (field === 'title' ? 'New title' : undefined),
        previous: (field: string) => (field === 'title' ? 'Old title' : undefined),
        toJSON: () => ({ id: 'post-id', slug: 'a-post', type: 'post' }),
        related: () => ({ toJSON: () => [] }),
      };
      bus.emit(PostPublishedEvent, { model: postModel, options: {} });
      bus.emit(PostPublishedEditedEvent, { model: postModel, options: {} });
      const indexnowCount = indexnowPing.callCount;
      const slackPostCount = slackPing.callCount;
      slackPing.resetHistory();
      bus.emit(SlackTestEvent, {});
      return {
        indexnow: indexnowCount,
        slackPost: slackPostCount,
        slackTest: slackPing.callCount,
      };
    };

    const started = { indexnow: 2, slackPost: 1, slackTest: 1 };
    assert.deepEqual(emitPostEventsAndMeasure(), started);

    await ghostServer.stop();
    assert.deepEqual(emitPostEventsAndMeasure(), { indexnow: 0, slackPost: 0, slackTest: 0 });
    assert.equal(indexnow.service, indexnowService);
    assert.equal(slack.service, slackService);

    // This boot has no server, so nothing stops these roots before the boot after it.
    await agentProvider.getAdminAPIAgent();
    assert.equal(indexnow.service, indexnowService);
    assert.equal(slack.service, slackService);
    assert.deepEqual(emitPostEventsAndMeasure(), started);

    await agentProvider.getAdminAPIAgent();
    assert.deepEqual(emitPostEventsAndMeasure(), started);
  });
});
