import { SetMetadata } from '@nestjs/common';
import { METADATA_KEYS } from '../constants/metadata.constants';

export const SkipCsrf = (): MethodDecorator & ClassDecorator =>
  SetMetadata(METADATA_KEYS.skipCsrf, true);

export const SKIP_CSRF_KEY = METADATA_KEYS.skipCsrf;
