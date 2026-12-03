import assert from 'node:assert/strict';
import type { Knex } from 'knex';
import sinon from 'sinon';
import { afterCommit } from '../../../core/server/lib/after-commit';
import {
  forSettingKey,
  SettingsEditedEvent,
  type SettingsEditedEventPayload,
} from '../../../core/server/models/events/settings-events';
import { getEventBusForTests } from '../../utils/event-bus';

// CJS singletons loaded with require() to share the exact module instance with the booted DB stack
const logging = require('@tryghost/logging');
const testUtils = require('../../utils');
const models = require('../../../core/server/models');
const settingsCache = require('../../../core/shared/settings-cache');
const settingsService = require('../../../core/server/services/settings/settings-service');

interface ModelLike {
  attributes: Record<string, unknown>;
  _previousAttributes: Record<string, unknown>;
  get(key: string): unknown;
  previous(key: string): unknown;
}

describe('Models: model events integration', function () {
  let cleanups: Array<() => void> = [];

  function onSettingsEdited(handler: (payload: SettingsEditedEventPayload) => void) {
    const unsubscribe = getEventBusForTests().subscribe(SettingsEditedEvent, handler);
    cleanups.push(unsubscribe);
  }

  beforeAll(testUtils.teardownDb);
  beforeAll(testUtils.setup('settings'));
  afterAll(testUtils.teardownDb);

  afterEach(function () {
    sinon.restore();
    for (const cleanup of cleanups) {
      cleanup();
    }
    cleanups = [];
  });

  it('updates settingsCache synchronously after Settings.edit without a transaction', async function () {
    const newTitle = 'Direct Edit Title';

    await models.Settings.edit({ key: 'title', value: newTitle }, testUtils.context.internal);

    assert.equal(settingsCache.get('title'), newTitle);
  });

  it('defers settingsCache updates until commit inside a transaction and runs calculated fields in order', async function () {
    const previousTitle = settingsCache.get('title');
    const newTitle = 'Transactional Edit Title';

    await models.Base.transaction(async (transacting: Knex.Transaction) => {
      await models.Settings.edit(
        { key: 'title', value: newTitle },
        { ...testUtils.context.internal, transacting },
      );

      assert.equal(
        settingsCache.get('title'),
        previousTitle,
        'settingsCache must not update before commit',
      );
    });

    assert.equal(settingsCache.get('title'), newTitle);

    await models.Settings.edit(
      { key: 'members_signup_access', value: 'all' },
      testUtils.context.internal,
    );
    assert.equal(settingsCache.get('members_enabled'), true);

    try {
      await models.Base.transaction(async (transacting: Knex.Transaction) => {
        await models.Settings.edit(
          { key: 'members_signup_access', value: 'none' },
          { ...testUtils.context.internal, transacting },
        );

        assert.equal(settingsCache.get('members_signup_access'), 'all');
        assert.equal(settingsCache.get('members_enabled'), true);
      });

      assert.equal(settingsCache.get('members_signup_access'), 'none');
      assert.equal(settingsCache.get('members_enabled'), false);
    } finally {
      await models.Settings.edit(
        { key: 'members_signup_access', value: 'all' },
        testUtils.context.internal,
      );
    }
  });

  it('skips model events and leaves settingsCache unchanged when a transaction rolls back with an error', async function () {
    const previousTitle = settingsCache.get('title');
    const fired: string[] = [];

    onSettingsEdited((payload) => {
      fired.push(`settings.edited:${payload.key}`);
    });

    await assert.rejects(
      models.Base.transaction(async (transacting: Knex.Transaction) => {
        await models.Settings.edit(
          { key: 'title', value: 'Rolled Back With Error' },
          { ...testUtils.context.internal, transacting },
        );
        throw new Error('force rollback');
      }),
      /force rollback/,
    );

    assert.deepEqual(fired, []);
    assert.equal(settingsCache.get('title'), previousTitle);

    const row = await models.Settings.findOne({ key: 'title' }, testUtils.context.internal);
    assert.equal(row.get('value'), previousTitle);
  });

  it('skips model events on errorless rollback while afterCommit still runs', async function () {
    const previousTitle = settingsCache.get('title');
    const fired: string[] = [];

    onSettingsEdited((payload) => {
      fired.push(`settings.edited:${payload.key}`);
    });

    let afterCommitOutcome: 'ran' | 'failed' | null = null;
    const afterCommitSettled = Promise.withResolvers<void>();

    // Non-async callback: an async callback auto-commits when its promise resolves.
    await models.Base.transaction((transacting: Knex.Transaction) => {
      afterCommit(
        transacting,
        () => {
          afterCommitOutcome = 'ran';
          afterCommitSettled.resolve();
        },
        () => {
          afterCommitOutcome = 'failed';
          afterCommitSettled.resolve();
        },
      );

      models.Settings.edit(
        { key: 'title', value: 'Rolled Back Without Error' },
        { ...testUtils.context.internal, transacting },
      ).then(
        () => transacting.rollback(),
        (err: unknown) => transacting.rollback(err),
      );
    });

    await afterCommitSettled.promise;

    assert.deepEqual(fired, []);
    assert.equal(settingsCache.get('title'), previousTitle);

    const row = await models.Settings.findOne({ key: 'title' }, testUtils.context.internal);
    assert.equal(row.get('value'), previousTitle);

    assert.equal(afterCommitOutcome, 'ran');
  });

  it('catches and logs synchronous subscriber throws without failing Settings.edit or halting subsequent subscribers (stated exception)', async function () {
    const boom = new Error('sync listener boom');
    const secondEditedCalls: unknown[] = [];
    const loggingErrorStub = sinon.stub(logging, 'error');

    onSettingsEdited(
      forSettingKey('title', () => {
        throw boom;
      }),
    );
    onSettingsEdited(
      forSettingKey('title', (payload) => {
        secondEditedCalls.push(payload.model);
      }),
    );

    await models.Settings.edit(
      { key: 'title', value: 'Title During Listener Throw' },
      testUtils.context.internal,
    );

    sinon.assert.calledOnceWithMatch(loggingErrorStub, sinon.match.string, boom);
    assert.equal(secondEditedCalls.length, 1);
  });

  it('recomputes dependent calculated fields before subsequent SettingsEditedEvent subscribers run', async function () {
    await models.Settings.edit(
      { key: 'members_signup_access', value: 'all' },
      testUtils.context.internal,
    );
    assert.equal(settingsCache.get('members_enabled'), true);

    const observedInSubscriber: Array<{ signup: unknown; enabled: unknown }> = [];
    onSettingsEdited(
      forSettingKey('members_signup_access', () => {
        observedInSubscriber.push({
          signup: settingsCache.get('members_signup_access'),
          enabled: settingsCache.get('members_enabled'),
        });
      }),
    );

    try {
      await models.Settings.edit(
        { key: 'members_signup_access', value: 'none' },
        testUtils.context.internal,
      );
      assert.deepEqual(observedInSubscriber, [{ signup: 'none', enabled: false }]);
    } finally {
      await models.Settings.edit(
        { key: 'members_signup_access', value: 'all' },
        testUtils.context.internal,
      );
    }
  });

  it('delivers { key, model, options } in order for direct and transactional edits and skips unchanged edits', async function () {
    interface EditRecord {
      key: unknown;
      modelKey: unknown;
      value: unknown;
      prevValue: unknown;
      attrValue: unknown;
      prevAttrValue: unknown;
      options: Record<string, unknown> | undefined;
    }

    const initialDescription = settingsCache.get('description');
    const directValue = 'Updated Description Direct';

    const attachEditRecorder = (target: EditRecord[]) => {
      onSettingsEdited(
        forSettingKey('description', ({ key, model, options }) => {
          const typedModel = model as ModelLike;
          target.push({
            key,
            modelKey: typedModel.get('key'),
            value: typedModel.get('value'),
            prevValue: typedModel.previous('value'),
            attrValue: typedModel.attributes.value,
            prevAttrValue: typedModel._previousAttributes.value,
            options,
          });
        }),
      );
    };

    const directRecords: EditRecord[] = [];
    attachEditRecorder(directRecords);

    await models.Settings.edit(
      { key: 'description', value: directValue },
      { ...testUtils.context.internal, importing: false },
    );

    assert.equal(directRecords.length, 1);
    assert.equal(directRecords[0].key, 'description');
    assert.equal(directRecords[0].modelKey, 'description');
    assert.equal(directRecords[0].value, directValue);
    assert.equal(directRecords[0].prevValue, initialDescription);
    assert.equal(directRecords[0].attrValue, directValue);
    assert.equal(directRecords[0].prevAttrValue, initialDescription);
    assert.equal(
      (directRecords[0].options?.context as { internal?: boolean } | undefined)?.internal,
      true,
    );

    // Unchanged value skips model events completely.
    const unchangedRecords: EditRecord[] = [];
    attachEditRecorder(unchangedRecords);
    await models.Settings.edit(
      { key: 'description', value: directValue },
      { ...testUtils.context.internal, importing: false },
    );
    assert.deepEqual(unchangedRecords, []);

    // Transactional edit strips options down to { importing, context }.
    const txRecords: EditRecord[] = [];
    attachEditRecorder(txRecords);
    const txValue = 'Updated Description Transactional';
    await models.Base.transaction(async (transacting: Knex.Transaction) => {
      await models.Settings.edit(
        { key: 'description', value: txValue },
        { ...testUtils.context.internal, importing: false, transacting },
      );
      assert.equal(txRecords.length, 0);
    });

    assert.equal(txRecords.length, 1);
    assert.equal(txRecords[0].key, 'description');
    assert.equal(txRecords[0].modelKey, 'description');
    assert.equal(txRecords[0].value, txValue);
    assert.equal(txRecords[0].prevValue, directValue);
    assert.equal(txRecords[0].options?.importing, false);
    assert.deepEqual(txRecords[0].options?.context, testUtils.context.internal.context);
    assert.equal(txRecords[0].options?.transacting, undefined);
  });

  it('emits SettingsEditedEvent for email_verification_required during boot-time syncEmailSettings', async function () {
    await models.Settings.edit(
      { key: 'email_verification_required', value: true },
      testUtils.context.internal,
    );
    assert.equal(settingsCache.get('email_verification_required'), true);

    const fired: Array<{ key: string; value: unknown }> = [];
    onSettingsEdited(
      forSettingKey('email_verification_required', ({ key, model }) => {
        fired.push({ key, value: (model as ModelLike).get('value') });
      }),
    );

    await settingsService.syncEmailSettings(true);

    assert.deepEqual(fired, [{ key: 'email_verification_required', value: false }]);
    assert.equal(settingsCache.get('email_verification_required'), false);
  });
});
