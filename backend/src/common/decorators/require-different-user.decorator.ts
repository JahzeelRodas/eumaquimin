import { SetMetadata } from '@nestjs/common';
import { METADATA_KEYS } from '../constants/metadata.constants';

/**
 * Exige que el usuario aprobador sea distinto del creador (DP-46).
 * `field` es el nombre del campo que contiene el id del aprobador.
 */
export const RequireDifferentUser = (field = 'approverUserId'): MethodDecorator =>
  SetMetadata(METADATA_KEYS.requireDifferentUser, field);

export const REQUIRE_DIFFERENT_USER_KEY = METADATA_KEYS.requireDifferentUser;
