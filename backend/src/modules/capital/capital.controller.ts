import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Idempotent } from '../../common/decorators/idempotent.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';
import { CapitalService } from './capital.service';
import {
  CancelCapitalMovementDto,
  CapitalMovementQueryDto,
  ConfirmCapitalMovementDto,
  CreateCapitalMovementDto,
  CreateCapitalTypeDto,
  ReverseCapitalMovementDto,
  UpdateCapitalTypeDto,
} from './dto/capital.dto';

@ApiTags('capital')
@ApiBearerAuth()
@Controller('capital')
export class CapitalController {
  constructor(private readonly capitalService: CapitalService) {}

  @Get('movement-types')
  @RequirePermissions('capital.type.read')
  @ApiOperation({ summary: 'Lista los tipos de movimiento de capital' })
  async listTypes() {
    return { data: await this.capitalService.listTypes() };
  }

  @Post('movement-types')
  @RequirePermissions('capital.type.create')
  @ApiOperation({ summary: 'Crea un tipo de movimiento de capital' })
  createType(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCapitalTypeDto,
    @Req() request: Request,
  ) {
    return this.capitalService.createType(user, dto, requestMeta(request));
  }

  @Patch('movement-types/:id')
  @RequirePermissions('capital.type.update')
  @ApiOperation({ summary: 'Actualiza un tipo de movimiento de capital' })
  updateType(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: UpdateCapitalTypeDto,
    @Req() request: Request,
  ) {
    return this.capitalService.updateType(user, id, dto, requestMeta(request));
  }

  @Get('movements')
  @RequirePermissions('capital.movement.read')
  @ApiOperation({ summary: 'Lista movimientos de capital' })
  findMovements(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: CapitalMovementQueryDto,
  ) {
    return this.capitalService.findMovements(query, {
      redactFinancial: !user.hasFinancialAccess,
    });
  }

  @Get('movements/:id')
  @RequirePermissions('capital.movement.read')
  @ApiOperation({ summary: 'Obtiene un movimiento de capital' })
  findMovement(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.capitalService.findMovement(id, {
      redactFinancial: !user.hasFinancialAccess,
    });
  }

  @Post('movements')
  @RequirePermissions('capital.movement.create')
  @Idempotent('capital.movement.create')
  @ApiOperation({ summary: 'Registra un movimiento de capital en borrador' })
  createMovement(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCapitalMovementDto,
    @Req() request: Request,
  ) {
    return this.capitalService.createMovement(user, dto, requestMeta(request));
  }

  @Post('movements/:id/confirm')
  @RequirePermissions('capital.movement.approve')
  @Idempotent('capital.movement.confirm')
  @ApiOperation({ summary: 'Confirma un movimiento de capital (creador ≠ aprobador)' })
  confirmMovement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ConfirmCapitalMovementDto,
    @Req() request: Request,
  ) {
    return this.capitalService.confirmMovement(user, id, dto, requestMeta(request));
  }

  @Post('movements/:id/reverse')
  @RequirePermissions('capital.movement.cancel')
  @Idempotent('capital.movement.reverse')
  @ApiOperation({ summary: 'Revierte un movimiento confirmado mediante un contra-movimiento' })
  reverseMovement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: ReverseCapitalMovementDto,
    @Req() request: Request,
  ) {
    return this.capitalService.reverseMovement(user, id, dto.reason, requestMeta(request));
  }

  @Post('movements/:id/cancel')
  @RequirePermissions('capital.movement.cancel')
  @Idempotent('capital.movement.cancel')
  @ApiOperation({ summary: 'Anula un movimiento en borrador' })
  cancelMovement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: CancelCapitalMovementDto,
    @Req() request: Request,
  ) {
    return this.capitalService.cancelMovement(user, id, dto.reason, requestMeta(request));
  }

  @Get('summary')
  @RequirePermissions('capital.movement.view_financial')
  @ApiOperation({ summary: 'Resumen de capital por socio y totales' })
  summary(@CurrentUser() user: AuthenticatedUser) {
    return this.capitalService.summary({
      redactFinancial: !user.hasFinancialAccess,
    });
  }
}
