import { z } from 'zod';

/**
 * Attribution object passed on member-created and subscription-activated events.
 * Uses nullable/optional string fields without transforms or defaults so payloads
 * are validated and delivered as-is (Ruling 10).
 */
export const EventAttributionSchema = z.object({
  id: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  type: z.string().nullable().optional(),
  referrerSource: z.string().nullable().optional(),
  referrerMedium: z.string().nullable().optional(),
  referrerUrl: z.string().nullable().optional(),
  utmSource: z.string().nullable().optional(),
  utmMedium: z.string().nullable().optional(),
  utmCampaign: z.string().nullable().optional(),
  utmTerm: z.string().nullable().optional(),
  utmContent: z.string().nullable().optional(),
});

export type EventAttribution = z.infer<typeof EventAttributionSchema>;
