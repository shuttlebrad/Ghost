import assert from 'node:assert/strict';
import sinon from 'sinon';
import nock from 'nock';
import { EventBus } from '#support/events';
import {
  PostPublishedEditedEvent,
  PostPublishedEvent,
} from '../../../../../core/server/models/events/post-events';
import type indexNowRoot from '../../../../../core/server/services/indexnow-ping';
import type { IndexNowPingServiceDeps } from '../../../../../core/server/services/indexnow-ping/indexnow-ping-service';

const {
  IndexNowPingService,
} = require('../../../../../core/server/services/indexnow-ping/indexnow-ping-service');
const events = require('../../../../../core/server/lib/common/events');
const config: IndexNowPingServiceDeps['config'] = require('../../../../../core/shared/config');
const settingsCache: IndexNowPingServiceDeps['settingsCache'] = require('../../../../../core/shared/settings-cache');
const urlService: IndexNowPingServiceDeps['urlService'] = require('../../../../../core/server/services/url');
const logging: IndexNowPingServiceDeps['logging'] = require('@tryghost/logging');
const { createLoggingFake } = require('../../../../utils/logging-utils');

const { IncorrectUsageError } = require('@tryghost/errors');

const ROOT_PATH = require.resolve('../../../../../core/server/services/indexnow-ping');
const KEY = '0123456789abcdef0123456789abcdef';

function postModel() {
  return {
    get: (field: string) => (field === 'title' ? 'New title' : undefined),
    previous: (field: string) => (field === 'title' ? 'Old title' : undefined),
    toJSON: () => ({ id: 'post-id', slug: 'a-post', type: 'post' }),
    related: (relation: string) => ({
      toJSON: () => [{ slug: relation === 'authors' ? 'author' : 'tag' }],
    }),
  };
}

function registerIndexNowOnBus(
  service: (typeof indexNowRoot)['service'],
  logger = createLoggingFake(),
) {
  const bus = new EventBus({
    logger,
    afterCommit: (_tx, fn) => fn(),
    testHelpers: true,
  });
  for (const eventDef of [PostPublishedEvent, PostPublishedEditedEvent]) {
    bus.register(eventDef, {
      afterCommit: [(event) => service.handlePostEvent(event)],
    });
  }
  return bus;
}

