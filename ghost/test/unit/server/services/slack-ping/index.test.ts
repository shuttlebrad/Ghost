import assert from 'node:assert/strict';
import type { EventEmitter } from 'node:events';
import sinon from 'sinon';
import { EventBus } from '#support/events';
import { PostPublishedEvent } from '../../../../../core/server/models/events/post-events';
import type { SlackPingService as SlackPingServiceType } from '../../../../../core/server/services/slack-ping/slack-ping-service';

const ROOT_PATH = require.resolve('../../../../../core/server/services/slack-ping/index.ts');
const {
  SlackPingService,
}: typeof import('../../../../../core/server/services/slack-ping/slack-ping-service') = require('../../../../../core/server/services/slack-ping/slack-ping-service');
const events: EventEmitter = require('../../../../../core/server/lib/common/events');
const settingsCache = require('../../../../../core/shared/settings-cache');
const logging = require('@tryghost/logging');
const { createLoggingFake } = require('../../../../utils/logging-utils');
const { blogIcon } = require('../../../../../core/server/lib/image');
const urlService = require('../../../../../core/server/services/url');
const urlUtils = require('../../../../../core/shared/url-utils').default;
const requestExternal = require('../../../../../core/server/lib/request-external');
const { IncorrectUsageError, InternalServerError } = require('@tryghost/errors');

const postModel = {
  get: () => undefined,
  previous: () => undefined,
  toJSON: () => ({ id: 'post-id', slug: 'a-post', title: 'A post', html: '<p>Hello.</p>' }),
  related: () => ({ toJSON: () => [] }),
};

function registerSlackOnBus(service: SlackPingServiceType, logger = createLoggingFake()) {
  const bus = new EventBus({
    logger,
    afterCommit: (_tx, fn) => fn(),
    testHelpers: true,
  });
  bus.register(PostPublishedEvent, {
    afterCommit: [(event) => service.handlePostEvent(event)],
  });
  return bus;
}

