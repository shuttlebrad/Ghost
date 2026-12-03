import assert from 'node:assert/strict';
import sinon from 'sinon';

const settingsCache = require('../../../core/shared/settings-cache');
const ROOT_PATH = require.resolve('../../../core/shared/i18n');
const NOT_INITIALIZED = /Expected i18n instance to be initialized/;

type TranslateOptions = Record<string, unknown>;
type Root = {
  init(): void;
  handleLocaleEdited(payload: { model: { get: (key: string) => unknown } }): unknown;
  t(key: string, options?: TranslateOptions): string;
  dir(language?: string): string;
  changeLanguage(language: string): Promise<(key: string, options?: TranslateOptions) => string>;
};

describe('i18n root', function () {
  const sandbox = sinon.createSandbox();
  let originalModule: NodeJS.Module | undefined;
  let getLocale: sinon.SinonStub;
  let root: Root;

  beforeEach(function () {
    originalModule = require.cache[ROOT_PATH];
    delete require.cache[ROOT_PATH];
    getLocale = sandbox.stub(settingsCache, 'get').withArgs('locale').returns('en');
    root = require(ROOT_PATH);
  });

  afterEach(function () {
    sandbox.restore();
    if (originalModule) {
      require.cache[ROOT_PATH] = originalModule;
    } else {
      delete require.cache[ROOT_PATH];
    }
  });

  it('throws before init when a retained delegate is called', function () {
    const { t, dir, changeLanguage } = root;

    assert.throws(() => t('Gift subscription'), NOT_INITIALIZED);
    assert.throws(() => dir(), NOT_INITIALIZED);
    assert.throws(() => changeLanguage('fr'), NOT_INITIALIZED);
  });

  it('ignores handleLocaleEdited before init', function () {
    const get = sandbox.stub().returns('fr');
    assert.doesNotThrow(() => root.handleLocaleEdited({ model: { get } }));
    sinon.assert.notCalled(get);
  });

  it('falls back to English when no locale is configured', function () {
    getLocale.returns(undefined);
    root.init();

    assert.equal(root.t('Gift subscription'), 'Gift subscription');
  });

  it('translates with the configured locale', function () {
    getLocale.returns('fr');
    root.init();

    assert.equal(root.t('Gift subscription'), 'Abonnement offert');
  });

  it('forwards translation options to the translator', function () {
    getLocale.returns('fr');
    root.init();

    assert.equal(
      root.t('Welcome back to {siteTitle}!', { siteTitle: 'Example' }),
      'Quel plaisir de vous revoir sur Example !',
    );
  });

  it('forwards direction arguments and reports the current direction', function () {
    getLocale.returns('fr');
    root.init();

    assert.equal(root.dir(), 'ltr');
    assert.equal(root.dir('ar'), 'rtl');
  });

  it('changes the language for retained delegates and returns the translator', async function () {
    getLocale.returns('fr');
    const { t, dir, changeLanguage } = root;
    root.init();

    const translate = await changeLanguage('ar');

    assert.equal(dir(), 'rtl');
    assert.equal(
      t('Welcome back to {siteTitle}!', { siteTitle: 'Example' }),
      'مرحبا بك مرة اخرى في Example!',
    );
    assert.equal(
      translate('Welcome back to {siteTitle}!', { siteTitle: 'Example' }),
      'مرحبا بك مرة اخرى في Example!',
    );
  });

  it('changes the language when handleLocaleEdited receives an edited locale setting', async function () {
    const { t } = root;
    root.init();
    const get = sandbox.stub().returns('fr');

    await root.handleLocaleEdited({ model: { get } });

    assert.equal(t('Gift subscription'), 'Abonnement offert');
    sinon.assert.alwaysCalledWithExactly(get, 'value');
  });

  it('replaces the translator when init repeats', function () {
    const { t } = root;
    root.init();
    getLocale.returns('fr');

    root.init();

    assert.equal(t('Gift subscription'), 'Abonnement offert');
  });

  it('propagates a settings read failure from init without publishing a translator', function () {
    const failure = new Error('Locale setting unavailable');
    getLocale.throws(failure);

    assert.throws(
      () => root.init(),
      (error: unknown) => error === failure,
    );

    assert.throws(() => root.t('Gift subscription'), NOT_INITIALIZED);
  });

  it('initializes after a failed init once the locale setting is readable', function () {
    getLocale.throws(new Error('Locale setting unavailable'));
    assert.throws(() => root.init());
    getLocale.resetBehavior();
    getLocale.returns('fr');

    root.init();

    assert.equal(root.t('Gift subscription'), 'Abonnement offert');
  });
});
