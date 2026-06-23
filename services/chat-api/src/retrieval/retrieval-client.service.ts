import { Injectable, Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger } from 'nestjs-pino';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import type { RetrieveRequest, RetrieveResponse } from '@chat-assistant/contracts';
import { sleepWithJitter } from '../llm/retry.js';
import { MetricsService } from '../observability/metrics.service.js';

/**
 * HTTP client for the internal retrieval-service.
 *
 * Always sends INTERNAL_TOKEN via Bearer header.
 * Retries transient errors (5xx, network) up to RETRY_MAX_ATTEMPTS.
 */
@Injectable()
export class RetrievalClientService {
  private readonly baseUrl: string;
  private readonly internalToken: string;
  private readonly maxAttempts: number;
  private readonly baseMs: number;

  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService,
    private readonly metrics: MetricsService,
    @Inject(Logger) private readonly logger: Logger,
  ) {
    this.baseUrl = config.getOrThrow<string>('RETRIEVAL_SERVICE_URL');
    this.internalToken = config.getOrThrow<string>('INTERNAL_TOKEN');
    this.maxAttempts = config.get<number>('RETRIEVAL_CLIENT_MAX_ATTEMPTS', 3);
    this.baseMs = config.get<number>('RETRIEVAL_CLIENT_BASE_MS', 200);
  }

  async retrieve(request: RetrieveRequest): Promise<RetrieveResponse> {
    const start = performance.now();
    let outcome = 'success';

    try {
      let lastError: Error | undefined;

      for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
        try {
          const response = await firstValueFrom(
            this.http.post<RetrieveResponse>(`${this.baseUrl}/v1/retrieve`, request, {
              headers: {
                Authorization: `Bearer ${this.internalToken}`,
                'Content-Type': 'application/json',
              },
              timeout: 15_000,
              validateStatus: (s) => s < 500,
            }),
          );

          if (response.status >= 400) {
            throw new Error(
              `retrieval-service returned ${response.status}: ${JSON.stringify(response.data)}`,
            );
          }

          return response.data;
        } catch (err) {
          lastError = err as Error;
          this.logger.warn(
            { attempt, error: lastError.message, tenantId: request.tenant_id },
            'retrieval.attempt.failed',
          );

          const isLast = attempt === this.maxAttempts;
          if (!isLast) {
            await sleepWithJitter(this.baseMs * 2 ** attempt);
          }
        }
      }

      outcome = 'error';
      throw lastError ?? new Error('retrieval-service unreachable');
    } finally {
      const duration = (performance.now() - start) / 1000;
      this.metrics.retrievalCallDuration.observe({ outcome }, duration);
    }
  }
}
