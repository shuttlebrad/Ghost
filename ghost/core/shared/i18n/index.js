const assert = require('node:assert/strict');
const debug = require('@tryghost/debug')('i18n');

let i18nInstance;

exports.changeLanguage = (...args) => {
  assert(i18nInstance, 'Expected i18n instance to be initialized');
  return i18nInstance.changeLanguage(...args);
};

exports.dir = (...args) => {
  assert(i18nInstance, 'Expected i18n instance to be initialized');
  return i18nInstance.dir(...args);
};

exports.t = (...args) => {
  assert(i18nInstance, 'Expected i18n instance to be initialized');
  return i18nInstance.t(...args);
};

/**
 * Updates the active translator when the `locale` setting changes.
 * Boot wires this handler onto `SettingsEditedEvent` via `registerInInitCore`.
 */
exports.handleLocaleEdited = ({ model }) => {
  if (!i18nInstance) {
    return;
  }

  debug('locale changed, updating i18n to', model.get('value'));
  return i18nInstance.changeLanguage(model.get('value'));
};

/**
 * Create the publication translator for the current locale.
 */
exports.init = () => {
  const i18n = require('@tryghost/i18n').default;
  const settingsCache = require('../settings-cache');

  const locale = settingsCache.get('locale') || 'en';

  i18nInstance = i18n(locale, 'ghost');
};