describe('IndexNow service root', function () {
  let originalModule: NodeJS.Module | undefined;
  let root: typeof indexNowRoot | undefined;
  let sandbox: sinon.SinonSandbox;
  let getConfig: sinon.SinonStub<[string], unknown>;
  let getSetting: sinon.SinonStub<[string], unknown>;
  let privacyDisabled: sinon.SinonStub<[string], boolean>;
  let resolveUrl: sinon.SinonStubbedFunction<
    IndexNowPingServiceDeps['urlService']['getUrlForResource']
  >;
  let loggedInfo: sinon.SinonStub<unknown[], void>;
  let loggedWarning: sinon.SinonStub<unknown[], void>;

  beforeEach(function () {
    // Only cold-load the root. Its dependencies and shared singletons are real;
    // restore the original cache entry so retained consumers keep their module.
    originalModule = require.cache[ROOT_PATH];
    delete require.cache[ROOT_PATH];
    sandbox = sinon.createSandbox();
    getConfig = sandbox.stub(config, 'get').callThrough();
    getConfig.withArgs('env').returns('production');
    getConfig.withArgs('url').returns('https://example.com/news/');
    getSetting = sandbox.stub(settingsCache, 'get').callThrough();
    getSetting.withArgs('is_private').returns(false);
    getSetting.withArgs('indexnow_api_key').returns(KEY);
    privacyDisabled = sandbox
      .stub(config, 'isPrivacyDisabled')
      .callThrough()
      .withArgs('useIndexNow')
      .returns(false);
    resolveUrl = sandbox
      .stub(urlService, 'getUrlForResource')
      .returns('https://example.com/news/a-post/');
    loggedInfo = sandbox.stub(logging, 'info');
    loggedWarning = sandbox.stub(logging, 'warn');
  });

  afterEach(function () {
    root = undefined;
    sandbox.restore();
    nock.cleanAll();
    if (originalModule) {
      require.cache[ROOT_PATH] = originalModule;
    } else {
      delete require.cache[ROOT_PATH];
    }
  });

  it('exposes the service only at init, leaves legacy events untouched, and delivers each typed event once', async function () {
    const legacySubscribe = sandbox.spy(events, 'on');
    root = require(ROOT_PATH).default as typeof indexNowRoot;
    assert.throws(() => root!.service, IncorrectUsageError);
    sinon.assert.notCalled(legacySubscribe);

    await root.init();
    const service = root.service;
    assert.ok(service);
    await root.init();
    assert.equal(root.service, service);
    sinon.assert.notCalled(legacySubscribe);

    const bus = registerIndexNowOnBus(service);
    const ping = sandbox.stub(service, 'ping').resolves();
    const model = postModel();
    bus.emit(PostPublishedEvent, { model, options: {} });
    bus.emit(PostPublishedEditedEvent, { model, options: {} });
    sinon.assert.calledTwice(ping);
    sinon.assert.alwaysCalledWithExactly(ping, {
      id: 'post-id',
      slug: 'a-post',
      type: 'post',
      authors: [{ slug: 'author' }],
      tags: [{ slug: 'tag' }],
    });

    bus.emit(PostPublishedEvent, { model, options: { importing: true } });
    bus.emit(PostPublishedEditedEvent, { model: { ...model, previous: model.get }, options: {} });
    sinon.assert.calledTwice(ping);
    await Promise.all(ping.returnValues);
  });

  it('leaves the service unexposed if start fails and allows an explicit retry', async function () {
    const failure = new Error('Cannot start IndexNow');
    const startStub = sandbox.stub(IndexNowPingService.prototype, 'start').throws(failure);
    root = require(ROOT_PATH).default as typeof indexNowRoot;

    await assert.rejects(root.init(), (error) => error === failure);
    assert.throws(() => root!.service, IncorrectUsageError);

    startStub.restore();
    await root.init();
    const service = root.service;
    const bus = registerIndexNowOnBus(service);
    const ping = sandbox.stub(service, 'ping').resolves();
    bus.emit(PostPublishedEvent, { model: postModel(), options: {} });
    bus.emit(PostPublishedEditedEvent, { model: postModel(), options: {} });
    sinon.assert.calledTwice(ping);
    await Promise.all(ping.returnValues);
  });

  it('stops delivering on stop and delivers to the same instance after the next init', async function () {
    root = require(ROOT_PATH).default as typeof indexNowRoot;
    await root.init();
    const service = root.service;
    const bus = registerIndexNowOnBus(service);
    const ping = sandbox.stub(service, 'ping').resolves();

    await root.stop();
    bus.emit(PostPublishedEvent, { model: postModel(), options: {} });
    sinon.assert.notCalled(ping);
    assert.equal(root.service, service);

    await root.init();
    assert.equal(root.service, service);
    bus.emit(PostPublishedEvent, { model: postModel(), options: {} });
    bus.emit(PostPublishedEditedEvent, { model: postModel(), options: {} });
    sinon.assert.calledTwice(ping);
    await Promise.all(ping.returnValues);
  });

  it('keeps handling events while environment, privacy and site visibility change', async function () {
    privacyDisabled.returns(true);
    root = require(ROOT_PATH).default as typeof indexNowRoot;
    await root.init();
    const service = root.service;
    assert.ok(service);
    const bus = registerIndexNowOnBus(service);
    const request = sandbox.stub(service, 'request').resolves({ statusCode: 200 });
    const ping = sandbox.spy(service, 'ping');
    const emit = async () => {
      bus.emit(PostPublishedEvent, { model: postModel(), options: {} });
      await ping.lastCall.returnValue;
    };

    await emit();
    sinon.assert.notCalled(request);
    privacyDisabled.returns(false);
    await emit();
    sinon.assert.calledOnce(request);

    getConfig.withArgs('env').returns('development');
    await emit();
    sinon.assert.calledOnce(request);
    getConfig.withArgs('env').returns('production');
    getSetting.withArgs('is_private').returns(true);
    await emit();
    sinon.assert.calledOnce(request);
    getSetting.withArgs('is_private').returns(false);
    await emit();
    sinon.assert.calledTwice(request);
    assert.equal(root.service, service);
    assert.equal(ping.callCount, 5);
  });

  it('uses the current key and complete encoded URLs through the wired request helper', async function () {
    root = require(ROOT_PATH).default as typeof indexNowRoot;
    await root.init();
    const service = root.service;
    assert.ok(service);
    const bus = registerIndexNowOnBus(service);
    const ping = sandbox.spy(service, 'ping');
    const firstUrl = 'https://example.com/news/a-post/?tag=hello world&x=1';
    resolveUrl.returns(firstUrl);
    const first = nock('https://api.indexnow.org')
      .get('/indexnow')
      .query({
        url: firstUrl,
        key: KEY,
        keyLocation: `https://example.com/news/${KEY}.txt`,
      })
      .reply(200);
    bus.emit(PostPublishedEvent, { model: postModel(), options: {} });
    await ping.lastCall.returnValue;
    first.done();

    const nextKey = 'fedcba9876543210fedcba9876543210';
    const nextUrl = 'https://other.example/blog/changed/';
    getSetting.withArgs('indexnow_api_key').returns(nextKey);
    getConfig.withArgs('url').returns('https://other.example/blog/');
    resolveUrl.returns(nextUrl);
    const second = nock('https://api.indexnow.org')
      .get('/indexnow')
      .query({
        url: nextUrl,
        key: nextKey,
        keyLocation: `https://other.example/blog/${nextKey}.txt`,
      })
      .reply(202);
    bus.emit(PostPublishedEditedEvent, { model: postModel(), options: {} });
    await ping.lastCall.returnValue;
    second.done();
    sinon.assert.calledTwice(loggedInfo);
    sinon.assert.notCalled(loggedWarning);
    sinon.assert.alwaysCalledWithExactly(
      resolveUrl,
      {
        id: 'post-id',
        slug: 'a-post',
        type: 'posts',
        authors: [{ slug: 'author' }],
        tags: [{ slug: 'tag' }],
      },
      { absolute: true },
    );
    assert.equal(root.service, service);
  });

  it('starts a request during event delivery and logs a later transport failure', async function () {
    root = require(ROOT_PATH).default as typeof indexNowRoot;
    await root.init();
    const service = root.service;
    assert.ok(service);
    const bus = registerIndexNowOnBus(service);
    const { promise, reject } = Promise.withResolvers<{ statusCode: number }>();
    const request = sandbox.stub(service, 'request').returns(promise);
    const ping = sandbox.spy(service, 'ping');
    bus.emit(PostPublishedEvent, { model: postModel(), options: {} });
    sinon.assert.calledOnce(request);
    sinon.assert.calledWithExactly(request, sinon.match.string, { timeout: { request: 5000 } });
    sinon.assert.notCalled(loggedInfo);
    sinon.assert.notCalled(loggedWarning);

    // The emitter has returned with the request unresolved. A transport error
    // resolves ping after logging; it does not escape the event callback.
    reject(new Error('IndexNow unavailable'));
    await ping.lastCall.returnValue;
    sinon.assert.calledOnceWithMatch(loggedWarning, { event: { name: 'indexnow.ping_failed' } });
    sinon.assert.notCalled(loggedInfo);
  });

  it('logs synchronous model errors on the event bus and swallows pre-request promise rejections', async function () {
    root = require(ROOT_PATH).default as typeof indexNowRoot;
    await root.init();
    const service = root.service;
    assert.ok(service);
    const busLogger = createLoggingFake();
    const bus = registerIndexNowOnBus(service, busLogger);
    const error = new Error('Cannot read model');
    assert.doesNotThrow(() =>
      bus.emit(PostPublishedEvent, {
        model: {
          ...postModel(),
          toJSON: () => {
            throw error;
          },
        },
        options: {},
      }),
    );
    sinon.assert.calledOnce(busLogger.error);

    const request = sandbox.stub(service, 'request').resolves({ statusCode: 200 });
    getConfig.withArgs('env').throws(error);
    const ping = sandbox.spy(service, 'ping');
    assert.doesNotThrow(() => bus.emit(PostPublishedEvent, { model: postModel(), options: {} }));
    sinon.assert.calledOnce(ping);
    // Let rejection handlers run without attaching one in the test: Vitest
    // reports an unhandled rejection if the listener loses its catch.
    await new Promise<void>((resolve) => {
      setImmediate(resolve);
    });
    sinon.assert.notCalled(request);
    sinon.assert.notCalled(loggedWarning);
  });
});
