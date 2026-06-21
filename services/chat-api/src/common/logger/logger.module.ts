import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { ConfigService } from '@nestjs/config';

/**
 * Structured logging via Pino. All requests get a unique `req.id` (UUID)
 * that appears in every log line for that request's lifecycle.
 *
 * In production, output is JSON to stdout (consumed by Promtail/CloudWatch/etc.).
 * In development, pino-pretty would be enabled via `pino-pretty` transport — omitted
 * to keep deps minimal; can be added later if prettier logs are desired.
 */
@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const level = config.get<string>('LOG_LEVEL', 'info');
        const isDev = config.get<string>('NODE_ENV') === 'development';
        return {
          pinoHttp: {
            level,
            autoLogging: true,
            // Custom request-id from interceptor is already on req.id; pino-http picks it up.
            genReqId: (req, res) => {
              const incoming = req.headers['x-request-id'];
              const id =
                typeof incoming === 'string' && incoming.length > 0
                  ? incoming
                  : // crypto.randomUUID available Node 19+
                    // eslint-disable-next-line @typescript-eslint/no-var-requires
                    require('node:crypto').randomUUID();
              res.setHeader('X-Request-Id', id);
              return id;
            },
            formatters: {
              level: (label) => ({ level: label }),
            },
            timestamp: () => `,"time":"${new Date().toISOString()}"`,
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'res.headers["set-cookie"]',
                '*.hashed_key',
                '*.plaintext_key',
                '*.OPENAI_API_KEY',
                '*.ANTHROPIC_API_KEY',
                '*.GOOGLE_API_KEY',
                '*.INTERNAL_TOKEN',
              ],
              censor: '[REDACTED]',
            },
            transport: isDev
              ? {
                  target: 'pino/file',
                  options: { destination: 1 }, // stdout
                }
              : undefined,
          },
        };
      },
    }),
  ],
})
export class AppLoggerModule {}
