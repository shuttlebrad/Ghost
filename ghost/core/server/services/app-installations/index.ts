import type { Knex } from 'knex';
import { z } from 'zod';
import errors from '@tryghost/errors';
import logging from '@tryghost/logging';
import { defineService } from '../../../support/define-service';
import config from '../../../shared/config';
import type { GhostEventBus } from '../../../shared/event-bus';
import type { RequestContext } from '../../../shared/request-context';
import urlUtils from '../../../shared/url-utils';
import type { AppInstallationChange } from './changes';
import { AppChangesApprovedEvent, AppInstalledEvent, AppUninstalledEvent } from './events';
import { createAppFetcher } from './fetch-from-app';
import { createIconFetcher } from './fetch-icon';
import { createIdentityChecker, readTrustedOrigins } from './identity-check';
import { createManifestLoader } from './load-manifest';
import { AppInstallationsService } from './service';

export type { InstallationAccess } from './app-installations-repository';
export type { Installation, InstallationWithHistory } from './codec';
export type { AppInstallation } from './serializers';
export type { AppInstallationPreview, AppSession, AppSessionToken } from './service';

/**
 * The apps slice of config, parsed here as the config guide asks of a feature's keys.
 *
 * - `localhostAlias` is set when Ghost runs in a container in development, where
 *   `localhost` is the container rather than the developer's machine. Ignored anywhere
 *   else.
 * - `trustedOrigins` lists the origins the site trusts to skip the challenge. It's read at
 *   boot, so an entry that isn't an origin stops Ghost starting instead of failing every
 *   app.
 */
/** A config entry as an error shows it, which is logged, so without a URL's credentials. */
function shown(entry: unknown): string {
  if (typeof entry !== 'string') {
    return JSON.stringify(entry);
  }
  const url = URL.parse(entry);
  if (!url) {
    // One the URL parser refuses can still start with credentials, up to an `@`.
    return JSON.stringify(entry.replace(/^([^/?#]*\/\/)?[^/?#]*@/, '$1'));
  }
  if (url.username || url.password) {
    url.username = '';
    url.password = '';
    return JSON.stringify(url.href);
  }
  return JSON.stringify(entry);
}

const AppsConfig = z.object({
  localhostAlias: z.string().min(1).nullable().default(null),
  trustedOrigins: z
    .unknown()
    .default([])
    .transform((entries, ctx) => {
      const read = readTrustedOrigins(entries);
      if (!read.success) {
        ctx.addIssue({
          code: 'custom',
          message: `Expected a list of origins, such as https://app.example.com, not ${shown(read.entry)}`,
        });
        return z.NEVER;
      }
      return read.origins;
    }),
});

function appsConfig() {
  const parsed = AppsConfig.safeParse(config.get('apps') ?? {});
  if (!parsed.success) {
    throw new errors.InternalServerError({
      message: 'The apps config is not valid.',
      code: 'APP_CONFIG_INVALID',
      context: z.prettifyError(parsed.error),
    });
  }
  return parsed.data;
}

// Localhost manifest URLs, and the alias they are fetched through, are for development only.
const isDevelopment = () => config.get('env') === 'development';

function localhostAlias(): string | null {
  if (!isDevelopment()) {
    return null;
  }
  return appsConfig().localhostAlias;
}

function emitAppInstallationChange(
  eventBus: GhostEventBus,
  trx: Knex.Transaction,
  context: RequestContext,
  change: AppInstallationChange,
): Promise<void> {
  switch (change.type) {
    case 'AppInstalled':
      return eventBus.emitInTransaction(
        AppInstalledEvent,
        { type: change.type, verb: 'added', next: change.next },
        { transacting: trx, context },
      );
    case 'AppChangesApproved':
      return eventBus.emitInTransaction(
        AppChangesApprovedEvent,
        {
          type: change.type,
          verb: 'edited',
          previous: change.previous,
          next: change.next,
          approvedManifest: change.approvedManifest,
        },
        { transacting: trx, context },
      );
    case 'AppUninstalled':
      return eventBus.emitInTransaction(
        AppUninstalledEvent,
        {
          type: change.type,
          verb: 'edited',
          previous: change.previous,
          next: change.next,
        },
        { transacting: trx, context },
      );
  }
}

// Constructed by init() at boot, not at import: knex and the event bus are only available once
// boot has connected the database and initialized the bus.
export default defineService('App Installations', () => {
  // Checked now, so a mistake in it is found at boot. It's still read per use, as tests
  // change config.
  appsConfig();
  const { knex } = require('../../data/db');
  const eventBus: GhostEventBus = require('../../../shared/event-bus').getInstance();
  const externalRequest = require('../../lib/request-external');
  const auth = require('../../auth');

  const fetchFromApp = createAppFetcher({
    request: externalRequest,
    getLocalhostAlias: localhostAlias,
  });
  // Read per use, not once at boot: it's config, which tests change.
  const getManifestRules = () => ({
    ghostUrls: [urlUtils.urlFor('home', true), urlUtils.urlFor('admin', true)],
    allowLocalhost: isDevelopment(),
  });

  return new AppInstallationsService({
    knex,
    // Each change is emitted in the command's transaction so staff history commits or rolls back with it.
    onAppInstallationUpdated: (trx, context, change) =>
      emitAppInstallationChange(eventBus, trx, context, change),
    loadManifest: createManifestLoader({ fetchFromApp, logging, getManifestRules }),
    identity: createIdentityChecker({
      fetchFromApp,
      logging,
      // Read per check, not once at boot: it's config, which tests change.
      getTrustConfig: () => ({
        trustedOrigins: appsConfig().trustedOrigins,
        trustLoopback: isDevelopment(),
      }),
      getManifestRules,
    }),
    fetchIcon: createIconFetcher({ fetchFromApp, logging }),
    // Better Auth's OAuth provider issues app tokens; it says whether it can on this site
    appTokens: auth.appTokens,
    logging,
  });
});
