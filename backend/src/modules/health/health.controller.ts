import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { SkipCsrf } from '../../common/decorators/skip-csrf.decorator';
import { getTraceId } from '../../common/logger/request-context';
import { APP_CONFIG_KEYS } from '../../config/app.config';
import { PrismaService } from '../../database/prisma.service';

@ApiTags('salud')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @SkipCsrf()
  @SkipThrottle()
  @Get()
  @ApiOperation({ summary: 'Estado del servicio y de la base de datos' })
  async health() {
    const startedAt = Date.now();
    try {
      await this.prisma.ping();
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        database: 'down',
        version: this.config.get<string>(APP_CONFIG_KEYS.appVersion),
        timestamp: new Date().toISOString(),
        traceId: getTraceId(),
      });
    }

    return {
      status: 'ok',
      database: 'up',
      version: this.config.get<string>(APP_CONFIG_KEYS.appVersion),
      uptimeSeconds: Math.round(process.uptime()),
      databaseLatencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
      traceId: getTraceId(),
    };
  }

  @Public()
  @SkipCsrf()
  @SkipThrottle()
  @Get('live')
  @ApiOperation({ summary: 'Comprueba que el proceso está vivo (sin consultar la base)' })
  live() {
    return {
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      traceId: getTraceId(),
    };
  }
}
