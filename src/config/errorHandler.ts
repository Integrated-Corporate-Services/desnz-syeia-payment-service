import { Express, Request, Response, NextFunction } from 'express';
import getLogger from '../utils/loggerHelper';
import { BACS_ROUTE_PREFIX, GOVPAY_ROUTE_PREFIX, resolveLogDomain } from '../utils/logDomain';

const logger = getLogger(module);

const FILE = 'errorHandler.ts';

export function registerErrorHandler(app: Express): void {
  app.use((req: Request, res: Response) => {
    logger.warn(`[${resolveLogDomain(req.path)}][HTTP][ROUTE_NOT_FOUND][${FILE}][notFoundHandler] route not found - method=${req.method} path=${req.path} HttpStatus=404`);
    
    res.status(404).json({ 
      error: 'Route not found',
      requestedPath: req.path,
      requestedUrl: req.url,
      method: req.method,
      availableRoutes: {
        govukPay: {
          health: `GET ${GOVPAY_ROUTE_PREFIX}/health`,
          webhook: `POST ${GOVPAY_ROUTE_PREFIX}/payment`,
        },
        uksbs: {
          health: `GET ${BACS_ROUTE_PREFIX}/health`,
          webhook: `POST ${BACS_ROUTE_PREFIX}/payments`,
        },
        general: {
          health: 'GET /health',
        },
      },
      hint: 'Check if the route path matches exactly (case-sensitive)',
    });
  });

  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      logger.warn(`[${resolveLogDomain(req.path)}][HTTP][INVALID_JSON][${FILE}][errorHandler] invalid JSON in request body - method=${req.method} path=${req.path} HttpStatus=400 error=${err.message}`);
      return res.status(400).json({ error: 'Invalid JSON in request body' });
    }

    // Handle other errors
    logger.error(`[${resolveLogDomain(req.path)}][HTTP][UNHANDLED_EXCEPTION][${FILE}][errorHandler] unhandled error - method=${req.method} path=${req.path} HttpStatus=500 error=${err.message}`, { stack: err.stack });
    res.status(500).json({ error: 'Internal server error' });
  });
}
