import { AppManifestSchema } from '@tryghost/app-contracts/manifest';
import { z } from 'zod';
import { defineEvent, type EventPayload } from '#support/events';
import type { Installation } from './codec';
import { AppInstallationStatus } from './schema';

const InstallationSchema = z.object({
  id: z.string(),
  app_id: z.string(),
  identity_key_thumbprint: z.string(),
  status: AppInstallationStatus,
  manifest_id: z.string(),
  pending_manifest_id: z.string().nullable(),
  revision: z.number().int().nonnegative(),
  created_at: z.date(),
  updated_at: z.date().nullable(),
  manifest_url: z.string(),
  manifest: AppManifestSchema,
  icon_data_url: z.string().nullable(),
}) satisfies z.ZodType<Installation>;

export const AppInstalledEvent = defineEvent({
  name: 'app_installation.installed',
  transactional: true,
  schema: z.object({
    type: z.literal('AppInstalled'),
    verb: z.literal('added'),
    next: InstallationSchema,
  }),
});

export type AppInstalledEventPayload = EventPayload<typeof AppInstalledEvent>;

export const AppChangesApprovedEvent = defineEvent({
  name: 'app_installation.changes_approved',
  transactional: true,
  schema: z.object({
    type: z.literal('AppChangesApproved'),
    verb: z.literal('edited'),
    previous: InstallationSchema,
    next: InstallationSchema,
    approvedManifest: z.object({
      id: z.string(),
      name: z.string(),
    }),
  }),
});

export type AppChangesApprovedEventPayload = EventPayload<typeof AppChangesApprovedEvent>;

export const AppUninstalledEvent = defineEvent({
  name: 'app_installation.uninstalled',
  transactional: true,
  schema: z.object({
    type: z.literal('AppUninstalled'),
    verb: z.literal('edited'),
    previous: InstallationSchema,
    next: InstallationSchema,
  }),
});

export type AppUninstalledEventPayload = EventPayload<typeof AppUninstalledEvent>;
