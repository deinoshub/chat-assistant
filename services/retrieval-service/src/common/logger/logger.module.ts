import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { ConfigService } from '@nestjs/config';

@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const level = config.get<string>('LOG_LEVEL', 'info');
        return {
          pinoHttp: {
            level,
            autoLogging: true,
            genReqId: (req, res) => {
              const incoming = req.headers['x-request-id'];
              const id =
                typeof incoming === 'string' && incoming.length > 0
                  ? incoming
                  : require('node:crypto').randomUUID();
              res.setHeader('X-Request-Id', id);
              return id;
            },
            formatters: { level: (label) => ({ level: label }) },
            timestamp: () => `,"time":"${new Date().toISOString()}"`,
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                '*.OPENAI_API_KEY',
                '*.INTERNAL_TOKEN',
              ],
              censor: '[REDACTED]',
            },
          },
        };
      },
    }),
  ],
})
export class AppLoggerModule {}
