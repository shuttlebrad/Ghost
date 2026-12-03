const { ActivityPubService } = require('./activity-pub-service');

module.exports = class ActivityPubServiceWrapper {
  /** @type ActivityPubService */
  static instance;

  static initialised = false;

  static async configureActivityPub() {
    if (!ActivityPubServiceWrapper.instance) {
      return;
    }

    const settingsCache = require('../../../shared/settings-cache');

    if (settingsCache.get('social_web_enabled')) {
      if (!ActivityPubServiceWrapper.initialised) {
        await ActivityPubServiceWrapper.instance.enable();
        ActivityPubServiceWrapper.initialised = true;
      }
    } else {
      if (ActivityPubServiceWrapper.initialised) {
        await ActivityPubServiceWrapper.instance.disable();
        ActivityPubServiceWrapper.initialised = false;
      }
    }
  }

  static async init() {
    if (ActivityPubServiceWrapper.instance) {
      return;
    }

    const logging = require('@tryghost/logging');
    const { knex } = require('../../data/db');
    const urlUtils = require('../../../shared/url-utils').default;
    const IdentityTokenServiceWrapper = require('../identity-tokens');

    if (!IdentityTokenServiceWrapper.instance) {
      logging.error(`IdentityTokenService needs to be initialised before ActivityPubService`);
      return;
    }

    const siteUrl = new URL(urlUtils.getSiteUrl());

    ActivityPubServiceWrapper.instance = new ActivityPubService(
      knex,
      siteUrl,
      logging,
      IdentityTokenServiceWrapper.instance,
    );

    ActivityPubServiceWrapper.configureActivityPub();
  }
};
