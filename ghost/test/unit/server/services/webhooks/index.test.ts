import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import nock from 'nock';
import sinon from 'sinon';
import ghostVersion from '@tryghost/version';
import { EventBus } from '#support/events';
import {
  MemberAddedEvent,
  MemberDeletedEvent,
  MemberEditedEvent,
} from '../../../../../core/server/models/events/member-events';
import {
  TagAddedEvent,
  TagDeletedEvent,
  TagEditedEvent,
} from '../../../../../core/server/models/events/tag-events';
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
} from '../../../../../core/server/models/events/post-events';
import { SiteChangedEvent } from '../../../../../core/shared/events/site-changed-event';

// require, not import: the root and its collaborators are CommonJS and the stubs below must
// land on the same module instances the root reads.
const logging = require('@tryghost/logging');
const models = require('../../../../../core/server/models');
const { limitService } = require('../../../../../core/server/services/limits');
const urlService = require('../../../../../core/server/services/url');
const membersService = require('../../../../../core/server/services/members');
const tiersService = require('../../../../../core/server/services/tiers').default;
const { Post } = require('../../../../../core/server/models/post');
const { Member } = require('../../../../../core/server/models/member');
const configUtils = require('../../../../utils/config-utils');
const { fixtureManager } = require('../../../../utils/e2e-framework');
const { createLoggingFake } = require('../../../../utils/logging-utils');

