import { SetMetadata } from '@nestjs/common';
import { METADATA_KEYS } from '../constants/metadata.constants';

/**
 * Exige que el usuario tenga todos los permisos indicados.
 * Ejemplo: @RequirePermissions('audit.log.read')
 */
export const RequirePermissions = (...permissions: string[]): MethodDecorator & ClassDecorator =>
  SetMetadata(METADATA_KEYS.permissions, permissions);

export const PERMISSIONS_KEY = METADATA_KEYS.permissions;
