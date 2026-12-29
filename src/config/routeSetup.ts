import { Express, Request, Response } from 'express';
import callbackRoutes from '../routes/callback';
import bacsWebhookRoutes from '../routes/bacsWebhook';
import { HTTP_STATUS } from '../constants/error.constants';
import { BACS_ROUTE_PREFIX, GOVPAY_ROUTE_PREFIX } from '../utils/logDomain';

export function registerRoutes(app: Express): void {
  app.use(GOVPAY_ROUTE_PREFIX, callbackRoutes);
  app.use(BACS_ROUTE_PREFIX, bacsWebhookRoutes);

  app.get('/health', async (req: Request, res: Response) => {
    const { checkDatabaseConnectivity } = require('../database/db');
    
    const health: any = {
      status: 'healthy',
      service: 'callback-service',
      timestamp: new Date().toISOString(),
      checks: {},
    };

    try {
      const dbCheck = await checkDatabaseConnectivity();
      health.checks.database = {
        status: dbCheck.connected ? 'up' : 'down',
        latency_ms: dbCheck.latencyMs,
      };

      if (dbCheck.error) {
        health.checks.database.error = dbCheck.error;
      }

      if (!dbCheck.connected) {
        health.status = 'unhealthy';
        return res.status(HTTP_STATUS.SERVICE_UNAVAILABLE).json(health);
      }
    } catch (error) {
      health.status = 'unhealthy';
      health.checks.database = {
        status: 'down',
        error: error instanceof Error ? error.message : 'Unknown error',
      };
      return res.status(HTTP_STATUS.SERVICE_UNAVAILABLE).json(health);
    }

    res.json(health);
  });
}
