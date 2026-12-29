import config from '../config/config';

const HEALTH_CHECK_PATH_SUFFIX = '/health';
export const UNHEALTHY_LOG_INTERVAL_MS = 5 * 60 * 1000;

interface HealthLogState {
  healthy: boolean;
  lastLoggedAt: number;
}

const lastResult = new Map<string, HealthLogState>();

export function isHealthCheckPath(path: string): boolean {
  return path === HEALTH_CHECK_PATH_SUFFIX || path.endsWith(HEALTH_CHECK_PATH_SUFFIX);
}

export function healthCheckLogIntervalMs(healthy: boolean): number {
  return healthy ? config.server.healthCheckLogIntervalMs : UNHEALTHY_LOG_INTERVAL_MS;
}

export function shouldLogHealthCheckResult(
  key: string,
  healthy: boolean,
  now: number = Date.now(),
  intervalMs: number = healthCheckLogIntervalMs(healthy)
): boolean {
  const previous = lastResult.get(key);
  if (previous && previous.healthy === healthy && now - previous.lastLoggedAt < intervalMs) {
    return false;
  }
  lastResult.set(key, { healthy, lastLoggedAt: now });
  return true;
}

export function resetHealthCheckLogThrottle(): void {
  lastResult.clear();
}
