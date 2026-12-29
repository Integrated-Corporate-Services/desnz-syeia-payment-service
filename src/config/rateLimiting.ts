import rateLimit from 'express-rate-limit';
import config from './config';

function createRateLimiter(max: number, error: string) {
  return rateLimit({
    windowMs: config.server.rateLimitWindowMs,
    max,
    message: { error },
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    skipFailedRequests: false,
  });
}

export const globalRateLimiter = createRateLimiter(
  config.server.rateLimitMax,
  'Too many requests, please try again later'
);

export const webhookRateLimiter = createRateLimiter(
  Math.max(1, Math.floor(config.server.rateLimitMax / 2)),
  'Too many webhook requests from this IP, please try again later'
);
