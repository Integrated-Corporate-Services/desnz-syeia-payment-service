/**
 * Webhook Utility Functions
 * Provides reusable utilities for webhook processing across different webhook types
 */

import getLogger from './loggerHelper';
import { getLogDomain } from './logDomain';

const logger = getLogger(module);

type HeaderMap = Record<string, string | string[] | undefined>;

interface RequestWithBody {
  body?: unknown;
  rawBody?: string;
}

/**
 * Safely serializes request body to JSON string
 * Used for storing raw webhook payloads for audit trail
 * 
 * @param body - Request body (object or string)
 * @returns JSON string representation
 */
export function serializeWebhookPayload(body: unknown): string {
  try {
    if (typeof body === 'string') {
      return body;
    }
    return JSON.stringify(body);
  } catch (error) {
    logger.warn(`[${getLogDomain()}][WEBHOOK][PAYLOAD_SERIALIZE_FAILED][webhookUtils.ts][serializeWebhookPayload] could not serialise webhook payload - error=${error instanceof Error ? error.message : String(error)}`);
    return '{}';
  }
}

export function getHeaderValue(headers: HeaderMap, name: string): string | undefined {
  const value = headers[name];
  return Array.isArray(value) ? value[0] : value;
}

export function getRawBody(req: RequestWithBody): string {
  return req.rawBody || (typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
}
