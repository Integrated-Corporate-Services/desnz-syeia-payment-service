import {
  isHealthCheckPath,
  resetHealthCheckLogThrottle,
  shouldLogHealthCheck,
} from '../../src/utils/healthCheckLogThrottle';

const ONE_HOUR_MS = 60 * 60 * 1000;

describe('shouldLogHealthCheck', () => {
  beforeEach(() => resetHealthCheckLogThrottle());

  it('logs the first health check', () => {
    expect(shouldLogHealthCheck('bacs-health', 1_000, ONE_HOUR_MS)).toBe(true);
  });

  it('skips health checks inside the interval', () => {
    shouldLogHealthCheck('bacs-health', 1_000, ONE_HOUR_MS);
    expect(shouldLogHealthCheck('bacs-health', 2_000, ONE_HOUR_MS)).toBe(false);
    expect(shouldLogHealthCheck('bacs-health', 1_000 + ONE_HOUR_MS - 1, ONE_HOUR_MS)).toBe(false);
  });

  it('logs again once the interval has passed', () => {
    shouldLogHealthCheck('bacs-health', 1_000, ONE_HOUR_MS);
    expect(shouldLogHealthCheck('bacs-health', 1_000 + ONE_HOUR_MS, ONE_HOUR_MS)).toBe(true);
    expect(shouldLogHealthCheck('bacs-health', 1_000 + ONE_HOUR_MS + 1, ONE_HOUR_MS)).toBe(false);
  });

  it('tracks each key separately', () => {
    shouldLogHealthCheck('bacs-health', 1_000, ONE_HOUR_MS);
    expect(shouldLogHealthCheck('govpay-health', 2_000, ONE_HOUR_MS)).toBe(true);
  });

  it('defaults to a one hour interval from config', () => {
    shouldLogHealthCheck('default-interval', 0);
    expect(shouldLogHealthCheck('default-interval', ONE_HOUR_MS - 1)).toBe(false);
    expect(shouldLogHealthCheck('default-interval', ONE_HOUR_MS)).toBe(true);
  });
});

describe('isHealthCheckPath', () => {
  it.each(['/health', '/webhooks/bacs/health', '/callback/health'])('treats %s as a health check', (path) => {
    expect(isHealthCheckPath(path)).toBe(true);
  });

  it.each(['/webhooks/bacs/payments', '/callback/payment', '/healthy', '/health/details'])(
    'does not treat %s as a health check',
    (path) => {
      expect(isHealthCheckPath(path)).toBe(false);
    },
  );
});
