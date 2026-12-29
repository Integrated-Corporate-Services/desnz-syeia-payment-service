/**
 * SQL Query Constants
 * Centralized SQL queries for payment webhook operations
 */

/**
 * Payment Webhooks Table Queries
 */
export const WEBHOOK_QUERIES = {
  /**
   * Insert a new webhook record with conflict handling (race condition protection)
   * Parameters: webhook_id, payment_id, event_type, status, raw_payload (JSONB), created_by, correlation_id, updated_by
   * Returns: the inserted row with is_duplicate=false, or the existing row with is_duplicate=true
   * Note: enqueued_at is NULL until pay-callback-relay sends to SQS
   */
  CREATE_WEBHOOK_WITH_CONFLICT: `
    WITH insert_attempt AS (
      INSERT INTO payment_webhooks 
      (webhook_id, payment_id, event_type, status, raw_payload, created_by, correlation_id, updated_by, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
      ON CONFLICT (webhook_id) DO NOTHING
      RETURNING webhook_id, status, false as is_duplicate
    )
    SELECT * FROM insert_attempt
    UNION ALL
    SELECT webhook_id, status, true as is_duplicate
    FROM payment_webhooks
    WHERE webhook_id = $1
    AND NOT EXISTS (SELECT 1 FROM insert_attempt)
  `,
};
