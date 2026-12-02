import assert from 'node:assert/strict';
import type { Knex } from 'knex';
import { afterCommit } from '../../../core/server/lib/after-commit';

// CJS singletons loaded with require() to share the exact module instance with the booted DB stack
const testUtils = require('../../utils');
const models = require('../../../core/server/models');
const events = require('../../../core/server/lib/common/events');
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

  function onEvent(
    eventName: string,
    handler: (model: ModelLike, options?: Record<string, unknown>) => void,
  ) {
    events.on(eventName, handler);
    cleanups.push(() => {
      events.removeListener(eventName, handler);
    });
  }

  beforeAll(testUtils.teardownDb);
  beforeAll(testUtils.setup('settings'));
  afterAll(testUtils.teardownDb);

  afterEach(function () {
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

    onEvent('settings.edited', () => {
      fired.push('settings.edited');
    });
    onEvent('settings.title.edited', () => {
      fired.push('settings.title.edited');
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

    onEvent('settings.edited', () => {
      fired.push('settings.edited');
    });
    onEvent('settings.title.edited', () => {
      fired.push('settings.title.edited');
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

  it('propagates synchronous listener throws out of Settings.edit and halts subsequent listeners', async function () {
    const boom = new Error('sync listener boom');
    const secondEditedCalls: unknown[] = [];
    const titleEditedCalls: unknown[] = [];

    onEvent('settings.edited', () => {
      throw boom;
    });
    onEvent('settings.edited', (model) => {
      secondEditedCalls.push(model);
    });
    onEvent('settings.title.edited', (model) => {
      titleEditedCalls.push(model);
    });

    await assert.rejects(
      models.Settings.edit(
        { key: 'title', value: 'Title During Listener Throw' },
        testUtils.context.internal,
      ),
      /sync listener boom/,
    );

    assert.deepEqual(secondEditedCalls, []);
    assert.deepEqual(titleEditedCalls, []);
  });

  it('delivers (model, options) in order for direct and transactional edits and skips unchanged edits', async function () {
    interface EditRecord {
      event: string;
      key: unknown;
      value: unknown;
      prevValue: unknown;
      attrValue: unknown;
      prevAttrValue: unknown;
      options: Record<string, unknown> | undefined;
    }

    const initialDescription = settingsCache.get('description');
    const directValue = 'Updated Description Direct';

    const attachEditRecorder = (target: EditRecord[]) => {
      const record = (eventName: string) => (model: ModelLike, opts?: Record<string, unknown>) => {
        target.push({
          event: eventName,
          key: model.get('key'),
          value: model.get('value'),
          prevValue: model.previous('value'),
          attrValue: model.attributes.value,
          prevAttrValue: model._previousAttributes.value,
          options: opts,
        });
      };

      onEvent('settings.edited', record('settings.edited'));
      onEvent('settings.description.edited', record('settings.description.edited'));
    };

    const directRecords: EditRecord[] = [];
    attachEditRecorder(directRecords);

    await models.Settings.edit(
      { key: 'description', value: directValue },
      { ...testUtils.context.internal, importing: false },
    );

    assert.equal(directRecords.length, 2);
    assert.deepEqual(
      directRecords.map((entry) => entry.event),
      ['settings.edited', 'settings.description.edited'],
    );
    for (const entry of directRecords) {
      assert.equal(entry.key, 'description');
      assert.equal(entry.value, directValue);
      assert.equal(entry.prevValue, initialDescription);
      assert.equal(entry.attrValue, directValue);
      assert.equal(entry.prevAttrValue, initialDescription);
      assert.equal((entry.options?.context as { internal?: boolean } | undefined)?.internal, true);
    }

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

    assert.equal(txRecords.length, 2);
    assert.deepEqual(
      txRecords.map((entry) => entry.event),
      ['settings.edited', 'settings.description.edited'],
    );
    for (const entry of txRecords) {
      assert.equal(entry.key, 'description');
      assert.equal(entry.value, txValue);
      assert.equal(entry.prevValue, directValue);
      assert.equal(entry.options?.importing, false);
      assert.deepEqual(entry.options?.context, testUtils.context.internal.context);
      assert.equal(entry.options?.transacting, undefined);
    }
  });

  it('emits settings.edited and settings.email_verification_required.edited during boot-time syncEmailSettings', async function () {
    await models.Settings.edit(
      { key: 'email_verification_required', value: true },
      testUtils.context.internal,
    );
    assert.equal(settingsCache.get('email_verification_required'), true);

    const fired: Array<{ event: string; value: unknown }> = [];
    onEvent('settings.edited', (model) => {
      if (model.get('key') === 'email_verification_required') {
        fired.push({ event: 'settings.edited', value: model.get('value') });
      }
    });
    onEvent('settings.email_verification_required.edited', (model) => {
      fired.push({
        event: 'settings.email_verification_required.edited',
        value: model.get('value'),
      });
    });

    await settingsService.syncEmailSettings(true);

    assert.deepEqual(fired, [
      { event: 'settings.edited', value: false },
      { event: 'settings.email_verification_required.edited', value: false },
    ]);
    assert.equal(settingsCache.get('email_verification_required'), false);
  });
});
