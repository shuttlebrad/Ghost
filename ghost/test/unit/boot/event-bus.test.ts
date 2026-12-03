import assert from 'node:assert/strict';
import sinon from 'sinon';
import { loadBootFunction } from './harness';

function anything(): unknown {
  const stub: unknown = new Proxy(function () {}, {
    get(_target, key) {
      if (key === 'then') {
        return undefined;
      }
      if (key === Symbol.iterator) {
        return function* () {};
      }
      return key === Symbol.toPrimitive ? () => '' : stub;
    },
    apply: () => stub,
    construct: () => stub as object,
  });
  return stub;
}

describe('Boot event bus wiring', function () {
  it('initializes shared/event-bus with logger and afterCommit before initCore and passes it to subscriber registration', async function () {
    const loggedErrors: unknown[] = [];
    const logger = {
      info: sinon.stub(),
      warn: sinon.stub(),
      error: sinon.stub().callsFake((err: unknown) => {
        loggedErrors.push(err);
      }),
    };
    const afterCommit = sinon.stub();
    const busInstance = { register: sinon.stub(), emit: sinon.stub() };
    const eventBusInit = sinon.stub().returns(busInstance);
    const databaseMakeReady = sinon.stub().resolves(null);
    const adapterManagerInit = sinon.stub();
    const settingsCache = { get: () => 'site-uuid' };
    const lastSeenAtUpdater = { handleMemberComment: sinon.stub() };
    const membersApi = { members: {}, handleEmailSuppressed: sinon.stub() };
    const registerInInitCoreSettings = sinon.stub();
    const registerInInitServices = sinon.stub();
    class MockActionLog {}
    const recordSegmentHistory = sinon.stub();
    const recordSegmentChanges = sinon.stub().returns(recordSegmentHistory);

    const config = {
      get: (key: string) => {
        if (key === 'prometheus:enabled') {
          return false;
        }
        return {};
      },
      getSubdir: () => '',
      getSiteUrl: () => 'http://localhost:2368',
    };

    const bootGhost = loadBootFunction(
      'bootGhost',
      {
        '@tryghost/version': {},
        './shared/config': config,
        '#foundation/logging': { provideLogger: () => logger },
        '../loggingrc': {},
        '@tryghost/metrics': { metric() {}, flush: async () => {} },
        './shared/flush': { flushLogsAndMetrics: async () => {} },
        './shared/sentry': { initQueryTracing() {} },
        './server/data/db/database-state-manager': function () {
          return { makeReady: databaseMakeReady, warning: null };
        },
        './shared/event-bus': { init: eventBusInit },
        './server/lib/after-commit': { afterCommit },
        './server/services/adapter-manager': {
          default: { init: adapterManagerInit, getAdapter: () => anything() },
        },
        './shared/settings-cache': settingsCache,
        './register-event-subscribers': {
          registerInInitCoreSettings,
          registerInInitServices,
        },
        './server/lib/action-log/action-log': { ActionLog: MockActionLog },
        './server/lib/action-log/segments': { recordSegmentChanges },
        './server/services/members-events': { init: async () => {}, lastSeenAtUpdater },
        './server/services/members': {
          init: async () => {},
          api: membersApi,
          handleImportJob() {},
        },
        './server/notify': { notifyServerReady() {} },
        'node:assert/strict': assert,
      },
      {
        fallback: () => anything(),
        globals: {
          process: {
            env: { NODE_ENV: 'testing' },
            on() {},
            exit(code: number) {
              assert.fail(
                `bootGhost called process.exit(${code}): ${String(loggedErrors[0] ?? 'unknown')}`,
              );
            },
          },
        },
      },
    );

    await bootGhost({ backend: false, frontend: false, server: false });

    assert.deepEqual(loggedErrors, []);
    sinon.assert.calledOnceWithExactly(eventBusInit, {
      logger: sinon.match.same(logger),
      afterCommit: sinon.match.same(afterCommit),
    });
    sinon.assert.callOrder(
      eventBusInit,
      databaseMakeReady,
      adapterManagerInit,
      registerInInitCoreSettings,
      registerInInitServices,
    );
    sinon.assert.calledOnceWithExactly(registerInInitCoreSettings, {
      eventBus: sinon.match.same(busInstance),
      settingsCache: sinon.match.same(settingsCache),
    });
    sinon.assert.calledOnceWithExactly(registerInInitServices, {
      eventBus: sinon.match.same(busInstance),
      lastSeenAtUpdater: sinon.match.same(lastSeenAtUpdater),
      membersApi: sinon.match.same(membersApi),
      recordSegmentChanges: sinon.match.same(recordSegmentHistory),
    });
  });
});
