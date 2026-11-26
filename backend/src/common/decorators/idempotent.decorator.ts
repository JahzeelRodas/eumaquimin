import { SetMetadata } from '@nestjs/common';
import { METADATA_KEYS } from '../constants/metadata.constants';

/**
 * Marca un endpoint como idempotente. El interceptor exige `Idempotency-Key`
 * y reproduce la respuesta ante reintentos con el mismo contenido.
 */
export const Idempotent = (operation: string): MethodDecorator =>
  SetMetadata(METADATA_KEYS.idempotent, operation);

export const IDEMPOTENT_KEY = METADATA_KEYS.idempotent;
