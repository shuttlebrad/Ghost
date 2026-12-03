import assert from 'node:assert/strict';
import sinon from 'sinon';
import { EventBus } from '#support/events';
import { SiteChangedEvent } from '../../../../core/shared/events/site-changed-event';

// Use the CommonJS instances reached by the real service roots and controllers.
const config = require('../../../../core/shared/config');
const adapterManager = require('../../../../core/server/services/adapter-manager').default;
const MemoryCache = require('../../../../core/server/adapters/cache/MemoryCache');
const { createLoggingFake } = require('../../../utils/logging-utils');

function loadServices() {
  return {
    tags: require('../../../../core/server/services/tags-public').default,
    posts: require('../../../../core/server/services/posts-public').default,
  };
}
let services: ReturnType<typeof loadServices>;

const endpointPaths = {
  tags: require.resolve('../../../../core/server/api/endpoints/tags-public'),
  posts: require.resolve('../../../../core/server/api/endpoints/posts-public'),
  pages: require.resolve('../../../../core/server/api/endpoints/pages-public'),
};

type Resource = keyof typeof services;
const resources: Resource[] = ['tags', 'posts'];

function registerPublicCachesOnBus(
  tagsPublic: { handleSiteChanged(): void },
  postsPublic: { handleSiteChanged(): void },
) {
  const bus = new EventBus({
    logger: createLoggingFake(),
    afterCommit: (_tx, fn) => fn(),
    testHelpers: true,
  });
  bus.register(SiteChangedEvent, {
    afterCommit: [() => tagsPublic.handleSiteChanged(), () => postsPublic.handleSiteChanged()],
  });
  return bus;
}

// How the API pipeline uses an endpoint's `cache` is covered in
// packages/api-framework, and the behaviour over HTTP in
// test/e2e-server/public-response-caches.isolated.test.ts. This file covers
// the wiring between them: flag -> service root -> endpoint binding.
describe('Public response caches', function () {
  const sandbox = sinon.createSandbox();
  let previousModules: Map<string, NodeModule | undefined>;
  let caches: Record<Resource, InstanceType<typeof MemoryCache>>;
  let getAdapter: sinon.SinonStub;

  beforeEach(function () {
    const paths = [
      ...Object.values(endpointPaths),
      require.resolve('../../../../core/server/services/tags-public'),
      require.resolve('../../../../core/server/services/posts-public'),
    ];
    previousModules = new Map(paths.map((path) => [path, require.cache[path]]));
    for (const path of paths) {
      delete require.cache[path];
    }
    services = loadServices();

    caches = { tags: new MemoryCache(), posts: new MemoryCache() };
    getAdapter = sandbox.stub(adapterManager, 'getAdapter');
    getAdapter.withArgs('cache:tagsPublic').returns(caches.tags);
    getAdapter.withArgs('cache:postsPublic').returns(caches.posts);
  });

  afterEach(function () {
    sandbox.restore();
    for (const [path, previous] of previousModules) {
      delete require.cache[path];
      if (previous) {
        require.cache[path] = previous;
      }
    }
  });

  function setFlags(flags: Record<Resource, boolean>) {
    const getConfig = sandbox.stub(config, 'get').callThrough();
    getConfig.withArgs('hostSettings:tagsPublicCache:enabled').returns(flags.tags);
    getConfig.withArgs('hostSettings:postsPublicCache:enabled').returns(flags.posts);
  }

  function cacheFor(resource: Resource) {
    return services[resource].service.cache;
  }

  for (const resource of resources) {
    const other: Resource = resource === 'tags' ? 'posts' : 'tags';

    describe(`${resource}-public service`, function () {
      // The other flag is always set to the opposite value, so reading the
      // wrong flag fails both cases.
      it('uses its own adapter when its flag is enabled', async function () {
        setFlags({ [resource]: true, [other]: false } as Record<Resource, boolean>);

        await services[resource].init();

        assert.equal(cacheFor(resource), caches[resource]);
        sinon.assert.calledOnceWithExactly(getAdapter, `cache:${resource}Public`);
      });

      it('has no cache when its flag is disabled', async function () {
        setFlags({ [resource]: false, [other]: true } as Record<Resource, boolean>);

        await services[resource].init();

        assert.equal(cacheFor(resource), undefined);
        sinon.assert.notCalled(getAdapter);
        assert.doesNotThrow(() => services[resource].service.handleSiteChanged());
      });

      it('resets its cache on site.changed', async function () {
        setFlags({ tags: true, posts: true });
        await services.tags.init();
        await services.posts.init();
        caches[resource].set('key', 'value');

        const bus = registerPublicCachesOnBus(services.tags.service, services.posts.service);
        bus.emit(SiteChangedEvent, {});
        await bus.forTests().allSettled();

        assert.deepEqual(caches[resource].keys(), []);
      });

      it('initializes only once', async function () {
        setFlags({ tags: true, posts: true });

        await services[resource].init();
        const cache = cacheFor(resource);
        cache.set('key', 'value');

        await services[resource].init();

        assert.equal(cacheFor(resource), cache);
        assert.equal(cache.get('key'), 'value');
        sinon.assert.calledOnce(getAdapter);
      });
    });
  }

  describe('endpoint bindings', function () {
    for (const enabled of [true, false]) {
      it(`binds only enabled caches to their endpoints (enabled: ${enabled})`, async function () {
        setFlags({ tags: enabled, posts: enabled });
        await services.tags.init();
        await services.posts.init();

        // Endpoints capture their cache when they load, as they do after
        // boot has initialized the roots.
        for (const path of Object.values(endpointPaths)) {
          delete require.cache[path];
        }
        const tags = require(endpointPaths.tags);
        const posts = require(endpointPaths.posts);
        const pages = require(endpointPaths.pages);

        assert.equal(tags.browse.cache, enabled ? caches.tags : undefined);
        assert.equal(posts.browse.cache, enabled ? caches.posts : undefined);
        assert.equal(posts.read.cache, enabled ? caches.posts : undefined);

        assert.equal(tags.read.cache, undefined);
        assert.equal(pages.browse.cache, undefined);
        assert.equal(pages.read.cache, undefined);
      });
    }
  });
});
