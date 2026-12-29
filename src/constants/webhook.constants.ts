/**
 * Webhook Domain Constants
 * GOV.UK Pay webhook message id format, event types, payment statuses and signing algorithm
 */

/** GOV.UK Pay webhook_message_id: 26 lowercase alphanumeric characters */
export const GOVUK_PAY_WEBHOOK_MESSAGE_ID_REGEX = /^[a-z0-9]{26}$/;

/**
 * GOV.UK Pay Webhook Event Types
 * Official event types as documented by GOV.UK Pay
 * @see https://docs.payments.service.gov.uk/webhooks/#receive-automatic-payment-event-updates-using-webhooks
 */
export const WEBHOOK_EVENT_TYPES = {
  // Official GOV.UK Pay card payment webhook event types
  // @see https://docs.payments.service.gov.uk/webhooks/
  CARD_PAYMENT_STARTED: 'card_payment_started',
  CARD_PAYMENT_SUCCEEDED: 'card_payment_succeeded',      // Payment service provider has authorised the payment
  CARD_PAYMENT_CAPTURED: 'card_payment_captured',        // GOV.UK Pay has taken ('captured') the payment from user's bank account
  CARD_PAYMENT_REFUNDED: 'card_payment_refunded',        // Refund has been sent to user's bank account by payment service provider
  CARD_PAYMENT_FAILED: 'card_payment_failed',
  CARD_PAYMENT_EXPIRED: 'card_payment_expired',
  CARD_PAYMENT_SETTLED: 'card_payment_settled',            // For reconciliation/accounting purposes

  // Used in tests and some provider integrations (not in official webhook subscription enum)
  CARD_PAYMENT_CANCELLED: 'card_payment_cancelled',
  CARD_PAYMENT_CREATED: 'card_payment_created',

  // Legacy event types (for backward compatibility - may not be sent by GOV.UK Pay)
  PAYMENT_COMPLETED: 'PAYMENT_COMPLETED',
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  PAYMENT_CANCELLED: 'PAYMENT_CANCELLED',
  PAYMENT_EXPIRED: 'PAYMENT_EXPIRED',
  REFUND_SUCCEEDED: 'REFUND_SUCCEEDED',
  REFUND_FAILED: 'REFUND_FAILED',
} as const;

/**
 * GOV.UK Pay Payment Status Values
 * As received in webhook payload resource.state.status
 * @see https://docs.payments.service.gov.uk/api_reference/#payment-status-lifecycle
 */
export const GOV_UK_PAY_STATUSES = {
  // Initial states
  CREATED: 'created',                    // Payment created but not yet attempted
  STARTED: 'started',                    // User has started the payment journey
  SUBMITTED: 'submitted',                // User has submitted payment details to provider
  
  // Final states (finished: true)
  SUCCESS: 'success',                    // Payment completed successfully
  FAILED: 'failed',                      // Payment failed
  CANCELLED: 'cancelled',                // Payment cancelled by user or service
  ERROR: 'error',                        // Payment error occurred
  
  // Special states
  CAPTURABLE: 'capturable',              // Payment authorized and ready to capture (delayed capture)
  EXPIRED: 'expired',                    // Payment session expired without completion
  TIMEDOUT: 'timedout',                  // Sandbox provider status for expired payments (P0020)
} as const;

/**
 * Webhook Signature Algorithm
 */
export const WEBHOOK_SIGNING_ALGORITHM = 'sha256' as const;

