import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createApplication } from './app.factory';
import { APP_CONFIG_KEYS } from './config/app.config';
import { AppLogger } from './common/logger/app-logger.service';

function isExpressApplication(
  app: Awaited<ReturnType<typeof createApplication>>,
): app is NestExpressApplication {
  return typeof (app as NestExpressApplication).useStaticAssets === 'function';
}

async function bootstrap(): Promise<void> {
  const app = await createApplication();
  const config = app.get(ConfigService);
  const logger = app.get(AppLogger);
  const port = config.getOrThrow<number>(APP_CONFIG_KEYS.appPort);

  const uploadsDir = join(process.cwd(), 'uploads');
  let uploadsPrefix: string | null = null;

  if (existsSync(uploadsDir) && isExpressApplication(app)) {
    uploadsPrefix = '/api/v1/uploads/';
    app.useStaticAssets(uploadsDir, {
      prefix: uploadsPrefix,
    });
  }

  await app.listen(port);
  logger.info('API iniciada', {
    port,
    environment: config.get<string>(APP_CONFIG_KEYS.nodeEnv),
    version: config.get<string>(APP_CONFIG_KEYS.appVersion),
    apiPrefix: '/api/v1',
    uploadsDir,
    uploadsPrefix,
  });
}

bootstrap().catch((error: unknown) => {
  // El logger estructurado puede no estar disponible si la configuración es inválida.
  console.error('No se pudo iniciar la API:', error);
  process.exitCode = 1;
});
