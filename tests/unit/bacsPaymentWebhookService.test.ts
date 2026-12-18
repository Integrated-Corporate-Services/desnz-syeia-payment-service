jest.mock('../../src/repositories/paymentWebhookRepository', () => ({
  createWebhook: jest.fn(),
}));

import { processBACSWebhook, resolveWebhookStatus } from '../../src/services/bacsPaymentWebhookService';
import * as paymentWebhookRepository from '../../src/repositories/paymentWebhookRepository';
import { WEBHOOK_STATUS_PENDING, WEBHOOK_STATUS_FAILED } from '../../src/constants/bacs.constants';
import { BACSWebhookPayload } from '../../src/types/bacsWebhook.types';

const createWebhook = paymentWebhookRepository.createWebhook as jest.Mock;

function buildEvent(status: string): BACSWebhookPayload {
  return {
    event: {
      eventId: '83e9c23c-8ee9-4390-889f-a608c1efc6c9',
      eventType: 'PAYMENT_STATUS_UPDATE',
      eventVersion: '1.0',
      occurredAt: '2026-09-11T10:30:00.000Z',
      source: 'PARTNER-SYSTEM',
    },
    callback: {
      deliveryId: 'b302065e-4e37-46a2-be6f-3b1c15e7da78',
      attemptNumber: 1,
    },
    payment: {
      paymentReference: 'INV01/NWL00045',
    },
    detail: {
      status,
      amount: 125000,
      currency: 'GBP',
      paymentDate: '2026-09-11',
      bacsReference: 'TRF20260613001',
    },
  };
}

describe('processBACSWebhook', () => {
  beforeEach(() => {
    createWebhook.mockReset();
    createWebhook.mockResolvedValue({ isDuplicate: false });
  });

  it('stores processing status pending and keeps PAID in the raw payload', async () => {
    const event = buildEvent('PAID');
    const raw = JSON.stringify(event);

    const result = await processBACSWebhook(
      event.event.eventId,
      event.payment.paymentReference,
      event,
      raw,
      'corr-1',
    );

    expect(result.success).toBe(true);
    expect(createWebhook).toHaveBeenCalledTimes(1);
    const stored = createWebhook.mock.calls[0][0];
    expect(stored.status).toBe(WEBHOOK_STATUS_PENDING);
    expect(stored.status).toBe('pending');
    expect(stored.raw_payload.detail.status).toBe('PAID');
    expect(stored.webhook_id).toBe(event.event.eventId);
  });

  it('stores processing status pending when the payment status is FAILED', async () => {
    const event = buildEvent('FAILED');
    const raw = JSON.stringify(event);

    await processBACSWebhook(
      event.event.eventId,
      event.payment.paymentReference,
      event,
      raw,
      'corr-2',
    );

    const stored = createWebhook.mock.calls[0][0];
    expect(stored.status).toBe('pending');
    expect(stored.raw_payload.detail.status).toBe('FAILED');
  });

  it('stores processing status failed when the payment reference format is invalid', async () => {
    const event = buildEvent('PAID');
    event.payment.paymentReference = 'INV01/CPO00045';
    const raw = JSON.stringify(event);

    const result = await processBACSWebhook(
      event.event.eventId,
      event.payment.paymentReference,
      event,
      raw,
      'corr-3',
    );

    expect(result.success).toBe(true);
    const stored = createWebhook.mock.calls[0][0];
    expect(stored.status).toBe(WEBHOOK_STATUS_FAILED);
    expect(stored.raw_payload.payment.paymentReference).toBe('INV01/CPO00045');
  });
});

describe('resolveWebhookStatus', () => {
  it.each(['INV01/NWL00780', 'INV02/NWL00780', 'INV01/S3700080', 'INV02/S3700080'])(
    'returns pending for %s',
    (paymentReference) => {
      expect(resolveWebhookStatus(paymentReference)).toBe(WEBHOOK_STATUS_PENDING);
    },
  );

  it.each([
    'INV01/CPO00780',
    'inv01/NWL00780',
    'INV1/NWL00780',
    'INV01-NWL00780',
    'INV01/NWL0078',
    'INV01/NWL0078X',
    'INV01/S370008',
    'INV01/S3800080',
    ' INV01/NWL0078',
    'PAY-SIG-001',
  ])('returns failed for %s', (paymentReference) => {
    expect(resolveWebhookStatus(paymentReference)).toBe(WEBHOOK_STATUS_FAILED);
  });
});