describe('Slack ping root', function () {
  let root: typeof import('../../../../../core/server/services/slack-ping').default;
  let originalRoot: NodeJS.Module | undefined;
  let originalListeners: Map<string, ReturnType<EventEmitter['rawListeners']>>;
  let sandbox: sinon.SinonSandbox;

  beforeEach(function () {
    sandbox = sinon.createSandbox();
    originalRoot = require.cache[ROOT_PATH];
    originalListeners = new Map([['slack.test', events.rawListeners('slack.test')]]);
    events.removeAllListeners('slack.test');
    delete require.cache[ROOT_PATH];
    root = require(ROOT_PATH).default;
  });

  afterEach(function () {
    sandbox.restore();
    for (const [name, listeners] of originalListeners) {
      events.removeAllListeners(name);
      for (const listener of listeners) {
        events.on(name, listener as (...args: unknown[]) => void);
      }
    }
    if (originalRoot) {
      require.cache[ROOT_PATH] = originalRoot;
    } else {
      delete require.cache[ROOT_PATH];
    }
  });

  it('wires the shared dependencies once and exposes the instance only after initialization', async function () {
    assert.throws(() => root.service, IncorrectUsageError);
    assert.deepEqual(events.listeners('slack.test'), []);

    const initializing = root.init();
    assert.equal(root.init(), initializing);
    assert.throws(() => root.service, IncorrectUsageError);
    await initializing;
    const service = root.service;

    assert.ok(service instanceof SlackPingService);
    for (const [name, dependency] of Object.entries({
      blogIcon,
      events,
      logging,
      request: requestExternal,
      settingsCache,
      urlService,
      urlUtils,
    })) {
      assert.equal(service[name as keyof SlackPingServiceType], dependency, name);
    }
    assert.deepEqual(events.listeners('slack.test'), [service.testListener]);

    await root.init();
    assert.equal(root.service, service);
    assert.deepEqual(events.listeners('slack.test'), [service.testListener]);
  });

  it('dispatches each real event once without waiting for transport and reads changed settings on the retained instance', async function () {
    await root.init();
    const service = root.service;
    const bus = registerSlackOnBus(service);
    const settings: Record<string, string> = {
      slack_url: 'https://hooks.slack.com/services/first',
      slack_username: 'First sender',
      title: 'First title',
    };
    sandbox.stub(settingsCache, 'get').callsFake((key: unknown) => settings[key as string]);
    sandbox.stub(blogIcon, 'getIconUrl').returns('https://example.com/icon.png');
    sandbox.stub(urlService, 'getUrlForResource').returns('https://example.com/a-post/');
    sandbox.stub(urlUtils, 'urlFor').returns(null);
    let release!: (value: unknown) => void;
    const response = new Promise((resolve) => {
      release = resolve;
    });
    const request = sandbox.stub(service, 'request').returns(response);
    const ping = sandbox.spy(service, 'ping');
    let settled = false;

    try {
      bus.emit(PostPublishedEvent, { model: postModel, options: {} });
      sinon.assert.calledOnce(request);
      void ping.firstCall.returnValue!.then(
        () => {
          settled = true;
        },
        () => {
          settled = true;
        },
      );
      assert.equal(request.firstCall.args[0], settings.slack_url);
      const firstBody = JSON.parse(request.firstCall.args[1].body as string);
      assert.equal(firstBody.username, 'First sender');
      assert.equal(firstBody.text, 'Notification from *First title* :ghost:');

      settings.slack_url = 'https://hooks.slack.com/services/second';
      settings.slack_username = 'Second sender';
      await root.init();
      assert.equal(root.service, service);
      assert.equal(events.emit('slack.test'), true);
      sinon.assert.calledTwice(request);
      sinon.assert.calledTwice(ping);
      assert.equal(request.secondCall.args[0], settings.slack_url);
      const secondBody = JSON.parse(request.secondCall.args[1].body as string);
      assert.equal(secondBody.username, 'Second sender');
      assert.equal(
        secondBody.text,
        'Heya! This is a test notification from your Ghost blog :smile:. Seems to work fine!',
      );
      await Promise.resolve();
      assert.equal(settled, false);

      bus.emit(PostPublishedEvent, { model: postModel, options: { importing: true } });
      sinon.assert.calledTwice(ping);
      settings.slack_url = '';
      events.emit('slack.test');
      sinon.assert.calledThrice(ping);
      assert.equal(ping.thirdCall.returnValue, undefined);
      sinon.assert.calledTwice(request);
    } finally {
      release({ statusCode: 200 });
      await Promise.allSettled(ping.returnValues);
    }
    assert.equal(settled, true);
  });

  it('catches and logs a synchronous transport throw through post.published dispatch', async function () {
    await root.init();
    const service = root.service;
    const busLogger = createLoggingFake();
    const bus = registerSlackOnBus(service, busLogger);
    sandbox
      .stub(settingsCache, 'get')
      .withArgs('slack_url')
      .returns('https://hooks.slack.com/services/failure');
    sandbox.stub(blogIcon, 'getIconUrl').returns('https://example.com/icon.png');
    sandbox.stub(urlService, 'getUrlForResource').returns('https://example.com/a-post/');
    sandbox.stub(urlUtils, 'urlFor').returns(null);
    const failure = new Error('Transport threw synchronously');
    const request = sandbox.stub(service, 'request').throws(failure);
    const ping = sandbox.spy(service, 'ping');

    try {
      assert.doesNotThrow(() => bus.emit(PostPublishedEvent, { model: postModel, options: {} }));
      sinon.assert.calledOnce(request);
      sinon.assert.calledOnce(busLogger.error);
    } finally {
      await Promise.allSettled(ping.returnValues);
    }
  });

  it('propagates a synchronous transport throw through slack.test dispatch', async function () {
    await root.init();
    const service = root.service;
    sandbox
      .stub(settingsCache, 'get')
      .withArgs('slack_url')
      .returns('https://hooks.slack.com/services/failure');
    sandbox.stub(blogIcon, 'getIconUrl').returns('https://example.com/icon.png');
    sandbox.stub(urlService, 'getUrlForResource').returns('https://example.com/a-post/');
    sandbox.stub(urlUtils, 'urlFor').returns(null);
    const failure = new Error('Transport threw synchronously');
    const request = sandbox.stub(service, 'request').throws(failure);
    const log = sandbox.stub(logging, 'error');
    const ping = sandbox.spy(service, 'ping');

    try {
      assert.throws(
        () => events.emit('slack.test'),
        (error) => error === failure,
      );
      sinon.assert.calledOnce(request);
      sinon.assert.notCalled(log);
    } finally {
      await Promise.allSettled(ping.returnValues);
    }
  });

  it('logs a wrapped asynchronous request failure and fulfills both event pings', async function () {
    await root.init();
    const service = root.service;
    const bus = registerSlackOnBus(service);
    sandbox
      .stub(settingsCache, 'get')
      .withArgs('slack_url')
      .returns('https://hooks.slack.com/services/failure');
    sandbox.stub(blogIcon, 'getIconUrl').returns('https://example.com/icon.png');
    sandbox.stub(urlService, 'getUrlForResource').returns('https://example.com/a-post/');
    sandbox.stub(urlUtils, 'urlFor').returns(null);
    const failure = Object.assign(new Error('Slack unavailable'), { code: 'ECONNRESET' });
    const request = sandbox.stub(service, 'request').rejects(failure);
    const log = sandbox.stub(logging, 'error');
    const ping = sandbox.spy(service, 'ping');

    try {
      bus.emit(PostPublishedEvent, { model: postModel, options: {} });
      assert.equal(events.emit('slack.test'), true);
      assert.deepEqual(await Promise.all(ping.returnValues), [undefined, undefined]);
      sinon.assert.calledTwice(request);
      sinon.assert.calledTwice(log);
      for (const call of log.getCalls()) {
        const [error] = call.args;
        assert.ok(error instanceof InternalServerError);
        assert.equal(
          error.context,
          'The slack service was unable to send a ping request, your site will continue to function.',
        );
        assert.equal(
          error.help,
          'If you get this error repeatedly, please seek help on https://docs.ghost.org/.',
        );
        assert.equal(error.code, 'ECONNRESET');
        assert.match(error.stack, /Slack unavailable/);
      }
    } finally {
      await Promise.allSettled(ping.returnValues);
    }
  });

  it('stops listening on stop and delivers to the same instance once after the next init', async function () {
    const unrelated = () => {};
    events.on('slack.test', unrelated);
    await root.init();
    const service = root.service;
    const bus = registerSlackOnBus(service);
    const ping = sandbox.stub(service, 'ping');

    await root.stop();
    assert.deepEqual(events.listeners('slack.test'), [unrelated]);
    bus.emit(PostPublishedEvent, { model: postModel, options: {} });
    events.emit('slack.test');
    sinon.assert.notCalled(ping);
    assert.equal(root.service, service);

    await root.init();
    assert.equal(root.service, service);
    assert.deepEqual(events.listeners('slack.test'), [unrelated, service.testListener]);
    bus.emit(PostPublishedEvent, { model: postModel, options: {} });
    events.emit('slack.test');
    sinon.assert.calledTwice(ping);
  });

  it('removes its slack.test subscription when registration fails and allows an explicit retry', async function () {
    const unrelated = () => {};
    events.on('slack.test', unrelated);
    const failure = new Error('Cannot subscribe slack.test');
    const originalOn = events.on.bind(events);
    const on = sandbox.stub(events, 'on').callsFake((name, listener) => {
      originalOn(name, listener);
      if (name === 'slack.test') {
        throw failure;
      }
      return events;
    });

    const initializing = root.init();
    assert.equal(root.init(), initializing);
    await assert.rejects(initializing, (error) => error === failure);
    assert.throws(() => root.service, IncorrectUsageError);
    assert.deepEqual(events.listeners('slack.test'), [unrelated]);

    on.restore();
    await root.init();
    const service = root.service;
    assert.ok(service instanceof SlackPingService);
    assert.deepEqual(events.listeners('slack.test'), [unrelated, service.testListener]);
    await root.init();
    assert.equal(root.service, service);

    const bus = registerSlackOnBus(service);
    const ping = sandbox.stub(service, 'ping');
    bus.emit(PostPublishedEvent, { model: postModel, options: {} });
    events.emit('slack.test');
    sinon.assert.calledTwice(ping);
  });
});