const PORTED_WEBHOOK_EVENTS = [
  PostAddedEvent,
  PostDeletedEvent,
  PostEditedEvent,
  PostPublishedEvent,
  PostPublishedEditedEvent,
  PostUnpublishedEvent,
  PostScheduledEvent,
  PostRescheduledEvent,
  PostUnscheduledEvent,
  PageAddedEvent,
  PageDeletedEvent,
  PageEditedEvent,
  PagePublishedEvent,
  PagePublishedEditedEvent,
  PageUnpublishedEvent,
  PageScheduledEvent,
  PageRescheduledEvent,
  PageUnscheduledEvent,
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

const RECEIVER = 'https://receiver.example';
const SECRET = 'not-a-real-webhook-secret';

type Received = { headers: Record<string, string | string[] | undefined>; body: string };

function webhookFor(event: string, path: string, secret = '') {
  const attributes: Record<string, string> = {
    event,
    target_url: `${RECEIVER}${path}`,
    secret,
  };
  return { id: `webhook-${path.slice(1)}`, get: (key: string) => attributes[key] };
}

describe('Webhooks service root', function () {
  const sandbox = sinon.createSandbox();
  const rootPath = require.resolve('../../../../../core/server/services/webhooks');
  let savedRoot: NodeJS.Module | undefined;
  let savedWebhookModel: unknown;
  let Webhook: {
    findAllByEvent: sinon.SinonStub;
    edit: sinon.SinonStub;
    destroy: sinon.SinonStub;
  };

  function loadRoot() {
    return require(rootPath);
  }

  function registerWebhooksOnBus(webhooksRoot: ReturnType<typeof loadRoot>) {
    const bus = new EventBus({
      logger: createLoggingFake(),
      afterCommit: (_tx, fn) => fn(),
      testHelpers: true,
    });
    for (const eventDef of PORTED_WEBHOOK_EVENTS) {
      bus.register(eventDef, {
        afterCommit: [(event) => webhooksRoot.handleEvent(eventDef.name, event)],
      });
    }
    bus.register(SiteChangedEvent, {
      afterCommit: [() => webhooksRoot.handleEvent(SiteChangedEvent.name)],
    });
    return bus;
  }

  // Resolves with the arguments of the first last-triggered write, which the trigger
  // launches after a delivery settles without awaiting it. Delivering tests wait for it so
  // a late write cannot land on the next test's Webhook model.
  function nextEdit(): Promise<unknown[]> {
    return new Promise((resolve) => {
      Webhook.edit.callsFake(async (...args: unknown[]) => {
        resolve(args);
        return null;
      });
    });
  }

  function receive(path: string): Promise<Received> {
    return new Promise((resolve) => {
      nock(RECEIVER)
        .post(path)
        .reply(function (_uri, body) {
          resolve({
            headers: this.req.headers,
            body: typeof body === 'string' ? body : JSON.stringify(body),
          });
          return [200, 'OK'];
        });
    });
  }

  beforeEach(function () {
    // The unit project shares one module registry, so each test loads a fresh root.
    savedRoot = require.cache[rootPath];
    delete require.cache[rootPath];

    savedWebhookModel = models.Webhook;
    Webhook = {
      findAllByEvent: sinon.stub().resolves({ models: [] }),
      edit: sinon.stub().resolves(null),
      destroy: sinon.stub().resolves(null),
    };
    models.Webhook = Webhook;

    sandbox.stub(limitService, 'isLimited').returns(false);
    sandbox.stub(urlService, 'getRequiredRelations').returns([]);
    sandbox.stub(logging, 'info');
    sandbox.stub(logging, 'warn');
    sandbox.stub(logging, 'error');
    sandbox.stub(tiersService, 'service').get(() => ({
      api: {
        browse() {
          return {};
        },
      },
    }));
    nock.disableNetConnect();
  });

  afterEach(async function () {
    nock.cleanAll();
    nock.enableNetConnect();
    sandbox.restore();
    models.Webhook = savedWebhookModel;
    await configUtils.restore();
    delete require.cache[rootPath];
    if (savedRoot) {
      require.cache[rootPath] = savedRoot;
    }
  });

  it('exports listen and handleEvent and returns nothing from listen', function () {
    const root = loadRoot();

    assert.deepEqual(Object.keys(root), ['listen', 'handleEvent']);
    assert.equal(root.listen(), undefined);
  });

  it('does not look up webhooks before listen is called', function () {
    const root = loadRoot();

    root.handleEvent('post.published', {
      model: { attributes: {}, _previousAttributes: {} },
      options: {},
    });
    root.handleEvent('site.changed');
    sinon.assert.notCalled(Webhook.findAllByEvent);
  });

  it('looks up the webhooks for the event that was emitted', function () {
    const root = loadRoot();
    root.listen();
    const bus = registerWebhooksOnBus(root);

    const stubModel = {
      get: () => undefined,
      previous: () => undefined,
      toJSON: () => ({}),
    };
    for (const eventDef of PORTED_WEBHOOK_EVENTS) {
      bus.emit(eventDef, { model: stubModel, options: {} });
    }
    bus.emit(SiteChangedEvent, {});

    assert.deepEqual(
      Webhook.findAllByEvent.args.map((args) => args[0]),
      [...PORTED_WEBHOOK_EVENTS.map((eventDef) => eventDef.name), SiteChangedEvent.name],
    );
    for (const args of Webhook.findAllByEvent.args) {
      assert.deepEqual(args[1], { context: { internal: true } });
    }
  });

  it('ignores events emitted while importing', function () {
    const root = loadRoot();
    root.listen();
    const bus = registerWebhooksOnBus(root);
    const stubModel = {
      get: () => undefined,
      previous: () => undefined,
      toJSON: () => ({}),
    };

    bus.emit(TagAddedEvent, { model: stubModel, options: { importing: true } });
    bus.emit(PostAddedEvent, { model: stubModel, options: { importing: true } });
    bus.emit(PostPublishedEvent, { model: stubModel, options: { importing: true } });
    sinon.assert.notCalled(Webhook.findAllByEvent);

    bus.emit(SiteChangedEvent, {});
    bus.emit(TagAddedEvent, { model: stubModel, options: { importing: false } });
    bus.emit(PostAddedEvent, { model: stubModel, options: { importing: false } });
    sinon.assert.calledThrice(Webhook.findAllByEvent);
  });

  it('handles SiteChangedEvent once after repeated listen calls when registered once per bus', function () {
    const root = loadRoot();
    root.listen();
    root.listen();
    const bus = registerWebhooksOnBus(root);

    bus.emit(SiteChangedEvent, {});
    sinon.assert.calledOnceWithExactly(Webhook.findAllByEvent, 'site.changed', {
      context: { internal: true },
    });
  });

  it('delivers through @tryghost/request, identifying the Ghost version, when internal IPs are allowed', async function () {
    configUtils.set('security:allowWebhookInternalIPs', true);
    Webhook.findAllByEvent.resolves({ models: [webhookFor('tag.added', '/tags', SECRET)] });
    const received = receive('/tags');
    const edited = nextEdit();

    const root = loadRoot();
    root.listen();
    const bus = registerWebhooksOnBus(root);
    bus.emit(TagAddedEvent, { model: { attributes: {}, _previousAttributes: {} }, options: {} });

    const { headers, body } = await received;
    assert.deepEqual(JSON.parse(body), { event: 'tag.added', tag: { current: {}, previous: {} } });
    assert.equal(
      headers['user-agent'],
      `Ghost/${ghostVersion.safe} (https://github.com/TryGhost/Ghost)`,
    );
    assert.equal(headers['content-type'], 'application/json');
    assert.equal(headers['content-version'], `v${ghostVersion.safe}`);
    assert.equal(headers['content-length'], String(Buffer.byteLength(body)));

    const signature = String(headers['x-ghost-signature']).match(/^sha256=([a-f0-9]+), t=(\d+)$/);
    assert.ok(signature, 'the signature header is sha256=<hex>, t=<timestamp>');
    const expected = crypto
      .createHmac('sha256', SECRET)
      .update(`${body}${signature[2]}`)
      .digest('hex');
    assert.equal(signature[1], expected);

    const [data, options] = await edited;
    assert.equal((data as Record<string, unknown>).last_triggered_status, 200);
    assert.equal((data as Record<string, unknown>).last_triggered_error, null);
    assert.deepEqual(options, { id: 'webhook-tags', autoRefresh: false });
  });

  it('delivers through request-external when internal IPs are not allowed', async function () {
    configUtils.set('security:allowWebhookInternalIPs', false);
    // Development skips request-external's private-address checks, which need DNS.
    configUtils.set('env', 'development');
    Webhook.findAllByEvent.resolves({ models: [webhookFor('tag.added', '/external')] });
    const received = receive('/external');
    const edited = nextEdit();

    const root = loadRoot();
    root.listen();
    const bus = registerWebhooksOnBus(root);
    bus.emit(TagAddedEvent, { model: { attributes: {}, _previousAttributes: {} }, options: {} });

    const { headers } = await received;
    assert.equal(headers['user-agent'], 'Ghost(https://github.com/TryGhost/Ghost)');
    assert.equal(headers['content-version'], `v${ghostVersion.safe}`);
    assert.equal(headers['x-ghost-signature'], undefined);
    await edited;
  });

  it('serializes a post with the relations the URL service reads when the event arrives', async function () {
    configUtils.set('security:allowWebhookInternalIPs', true);
    Webhook.findAllByEvent.resolves({ models: [webhookFor('post.published', '/posts')] });
    const received = receive('/posts');
    const edited = nextEdit();

    const root = loadRoot();
    root.listen();
    const bus = registerWebhooksOnBus(root);
    // Read when the event is serialized, not when listen ran.
    (urlService.getRequiredRelations as sinon.SinonStub).returns(['tags']);
    const post = fixtureManager.get('posts', 1);
    const postModel = new Post(post);
    postModel.relations = { authors: {} };
    const load = sinon.stub(postModel, 'load').resolves(postModel);
    bus.emit(PostPublishedEvent, { model: postModel, options: {} });

    const body = JSON.parse((await received).body);
    sinon.assert.calledWith(load, ['tags']);
    assert.equal(body.event, 'post.published');
    assert.equal(body.post.current.id, post.id);
    assert.equal(body.post.current.title, post.title);
    assert.deepEqual(body.post.previous, {});
    await edited;
  });

  describe('member events', function () {
    function memberModel() {
      const model = new Member({
        id: 'member-id',
        uuid: 'member-uuid',
        email: 'member@example.com',
        status: 'free',
        created_at: new Date('2026-01-01T00:00:00.000Z'),
        updated_at: new Date('2026-01-01T00:00:00.000Z'),
      });
      sinon.stub(model, 'load').resolves(model);
      return model;
    }

    it('reads every one of the member’s metafields from the members API current when the event arrives', async function () {
      configUtils.set('security:allowWebhookInternalIPs', true);
      Webhook.findAllByEvent.resolves({ models: [webhookFor('member.added', '/members')] });
      const received = receive('/members');
      const edited = nextEdit();

      const root = loadRoot();
      root.listen();
      const bus = registerWebhooksOnBus(root);
      const readMetafieldsForMember = sinon
        .stub()
        .resolves({ custom: { favourite_colour: 'teal' } });
      sandbox
        .stub(membersService, 'api')
        .get(() => ({ memberBREADService: { readMetafieldsForMember } }));
      bus.emit(MemberAddedEvent, { model: memberModel(), options: {} });

      const body = JSON.parse((await received).body);
      // Read as Ghost itself, which reaches every field, as staff do.
      sinon.assert.calledOnceWithExactly(readMetafieldsForMember, 'member-id', {
        kind: 'internal',
      });
      assert.equal(body.member.current.email, 'member@example.com');
      assert.deepEqual(body.member.current.metafields, { custom: { favourite_colour: 'teal' } });
      await edited;
    });

    it('leaves metafields off a member with none', async function () {
      configUtils.set('security:allowWebhookInternalIPs', true);
      Webhook.findAllByEvent.resolves({ models: [webhookFor('member.added', '/members')] });
      const received = receive('/members');
      const edited = nextEdit();

      const root = loadRoot();
      root.listen();
      const bus = registerWebhooksOnBus(root);
      const readMetafieldsForMember = sinon.stub().resolves({});
      sandbox
        .stub(membersService, 'api')
        .get(() => ({ memberBREADService: { readMetafieldsForMember } }));
      bus.emit(MemberAddedEvent, { model: memberModel(), options: {} });

      const body = JSON.parse((await received).body);
      assert.equal(body.member.current.email, 'member@example.com');
      assert.equal(Object.hasOwn(body.member.current, 'metafields'), false);
      await edited;
    });
  });
});
