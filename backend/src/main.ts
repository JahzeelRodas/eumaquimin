import { ConfigService } from '@nestjs/config';
import { createApplication } from './app.factory';
import { APP_CONFIG_KEYS } from './config/app.config';
import { AppLogger } from './common/logger/app-logger.service';

async function bootstrap(): Promise<void> {
  const app = await createApplication();
  const config = app.get(ConfigService);
  const logger = app.get(AppLogger);
  const port = config.getOrThrow<number>(APP_CONFIG_KEYS.appPort);

  await app.listen(port);
  logger.info('API iniciada', {
    port,
    environment: config.get<string>(APP_CONFIG_KEYS.nodeEnv),
    version: config.get<string>(APP_CONFIG_KEYS.appVersion),
    apiPrefix: '/api/v1',
  });
}

bootstrap().catch((error: unknown) => {
  // El logger estructurado puede no estar disponible si la configuración es inválida.
  console.error('No se pudo iniciar la API:', error);
  process.exitCode = 1;
});
