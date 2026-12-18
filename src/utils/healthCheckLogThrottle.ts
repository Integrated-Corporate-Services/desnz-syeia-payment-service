import config from '../config/config';

const HEALTH_CHECK_PATH_SUFFIX = '/health';

const lastLoggedAt = new Map<string, number>();

export function isHealthCheckPath(path: string): boolean {
  return path === HEALTH_CHECK_PATH_SUFFIX || path.endsWith(HEALTH_CHECK_PATH_SUFFIX);
}

export function shouldLogHealthCheck(
  key: string,
  now: number = Date.now(),
  intervalMs: number = config.server.healthCheckLogIntervalMs
): boolean {
  const previous = lastLoggedAt.get(key);
  if (previous !== undefined && now - previous < intervalMs) {
    return false;
  }
  lastLoggedAt.set(key, now);
  return true;
}

export function resetHealthCheckLogThrottle(): void {
  lastLoggedAt.clear();
}
