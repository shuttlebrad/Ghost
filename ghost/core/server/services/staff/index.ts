import fs from 'node:fs';
import path from 'node:path';
import { defineService } from '../../../support/define-service';
import { createStaffEmailTemplateFiles } from './email-template-files';

const TEMPLATE_DIRECTORY = path.join(__dirname, 'email-templates');

export default defineService('Staff', () => {
  const StaffService = require('./staff-service');
  const logging = require('@tryghost/logging');
  const labs = require('../../../shared/labs');
  const models = require('../../models');
  const memberAttribution = require('../member-attribution').default;
  const { GhostMailer } = require('../../lib/mail');
  const settingsCache = require('../../../shared/settings-cache');
  const urlUtils = require('../../../shared/url-utils').default;
  const { blogIcon } = require('../../lib/image');
  const settingsHelpers = require('../settings-helpers');

  const service = new StaffService({
    logging,
    models,
    mailer: new GhostMailer(),
    settingsHelpers,
    settingsCache,
    urlUtils,
    blogIcon,
    // Boot awaits member attribution first; Staff keeps this instance.
    memberAttributionService: memberAttribution.service,
    labs,
    // Reads are confined to the fixed staff template files in this directory.
    templateFiles: createStaffEmailTemplateFiles({
      readFile: (file) => fs.promises.readFile(path.join(TEMPLATE_DIRECTORY, file), 'utf8'),
      readFileSync: (file) => fs.readFileSync(path.join(TEMPLATE_DIRECTORY, file), 'utf8'),
    }),
  });

  return service;
});
