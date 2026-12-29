// Server Startup
import { Express } from 'express';
import { createApp } from './app';
import getLogger from './utils/loggerHelper';
import { closePool } from './database/db';

const logger = getLogger(module);

const FILE = 'server.ts';

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3001;
const HOST = '0.0.0.0';
const SHUTDOWN_TIMEOUT_MS = 30000; // 30 seconds

/**
 * Graceful shutdown handler
 * Coordinates HTTP server and database pool closure
 */
async function gracefulShutdown(signal: string): Promise<void> {
  const start = Date.now();
  logger.info(`[SYSTEM][SERVER][SHUTDOWN_STARTED][${FILE}][gracefulShutdown] shutting down - signal=${signal}`);

  // Set shutdown timeout
  const shutdownTimeout = setTimeout(() => {
    logger.error(`[SYSTEM][SERVER][SHUTDOWN_TIMEOUT][${FILE}][gracefulShutdown] forced shutdown after timeout - timeoutMs=${SHUTDOWN_TIMEOUT_MS}`);
    process.exit(1);
  }, SHUTDOWN_TIMEOUT_MS);

  try {
    // Step 1: Stop accepting new connections
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });

    // Step 2: Close database pool (waits for active queries to complete)
    await closePool();

    // Step 3: Cleanup complete
    clearTimeout(shutdownTimeout);
    logger.info(`[SYSTEM][SERVER][SHUTDOWN_COMPLETED][${FILE}][gracefulShutdown] shutdown completed - signal=${signal} durationMs=${Date.now() - start}`);
    process.exit(0);
  } catch (error) {
    clearTimeout(shutdownTimeout);
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error(`[SYSTEM][SERVER][SHUTDOWN_FAILED][${FILE}][gracefulShutdown] error during shutdown - signal=${signal} error=${errorMessage}`);
    process.exit(1);
  }
}

let server: ReturnType<Express['listen']>;

(async () => {
  const app: Express = await createApp();

  server = app.listen(PORT, HOST, () => {
    logger.info(`[SYSTEM][SERVER][STARTED][${FILE}][listen] payment callback service started - host=${HOST} port=${PORT} env=${process.env.NODE_ENV} logLevel=${process.env.LOG_LEVEL ?? 'default'}`);
  });

  // Graceful shutdown handlers
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
})();
