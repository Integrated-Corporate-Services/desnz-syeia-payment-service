export interface BACSWebhookResponse {
  received?: boolean;
  duplicate?: boolean;
  correlationId?: string;
  error?: string;
}

export function buildSuccessResponse(correlationId: string): BACSWebhookResponse {
  return { received: true, correlationId };
}

export function buildDuplicateResponse(correlationId: string): BACSWebhookResponse {
  return { received: true, duplicate: true, correlationId };
}

export function buildValidationErrorResponse(error: string): BACSWebhookResponse {
  return { error };
}

