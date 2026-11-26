import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AppLogger } from '../../common/logger/app-logger.service';
import { IdempotencyService } from './idempotency.service';

@Injectable()
export class IdempotencyCleanupService {
  constructor(
    private readonly idempotencyService: IdempotencyService,
    private readonly logger: AppLogger,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purgeExpired(): Promise<void> {
    try {
      const count = await this.idempotencyService.purgeExpired();
      if (count > 0) {
        this.logger.info('Claves de idempotencia expiradas eliminadas', { count });
      }
    } catch (error) {
      this.logger.error('No se pudieron purgar las claves de idempotencia', error);
    }
  }
}
