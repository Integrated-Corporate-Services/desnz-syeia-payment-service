import getLogger from './loggerHelper';
import { LogDomain } from './logDomain';
import { healthCheckLogIntervalMs, shouldLogHealthCheckResult } from './healthCheckLogThrottle';
import { checkDatabaseConnectivity } from '../database/db';
import { HTTP_STATUS } from '../constants/error.constants';

const logger = getLogger(module);

export interface HealthCheckLogEntry {
  domain: LogDomain;
  key: string;
  file: string;
  method: string;
  service: string;
  healthy: boolean;
  databaseLatencyMs?: number;
  error?: string;
  durationMs: number;
}

export interface HealthCheckTarget {
  domain: LogDomain;
  key: string;
  file: string;
  method: string;
  service: string;
}

export interface HealthCheckResponse {
  statusCode: number;
  body: {
    status: 'healthy' | 'unhealthy';
    service: string;
    timestamp: string;
    checks: { database: { status: 'up' | 'down'; latency_ms?: number; error?: string } };
  };
}

export function logHealthCheckResult(entry: HealthCheckLogEntry): void {
  if (!shouldLogHealthCheckResult(entry.key, entry.healthy)) return;

  const prefix = `[${entry.domain}][HEALTH][HEALTH_CHECK]`;
  const location = `[${entry.file}][${entry.method}]`;
  const common = `service=${entry.service} databaseLatencyMs=${entry.databaseLatencyMs ?? 'n/a'} durationMs=${entry.durationMs} nextLogWithinMs=${healthCheckLogIntervalMs(entry.healthy)}`;

  if (entry.healthy) {
    logger.info(`${prefix}[HEALTHY]${location} health check passed - HttpStatus=${HTTP_STATUS.OK} database=up ${common}`);
    return;
  }
  logger.error(`${prefix}[UNHEALTHY]${location} health check failed - HttpStatus=${HTTP_STATUS.SERVICE_UNAVAILABLE} database=down error=${entry.error ?? 'unknown'} ${common}`);
}

export async function runHealthCheck(target: HealthCheckTarget): Promise<HealthCheckResponse> {
  const start = Date.now();
  const dbCheck = await checkDatabaseConnectivity();

  logHealthCheckResult({
    ...target,
    healthy: dbCheck.connected,
    databaseLatencyMs: dbCheck.latencyMs,
    error: dbCheck.error,
    durationMs: Date.now() - start,
  });

  return {
    statusCode: dbCheck.connected ? HTTP_STATUS.OK : HTTP_STATUS.SERVICE_UNAVAILABLE,
    body: {
      status: dbCheck.connected ? 'healthy' : 'unhealthy',
      service: target.service,
      timestamp: new Date().toISOString(),
      checks: {
        database: {
          status: dbCheck.connected ? 'up' : 'down',
          latency_ms: dbCheck.latencyMs,
          ...(dbCheck.error && { error: dbCheck.error }),
        },
      },
    },
  };
}
