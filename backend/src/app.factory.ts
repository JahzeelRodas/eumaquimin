import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { join } from 'path';
import { AppModule } from './app.module';
import { APP_CONFIG_KEYS } from './config/app.config';
import { setupSwagger } from './config/swagger.config';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { AppLogger } from './common/logger/app-logger.service';
import { RequestContextMiddleware } from './common/logger/request-context.middleware';

export async function createApplication(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApplication(app);
  return app;
}

export function configureApplication(app: NestExpressApplication): void {
  const config = app.get(ConfigService);
  const logger = app.get(AppLogger);
  const isProduction = config.get<string>(APP_CONFIG_KEYS.nodeEnv) === 'production';

  app.set('trust proxy', config.get<boolean>(APP_CONFIG_KEYS.trustProxy) === true ? 1 : false);
  app.setGlobalPrefix('api/v1');

  const requestContextMiddleware = app.get(RequestContextMiddleware);
  app.use((request: Request, response: Response, next: NextFunction) =>
    requestContextMiddleware.use(request, response, next),
  );

  app.use(
    helmet({
      contentSecurityPolicy: isProduction ? undefined : false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());
  app.useBodyParser('json', { limit: '2mb' });
  app.useBodyParser('urlencoded', { limit: '1mb', extended: true });

  app.useStaticAssets(join(process.cwd(), 'uploads'), {
    prefix: '/uploads/',
  });

  const origins = (config.get<string>(APP_CONFIG_KEYS.corsOrigins) ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.enableCors({
    origin: origins,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Idempotency-Key',
      config.get<string>(APP_CONFIG_KEYS.csrfHeaderName) ?? 'x-csrf-token',
      'X-Request-Id',
    ],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      validationError: { target: false, value: false },
      stopAtFirstError: false,
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter(logger, config));

  if (config.get<boolean>(APP_CONFIG_KEYS.swaggerEnabled) === true) {
    setupSwagger(app);
  }

  app.enableShutdownHooks();
}
