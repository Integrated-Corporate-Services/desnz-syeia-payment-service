import { Request, Response, NextFunction } from 'express';
import getLogger from '../utils/loggerHelper';
import { getRequestContext } from './requestContext';
import { isHealthCheckPath } from '../utils/healthCheckLogThrottle';
import { resolveLogDomain } from '../utils/logDomain';

const logger = getLogger(module);

const EXCLUDED_PATHS = ['/health', '/metrics', '/ping'];

const FILE = 'httpLogging.ts';

export function httpLoggingMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (EXCLUDED_PATHS.includes(req.path) || isHealthCheckPath(req.path)) {
    return next();
  }

  const startTime = getRequestContext()?.start_time || Date.now();
  const path = req.originalUrl.split('?')[0];
  const domain = resolveLogDomain(path);
  res.once('close', () => {
    const durationMs = Date.now() - startTime;
    if (!res.writableFinished) {
      logger.warn(`[${domain}][HTTP][REQUEST_ABORTED][${FILE}][httpLoggingMiddleware] client closed the connection before the response was sent - method=${req.method} path=${path} durationMs=${durationMs}`);
      return;
    }
    const line = `[${domain}][HTTP][REQUEST_COMPLETED][${FILE}][httpLoggingMiddleware] request completed - method=${req.method} path=${path} HttpStatus=${res.statusCode} durationMs=${durationMs}`;
    if (res.statusCode >= 500) {
      logger.error(line);
    } else if (res.statusCode >= 400) {
      logger.warn(line);
    } else {
      logger.info(line);
    }
  });

  next();
}
