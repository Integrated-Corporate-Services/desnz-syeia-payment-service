import { getRequestContext } from '../middlewares/requestContext';

export type LogDomain = 'GOVPAY' | 'BACS' | 'SYSTEM';

export const GOVPAY_ROUTE_PREFIX = '/callback';
export const BACS_ROUTE_PREFIX = '/webhooks/bacs';

export function resolveLogDomain(path?: string): LogDomain {
  if (!path) return 'SYSTEM';
  if (path === BACS_ROUTE_PREFIX || path.startsWith(`${BACS_ROUTE_PREFIX}/`)) return 'BACS';
  if (path === GOVPAY_ROUTE_PREFIX || path.startsWith(`${GOVPAY_ROUTE_PREFIX}/`)) return 'GOVPAY';
  return 'SYSTEM';
}

export function getLogDomain(): LogDomain {
  return resolveLogDomain(getRequestContext()?.path);
}
