import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { Logger } from 'nestjs-pino';
import {
  ErrorCode,
  ErrorCodeSchema,
  ErrorResponse,
  type ErrorCodeType,
} from '@chat-assistant/contracts';
import { randomUUID } from 'node:crypto';

/**
 * Domain error thrown by services. Each subclass carries an ErrorCode.
 */
export class DomainError extends Error {
  constructor(
    public readonly code: ErrorCodeType,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export class UnauthorizedError extends DomainError {
  constructor(message = 'Unauthorized', details?: Record<string, unknown>) {
    super(ErrorCode.UNAUTHORIZED, message, details);
  }
}

export class NotFoundError extends DomainError {
  constructor(message = 'Not Found', details?: Record<string, unknown>) {
    super(ErrorCode.NOT_FOUND, message, details);
  }
}

export class RateLimitedError extends DomainError {
  constructor(message = 'Too Many Requests', details?: Record<string, unknown>) {
    super(ErrorCode.RATE_LIMITED, message, details);
  }
}

export class ValidationError extends DomainError {
  constructor(message = 'Validation failed', details?: Record<string, unknown>) {
    super(ErrorCode.VALIDATION_ERROR, message, details);
  }
}

/**
 * Global exception filter — maps every error to the standard ErrorResponse JSON
 * envelope, with consistent logging and request correlation.
 */
@Injectable()
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(@Inject(Logger) private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();

    // Reuse existing request_id if request-id interceptor set it.
    const requestId =
      (req as Request & { id?: string }).id ??
      (req.headers['x-request-id'] as string) ??
      randomUUID();

    let code: ErrorCodeType = ErrorCode.INTERNAL;
    let message = 'Internal server error';
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let details: Record<string, unknown> | undefined;

    if (exception instanceof DomainError) {
      code = ErrorCodeSchema.parse(exception.code);
      message = exception.message;
      details = exception.details;
      status = this.statusForCode(code);
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const resp = exception.getResponse();
      if (typeof resp === 'string') {
        message = resp;
      } else if (typeof resp === 'object' && resp !== null) {
        const r = resp as { message?: string; error?: string };
        message = r.message ?? r.error ?? exception.message;
        if (r.error && r.error !== message) details = { ...r };
      }
      // Map HTTP status to one of our codes when not a DomainError.
      code = this.codeForHttpStatus(status);
    } else if (exception instanceof Error) {
      message = exception.message || message;
    }

    const body: ErrorResponse = {
      code,
      message,
      request_id: requestId,
      details,
    };

    // Log at the right level.
    const logFields = {
      request_id: requestId,
      method: req.method,
      path: req.path,
      status,
      code,
      err: exception,
    };
    if (status >= 500) {
      this.logger.error(logFields, message);
    } else if (status >= 400) {
      this.logger.warn(logFields, message);
    } else {
      this.logger.log(logFields, message);
    }

    res.status(status).json(body);
  }

  private statusForCode(code: ErrorCodeType): number {
    switch (code) {
      case ErrorCode.UNAUTHORIZED:
        return 401;
      case ErrorCode.FORBIDDEN:
        return 403;
      case ErrorCode.NOT_FOUND:
        return 404;
      case ErrorCode.CONFLICT:
        return 409;
      case ErrorCode.VALIDATION_ERROR:
        return 422;
      case ErrorCode.RATE_LIMITED:
        return 429;
      case ErrorCode.LLM_UPSTREAM_ERROR:
      case ErrorCode.RETRIEVAL_FAILED:
        return 502;
      case ErrorCode.SERVICE_UNAVAILABLE:
        return 503;
      default:
        return 500;
    }
  }

  private codeForHttpStatus(status: number): ErrorCodeType {
    if (status === 401) return ErrorCode.UNAUTHORIZED;
    if (status === 403) return ErrorCode.FORBIDDEN;
    if (status === 404) return ErrorCode.NOT_FOUND;
    if (status === 409) return ErrorCode.CONFLICT;
    if (status === 422) return ErrorCode.VALIDATION_ERROR;
    if (status === 429) return ErrorCode.RATE_LIMITED;
    if (status === 502) return ErrorCode.LLM_UPSTREAM_ERROR;
    if (status === 503) return ErrorCode.SERVICE_UNAVAILABLE;
    return ErrorCode.INTERNAL;
  }
}
