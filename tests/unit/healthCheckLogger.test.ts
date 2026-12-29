const mockLogger = { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() };
const mockCheckDatabaseConnectivity = jest.fn();

jest.mock('../../src/utils/loggerHelper', () => jest.fn(() => mockLogger));
jest.mock('../../src/database/db', () => ({
  checkDatabaseConnectivity: () => mockCheckDatabaseConnectivity(),
}));
jest.mock('../../src/config/config', () => ({
  __esModule: true,
  default: { server: { healthCheckLogIntervalMs: 60 * 60 * 1000 } },
}));

import { runHealthCheck } from '../../src/utils/healthCheckLogger';
import { resetHealthCheckLogThrottle } from '../../src/utils/healthCheckLogThrottle';

const target = {
  domain: 'BACS' as const,
  key: 'bacs-health',
  file: 'bacsWebhookController.ts',
  method: 'BACSHealthCheck',
  service: 'bacs-webhook-receiver',
};

describe('runHealthCheck', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetHealthCheckLogThrottle();
  });

  it('returns 200 with the database status and logs a single healthy line', async () => {
    mockCheckDatabaseConnectivity.mockResolvedValue({ connected: true, latencyMs: 3 });

    const result = await runHealthCheck(target);
    await runHealthCheck(target);

    expect(result.statusCode).toBe(200);
    expect(result.body).toMatchObject({
      status: 'healthy',
      service: 'bacs-webhook-receiver',
      checks: { database: { status: 'up', latency_ms: 3 } },
    });
    expect(result.body.checks.database).not.toHaveProperty('error');
    expect(mockLogger.info).toHaveBeenCalledTimes(1);
    expect(mockLogger.info.mock.calls[0][0]).toMatch(
      /^\[BACS\]\[HEALTH\]\[HEALTH_CHECK\]\[HEALTHY\]\[bacsWebhookController\.ts\]\[BACSHealthCheck\] .*HttpStatus=200 .*nextLogWithinMs=3600000$/,
    );
  });

  it('returns 503 with the error and logs an unhealthy line when the database is down', async () => {
    mockCheckDatabaseConnectivity.mockResolvedValue({ connected: false, latencyMs: 5, error: 'connection refused' });

    const result = await runHealthCheck(target);

    expect(result.statusCode).toBe(503);
    expect(result.body).toMatchObject({
      status: 'unhealthy',
      checks: { database: { status: 'down', error: 'connection refused' } },
    });
    expect(mockLogger.error).toHaveBeenCalledTimes(1);
    expect(mockLogger.error.mock.calls[0][0]).toMatch(
      /^\[BACS\]\[HEALTH\]\[HEALTH_CHECK\]\[UNHEALTHY\].*HttpStatus=503 database=down error=connection refused .*nextLogWithinMs=300000$/,
    );
  });
});
