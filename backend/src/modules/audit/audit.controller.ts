import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { NotFoundError } from '../../common/exceptions/app-error';
import { AuditService } from './audit.service';
import { AuditQueryDto } from './dto/audit-query.dto';

@ApiTags('auditoría')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @RequirePermissions('audit.log.read')
  @ApiOperation({ summary: 'Lista los registros de auditoría (solo lectura)' })
  async findAll(@Query() query: AuditQueryDto, @CurrentUser() user: AuthenticatedUser) {
    return this.auditService.findMany(
      {
        page: query.page,
        pageSize: query.pageSize,
        action: query.action,
        entityType: query.entityType,
        entityId: query.entityId,
        actorUserId: query.actorUserId,
        from: query.from,
        to: query.to,
      },
      { redactFinancial: !user.hasFinancialAccess },
    );
  }

  @Get(':id')
  @RequirePermissions('audit.log.read')
  @ApiOperation({ summary: 'Obtiene un registro de auditoría por id' })
  async findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    const row = await this.auditService.findById(id, {
      redactFinancial: !user.hasFinancialAccess,
    });
    if (!row) {
      throw new NotFoundError('AUDIT_LOG_NOT_FOUND', 'El registro de auditoría no existe.');
    }
    return row;
  }
}
