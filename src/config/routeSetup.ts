import { Express, Request, Response } from 'express';
import callbackRoutes from '../routes/callback';
import bacsWebhookRoutes from '../routes/bacsWebhook';
import { runHealthCheck } from '../utils/healthCheckLogger';
import { BACS_ROUTE_PREFIX, GOVPAY_ROUTE_PREFIX } from '../utils/logDomain';

export function registerRoutes(app: Express): void {
  app.use(GOVPAY_ROUTE_PREFIX, callbackRoutes);
  app.use(BACS_ROUTE_PREFIX, bacsWebhookRoutes);

  app.get('/health', async (_req: Request, res: Response) => {
    const { statusCode, body } = await runHealthCheck({
      domain: 'SYSTEM',
      key: 'system-health',
      file: 'routeSetup.ts',
      method: 'healthCheck',
      service: 'callback-service',
    });
    res.status(statusCode).json(body);
  });
}
