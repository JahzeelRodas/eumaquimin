import { SetMetadata } from '@nestjs/common';
import { METADATA_KEYS } from '../constants/metadata.constants';

/**
 * Declara el nombre del parámetro/campo que contiene la sucursal de la operación.
 * El guard verifica que pertenezca al alcance del usuario.
 */
export const BranchScope = (field = 'branchId'): MethodDecorator =>
  SetMetadata(METADATA_KEYS.branchScope, field);

export const BRANCH_SCOPE_KEY = METADATA_KEYS.branchScope;
