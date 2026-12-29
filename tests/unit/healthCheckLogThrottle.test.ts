jest.mock('../../src/config/config', () => ({
  __esModule: true,
  default: { server: { healthCheckLogIntervalMs: 60 * 60 * 1000 } },
}));

import {
  UNHEALTHY_LOG_INTERVAL_MS,
  healthCheckLogIntervalMs,
  isHealthCheckPath,
  resetHealthCheckLogThrottle,
  shouldLogHealthCheckResult,
} from '../../src/utils/healthCheckLogThrottle';

const ONE_HOUR_MS = 60 * 60 * 1000;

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

describe('shouldLogHealthCheckResult', () => {
  beforeEach(() => resetHealthCheckLogThrottle());

  it('logs healthy checks at most once per hour, 24 times a day', () => {
    let logged = 0;
    for (let t = 0; t < 24 * ONE_HOUR_MS; t += 10_000) {
      if (shouldLogHealthCheckResult('govpay-health', true, t, ONE_HOUR_MS)) logged++;
    }
    expect(logged).toBe(24);
  });

  it('logs straight away when the result changes and then throttles again', () => {
    expect(shouldLogHealthCheckResult('govpay-health', true, 0, ONE_HOUR_MS)).toBe(true);
    expect(shouldLogHealthCheckResult('govpay-health', false, 10_000, ONE_HOUR_MS)).toBe(true);
    expect(shouldLogHealthCheckResult('govpay-health', false, 20_000, ONE_HOUR_MS)).toBe(false);
    expect(shouldLogHealthCheckResult('govpay-health', true, 30_000, ONE_HOUR_MS)).toBe(true);
    expect(shouldLogHealthCheckResult('govpay-health', true, 40_000, ONE_HOUR_MS)).toBe(false);
  });

  it('logs a continuing failure again once the interval has passed', () => {
    shouldLogHealthCheckResult('bacs-health', false, 0, ONE_HOUR_MS);
    expect(shouldLogHealthCheckResult('bacs-health', false, ONE_HOUR_MS - 1, ONE_HOUR_MS)).toBe(false);
    expect(shouldLogHealthCheckResult('bacs-health', false, ONE_HOUR_MS, ONE_HOUR_MS)).toBe(true);
  });

  it('uses the configured interval for healthy results by default', () => {
    expect(healthCheckLogIntervalMs(true)).toBe(ONE_HOUR_MS);
    shouldLogHealthCheckResult('govpay-health', true, 0);
    expect(shouldLogHealthCheckResult('govpay-health', true, ONE_HOUR_MS - 1)).toBe(false);
    expect(shouldLogHealthCheckResult('govpay-health', true, ONE_HOUR_MS)).toBe(true);
  });

  it('repeats a continuing failure every five minutes by default', () => {
    expect(healthCheckLogIntervalMs(false)).toBe(UNHEALTHY_LOG_INTERVAL_MS);
    let logged = 0;
    for (let t = 0; t < ONE_HOUR_MS; t += 10_000) {
      if (shouldLogHealthCheckResult('bacs-health', false, t)) logged++;
    }
    expect(logged).toBe(12);
  });

  it('tracks each key separately', () => {
    shouldLogHealthCheckResult('govpay-health', true, 0, ONE_HOUR_MS);
    expect(shouldLogHealthCheckResult('bacs-health', true, 1, ONE_HOUR_MS)).toBe(true);
  });
});
