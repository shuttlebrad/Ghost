import { defineService } from '../../../support/define-service';
import { SlackPingService } from './slack-ping-service';

export default defineService('Slack ping', {
  create: () =>
    new SlackPingService({
      blogIcon: require('../../lib/image').blogIcon,
      logging: require('@tryghost/logging'),
      request: require('../../lib/request-external'),
      settingsCache: require('../../../shared/settings-cache'),
      urlService: require('../url'),
      urlUtils: require('../../../shared/url-utils').default,
    }),
  start: (service) => service.subscribeEvents(),
  // Deactivates event handling on stop.
  stop: (service) => service.unsubscribeEvents(),
});
