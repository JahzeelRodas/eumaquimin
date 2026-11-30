import { Body, Controller, Get, Param, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { requestMeta } from '../../common/utils/request-meta.util';
import { ConfigurationService } from './configuration.service';
import { UpdateCompanyDto, UpdateSettingDto } from './dto/configuration.dto';

@ApiTags('configuración')
@ApiBearerAuth()
@Controller('settings')
export class ConfigurationController {
  constructor(private readonly configurationService: ConfigurationService) {}

  @Get()
  @RequirePermissions('configuration.setting.read')
  @ApiOperation({ summary: 'Lista los parámetros de configuración permitidos' })
  findAll() {
    return this.configurationService.findAll();
  }

  @Get('company')
  @RequirePermissions('configuration.company.read')
  @ApiOperation({ summary: 'Obtiene los datos de la empresa' })
  getCompany() {
    return this.configurationService.getCompany();
  }

  @Put('company')
  @RequirePermissions('configuration.company.update')
  @ApiOperation({ summary: 'Actualiza los datos de la empresa' })
  updateCompany(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateCompanyDto,
    @Req() request: Request,
  ) {
    return this.configurationService.updateCompany(user, dto, requestMeta(request));
  }

  @Get(':key')
  @RequirePermissions('configuration.setting.read')
  @ApiOperation({ summary: 'Obtiene un parámetro de configuración por clave' })
  findOne(@Param('key') key: string) {
    return this.configurationService.findOne(key);
  }

  @Put(':key')
  @RequirePermissions('configuration.setting.update')
  @ApiOperation({ summary: 'Actualiza un parámetro de configuración' })
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('key') key: string,
    @Body() dto: UpdateSettingDto,
    @Req() request: Request,
  ) {
    return this.configurationService.update(user, key, dto.value, requestMeta(request));
  }
}
