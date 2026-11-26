import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('EUMAQUIMIN ERP API')
    .setDescription(
      'API REST versionada del ERP EUMAQUIMIN. Fase 1: autenticación, sesiones, permisos, auditoría e idempotencia.',
    )
    .setVersion('1.0.0')
    .addCookieAuth('euma_access', {
      type: 'apiKey',
      in: 'cookie',
      name: 'euma_access',
      description: 'Access token JWT en cookie httpOnly',
    })
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: {
      persistAuthorization: false,
      tagsSorter: 'alpha',
    },
    customSiteTitle: 'EUMAQUIMIN ERP API',
  });
}
