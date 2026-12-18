import { bacsWebhookSchema } from '../../src/validators/bacsWebhookSchema';
import {
  ERROR_CURRENCY_INVALID,
  ERROR_PAYMENT_REFERENCE_LENGTH,
  ERROR_PAYMENT_DATE_NOT_REAL,
  ERROR_OCCURRED_AT_NOT_REAL,
} from '../../src/constants/bacs.constants';

function buildPayload(
  overrides: { currency?: string; paymentReference?: string; paymentDate?: string; occurredAt?: string } = {},
) {
  return {
    event: {
      eventId: '83e9c23c-8ee9-4390-889f-a608c1efc6c9',
      eventType: 'PAYMENT_STATUS_UPDATE',
      eventVersion: '1.0',
      occurredAt: overrides.occurredAt ?? '2026-09-11T10:30:00.000Z',
      source: 'PARTNER-SYSTEM',
    },
    callback: {
      deliveryId: 'b302065e-4e37-46a2-be6f-3b1c15e7da78',
      attemptNumber: 1,
    },
    payment: {
      paymentReference: overrides.paymentReference ?? 'INV01/NWL00045',
    },
    detail: {
      status: 'PAID',
      amount: 125000,
      currency: overrides.currency ?? 'GBP',
      paymentDate: overrides.paymentDate ?? '2026-09-11',
      bacsReference: 'TRF20260613001',
    },
  };
}

describe('bacsWebhookSchema currency', () => {
  it('accepts GBP', () => {
    expect(bacsWebhookSchema.validate(buildPayload({ currency: 'GBP' })).error).toBeUndefined();
  });

  it.each(['USD', 'EUR', 'JPY', 'gbp'])('rejects %s', (currency) => {
    const { error } = bacsWebhookSchema.validate(buildPayload({ currency }));
    expect(error?.details.map((detail) => detail.message)).toContain(ERROR_CURRENCY_INVALID);
  });
});

describe('bacsWebhookSchema paymentReference length', () => {
  it.each(['INV01/NWL00780', 'INV02/NWL00780', 'INV01/S3700080', 'INV02/S3700080'])(
    'accepts %s',
    (paymentReference) => {
      expect(bacsWebhookSchema.validate(buildPayload({ paymentReference })).error).toBeUndefined();
    },
  );

  it('accepts a 14 character reference that does not match the format', () => {
    expect(bacsWebhookSchema.validate(buildPayload({ paymentReference: 'INV01/CPO00780' })).error).toBeUndefined();
  });

  it.each(['INV01/NWL007801', 'INV01/NWL00780-EXTRA', 'R'.repeat(100)])('rejects %s as too long', (paymentReference) => {
    const { error } = bacsWebhookSchema.validate(buildPayload({ paymentReference }));
    expect(error?.details.map((detail) => detail.message)).toContain(ERROR_PAYMENT_REFERENCE_LENGTH);
  });
});

describe('bacsWebhookSchema paymentDate', () => {
  it.each(['2026-10-07', '2028-02-29', '2026-12-31'])('accepts %s', (paymentDate) => {
    expect(bacsWebhookSchema.validate(buildPayload({ paymentDate })).error).toBeUndefined();
  });

  it.each(['2026-13-45', '2026-02-29', '2026-04-31', '2026-00-10', '2026-01-00'])('rejects %s', (paymentDate) => {
    const { error } = bacsWebhookSchema.validate(buildPayload({ paymentDate }));
    expect(error?.details.map((detail) => detail.message)).toContain(ERROR_PAYMENT_DATE_NOT_REAL);
  });
});

describe('bacsWebhookSchema occurredAt', () => {
  it.each(['2026-12-18T14:19:39.101Z', '2026-12-18T23:59:59Z', '2028-02-29T00:00:00.000Z'])('accepts %s', (occurredAt) => {
    expect(bacsWebhookSchema.validate(buildPayload({ occurredAt })).error).toBeUndefined();
  });

  it.each([
    '2026-99-99T99:99:99Z',
    '2026-12-18T24:00:00Z',
    '2026-12-18T10:60:00Z',
    '2026-12-18T10:00:60Z',
    '2026-02-30T10:00:00.000Z',
  ])('rejects %s', (occurredAt) => {
    const { error } = bacsWebhookSchema.validate(buildPayload({ occurredAt }));
    expect(error?.details.map((detail) => detail.message)).toContain(ERROR_OCCURRED_AT_NOT_REAL);
  });
});
