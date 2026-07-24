import { DocumentDistributionMethod } from '@prisma/client';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_ENVELOPE_REMINDER_SETTINGS,
  MAX_REMINDERS_BEFORE_RESEND,
  MAX_REMINDER_WINDOW_DAYS,
  type TEnvelopeReminderSettings,
  resolveEffectiveReminderSettings,
  resolveNextReminderAt,
} from './envelope-reminder';

const ENABLED_SETTINGS: TEnvelopeReminderSettings = {
  sendAfter: { unit: 'day', amount: 5 },
  repeatEvery: { unit: 'day', amount: 2 },
};

const DISABLED_SETTINGS: TEnvelopeReminderSettings = {
  sendAfter: { disabled: true },
  repeatEvery: { disabled: true },
};

describe('resolveEffectiveReminderSettings', () => {
  it('inherits the Team/Organisation config when the document has no explicit settings', () => {
    const result = resolveEffectiveReminderSettings({
      distributionMethod: DocumentDistributionMethod.EMAIL,
      documentReminderSettings: null,
      inheritedReminderSettings: DEFAULT_ENVELOPE_REMINDER_SETTINGS,
    });

    expect(result).toEqual(DEFAULT_ENVELOPE_REMINDER_SETTINGS);
  });

  it('treats an undefined document config the same as inherit', () => {
    const result = resolveEffectiveReminderSettings({
      distributionMethod: DocumentDistributionMethod.EMAIL,
      documentReminderSettings: undefined,
      inheritedReminderSettings: ENABLED_SETTINGS,
    });

    expect(result).toEqual(ENABLED_SETTINGS);
  });

  it('resolves to disabled (null) when inheriting from a Team/Organisation with no reminder config', () => {
    const result = resolveEffectiveReminderSettings({
      distributionMethod: DocumentDistributionMethod.EMAIL,
      documentReminderSettings: null,
      inheritedReminderSettings: null,
    });

    expect(result).toBeNull();
  });

  it('honours an explicitly disabled inherited config', () => {
    const result = resolveEffectiveReminderSettings({
      distributionMethod: DocumentDistributionMethod.EMAIL,
      documentReminderSettings: null,
      inheritedReminderSettings: DISABLED_SETTINGS,
    });

    expect(result).toEqual(DISABLED_SETTINGS);
  });

  it('always prefers an explicit document config over the inherited default', () => {
    const result = resolveEffectiveReminderSettings({
      distributionMethod: DocumentDistributionMethod.EMAIL,
      documentReminderSettings: ENABLED_SETTINGS,
      inheritedReminderSettings: DISABLED_SETTINGS,
    });

    expect(result).toEqual(ENABLED_SETTINGS);
  });

  it('lets a document explicitly disable reminders even when the Team enables them', () => {
    const result = resolveEffectiveReminderSettings({
      distributionMethod: DocumentDistributionMethod.EMAIL,
      documentReminderSettings: DISABLED_SETTINGS,
      inheritedReminderSettings: ENABLED_SETTINGS,
    });

    expect(result).toEqual(DISABLED_SETTINGS);
  });

  it('never reminds manually distributed documents, regardless of settings', () => {
    const result = resolveEffectiveReminderSettings({
      distributionMethod: DocumentDistributionMethod.NONE,
      documentReminderSettings: ENABLED_SETTINGS,
      inheritedReminderSettings: ENABLED_SETTINGS,
    });

    expect(result).toBeNull();
  });
});

describe('resolveNextReminderAt', () => {
  const sentAt = new Date('2026-01-01T00:00:00.000Z');

  it('returns null when the effective config is disabled (null)', () => {
    const result = resolveNextReminderAt({
      config: null,
      sentAt,
      lastReminderSentAt: null,
      reminderCount: 0,
    });

    expect(result).toBeNull();
  });

  it('schedules the first reminder using sendAfter for an inherited enabled config', () => {
    const result = resolveNextReminderAt({
      config: DEFAULT_ENVELOPE_REMINDER_SETTINGS,
      sentAt,
      lastReminderSentAt: null,
      reminderCount: 0,
    });

    // sendAfter = 5 days
    expect(result).toEqual(new Date('2026-01-06T00:00:00.000Z'));
  });

  it('does not schedule a first reminder when sendAfter is disabled', () => {
    const result = resolveNextReminderAt({
      config: { sendAfter: { disabled: true }, repeatEvery: { unit: 'day', amount: 2 } },
      sentAt,
      lastReminderSentAt: null,
      reminderCount: 0,
    });

    expect(result).toBeNull();
  });

  it('stops repeating once repeatEvery is disabled', () => {
    const result = resolveNextReminderAt({
      config: { sendAfter: { unit: 'day', amount: 5 }, repeatEvery: { disabled: true } },
      sentAt,
      lastReminderSentAt: new Date('2026-01-06T00:00:00.000Z'),
      reminderCount: 1,
    });

    expect(result).toBeNull();
  });

  it('uses repeatEvery from the last reminder for subsequent reminders', () => {
    const lastReminderSentAt = new Date('2026-01-06T00:00:00.000Z');

    const result = resolveNextReminderAt({
      config: DEFAULT_ENVELOPE_REMINDER_SETTINGS,
      sentAt,
      lastReminderSentAt,
      reminderCount: 1,
    });

    // repeatEvery = 2 days after the last reminder
    expect(result).toEqual(new Date('2026-01-08T00:00:00.000Z'));
  });

  it('stops after the maximum number of automated reminders', () => {
    const result = resolveNextReminderAt({
      config: DEFAULT_ENVELOPE_REMINDER_SETTINGS,
      sentAt,
      lastReminderSentAt: new Date('2026-01-06T00:00:00.000Z'),
      reminderCount: MAX_REMINDERS_BEFORE_RESEND,
    });

    expect(result).toBeNull();
  });

  it('stops once the candidate falls outside the max reminder window', () => {
    // A weekly repeat that would land past the 30 day cap.
    const lastReminderSentAt = new Date(sentAt.getTime());
    lastReminderSentAt.setUTCDate(lastReminderSentAt.getUTCDate() + MAX_REMINDER_WINDOW_DAYS - 1);

    const result = resolveNextReminderAt({
      config: { sendAfter: { unit: 'day', amount: 1 }, repeatEvery: { unit: 'week', amount: 1 } },
      sentAt,
      lastReminderSentAt,
      reminderCount: 1,
    });

    expect(result).toBeNull();
  });
});
