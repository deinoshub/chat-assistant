import { z } from 'zod';

/**
 * Stable error codes returned in ErrorResponse.code across all services.
 * Clients should switch on these strings rather than parsing `message`.
 */
export const ErrorCode = {
  // 4xx
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  RATE_LIMITED: 'RATE_LIMITED',
  CONFLICT: 'CONFLICT',

  // 5xx
  LLM_UPSTREAM_ERROR: 'LLM_UPSTREAM_ERROR',
  RETRIEVAL_FAILED: 'RETRIEVAL_FAILED',
  INGESTION_FAILED: 'INGESTION_FAILED',
  INTERNAL: 'INTERNAL',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
} as const;

export const ErrorCodeSchema = z.nativeEnum(ErrorCode);
export type ErrorCodeType = z.infer<typeof ErrorCodeSchema>;

/**
 * Standard JSON error envelope returned by every service.
 * `request_id` correlates logs and traces.
 */
export const ErrorResponseSchema = z.object({
  code: ErrorCodeSchema,
  message: z.string(),
  request_id: z.string(),
  details: z.record(z.unknown()).optional(),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

/**
 * Map error codes to HTTP status codes (for the API gateway / NestJS filters).
 */
export const errorCodeToHttpStatus: Record<ErrorCodeType, number> = {
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION_ERROR: 422,
  RATE_LIMITED: 429,
  CONFLICT: 409,
  LLM_UPSTREAM_ERROR: 502,
  RETRIEVAL_FAILED: 502,
  INGESTION_FAILED: 500,
  INTERNAL: 500,
  SERVICE_UNAVAILABLE: 503,
};
