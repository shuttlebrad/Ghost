import { defineService } from '../../../support/define-service';
import { IndexNowPingService } from './indexnow-ping-service';

export default defineService('IndexNow', {
  create: () =>
    new IndexNowPingService({
      settingsCache: require('../../../shared/settings-cache'),
      config: require('../../../shared/config'),
      urlService: require('../url'),
      urlUtils: require('../../../shared/url-utils').default,
      request: require('@tryghost/request'),
      logging: require('@tryghost/logging'),
    }),
  start: (service) => service.start(),
  stop: (service) => service.stop(),
});
