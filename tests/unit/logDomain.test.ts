import { resolveLogDomain, getLogDomain } from '../../src/utils/logDomain';
import { requestContextStorage } from '../../src/middlewares/requestContext';

describe('resolveLogDomain', () => {
  it.each(['/callback/health', '/callback/payment', '/callback'])('returns GOVPAY for %s', (path) => {
    expect(resolveLogDomain(path)).toBe('GOVPAY');
  });

  it.each(['/webhooks/bacs/payments', '/webhooks/bacs/health', '/webhooks/bacs'])('returns BACS for %s', (path) => {
    expect(resolveLogDomain(path)).toBe('BACS');
  });

  it.each([undefined, '', '/health', '/webhooks/payments/payment', '/callbacks', '/webhooks/bacsx'])(
    'returns SYSTEM for %s',
    (path) => {
      expect(resolveLogDomain(path)).toBe('SYSTEM');
    },
  );
});

describe('getLogDomain', () => {
  it('returns SYSTEM outside a request', () => {
    expect(getLogDomain()).toBe('SYSTEM');
  });

  it('uses the path of the current request', () => {
    const context = { path: '/webhooks/bacs/payments' } as never;
    expect(requestContextStorage.run(context, () => getLogDomain())).toBe('BACS');
  });
});
