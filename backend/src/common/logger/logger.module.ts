import { Global, Module } from '@nestjs/common';
import { AppLogger } from './app-logger.service';
import { RequestContextMiddleware } from './request-context.middleware';

@Global()
@Module({
  providers: [AppLogger, RequestContextMiddleware],
  exports: [AppLogger, RequestContextMiddleware],
})
export class LoggerModule {}
