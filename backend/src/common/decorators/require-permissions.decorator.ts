import { SetMetadata } from '@nestjs/common';
import { METADATA_KEYS } from '../constants/metadata.constants';

/**
 * Exige que el usuario tenga todos los permisos indicados.
 * Ejemplo: @RequirePermissions('audit.log.read')
 */
export const RequirePermissions = (...permissions: string[]): MethodDecorator & ClassDecorator =>
  SetMetadata(METADATA_KEYS.permissions, permissions);

export const PERMISSIONS_KEY = METADATA_KEYS.permissions;

/**
 * Exige que el usuario tenga al menos uno de los permisos indicados.
 * Ejemplo: @RequireAnyPermissions('sales.sale.pay', 'sales.sale.authorize')
 */
export const RequireAnyPermissions = (...permissions: string[]): MethodDecorator & ClassDecorator =>
  SetMetadata(METADATA_KEYS.permissionsAny, permissions);

export const PERMISSIONS_ANY_KEY = METADATA_KEYS.permissionsAny;
