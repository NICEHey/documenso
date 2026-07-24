import { DocumentDistributionMethod } from '@prisma/client';

import {
  type TEnvelopeReminderSettings,
  resolveEffectiveReminderSettings,
} from '../../constants/envelope-reminder';
import { getTeamSettings } from '../team/get-team-settings';

/**
 * Resolve the effective reminder configuration for an envelope, applying the
 * Team/Organisation inheritance rule when the document itself has no explicit
 * `reminderSettings` (the envelope editor stores an empty value to mean
 * "inherit the default").
 *
 * This is the single source of truth for reminder inheritance so the first
 * send, the recompute-on-settings-change path and the reminder job all resolve
 * the same effective config instead of duplicating the derivation rules.
 *
 * Returns the effective settings, or `null` when reminders are disabled.
 */
export const resolveEnvelopeReminderSettings = async (options: {
  teamId: number;
  distributionMethod: DocumentDistributionMethod;
  documentReminderSettings: unknown;
}): Promise<TEnvelopeReminderSettings | null> => {
  const { teamId, distributionMethod, documentReminderSettings } = options;

  // Manually distributed documents never send reminders; short-circuit so we
  // don't pay for the derived-settings fetch.
  if (distributionMethod === DocumentDistributionMethod.NONE) {
    return null;
  }

  // Only resolve the inherited default when the document actually inherits.
  let inheritedReminderSettings: unknown = null;

  if (documentReminderSettings === null || documentReminderSettings === undefined) {
    const teamSettings = await getTeamSettings({ teamId });

    inheritedReminderSettings = teamSettings.reminderSettings;
  }

  return resolveEffectiveReminderSettings({
    distributionMethod,
    documentReminderSettings,
    inheritedReminderSettings,
  });
};
