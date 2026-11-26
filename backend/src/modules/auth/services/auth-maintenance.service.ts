import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AppLogger } from '../../../common/logger/app-logger.service';
import { SessionsService } from './sessions.service';

@Injectable()
export class AuthMaintenanceService {
  constructor(
    private readonly sessionsService: SessionsService,
    private readonly logger: AppLogger,
  ) {}

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async purgeOldSessions(): Promise<void> {
    try {
      const threshold = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
      const count = await this.sessionsService.purgeExpired(threshold);
      if (count > 0) {
        this.logger.info('Sesiones antiguas eliminadas', { count });
      }
    } catch (error) {
      this.logger.error('No se pudieron purgar las sesiones antiguas', error);
    }
  }
}
