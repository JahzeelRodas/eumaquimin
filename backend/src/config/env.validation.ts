
import { plainToInstance, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

/**
 * Acepta exclusivamente true o false.
 * No convierte valores desconocidos silenciosamente a false.
 */
const toBoolean = ({ value }: { value: unknown }): unknown => {
  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();

    if (normalized === 'true') return true;
    if (normalized === 'false') return false;
  }

  return value;
};

/**
 * Acepta exclusivamente números enteros válidos.
 * Rechaza valores como 300abc, 15.9 y cadenas vacías.
 */
const toInt = ({ value }: { value: unknown }): number => {
  if (typeof value === 'number') {
    return Number.isSafeInteger(value) ? value : Number.NaN;
  }

  if (typeof value !== 'string') {
    return Number.NaN;
  }

  const normalized = value.trim();

  if (!/^-?\d+$/.test(normalized)) {
    return Number.NaN;
  }

  const parsed = Number(normalized);

  return Number.isSafeInteger(parsed) ? parsed : Number.NaN;
};

enum NodeEnv {
  development = 'development',
  test = 'test',
  staging = 'staging',
  production = 'production',
}

class EnvironmentVariables {
  @IsEnum(NodeEnv)
  NODE_ENV!: NodeEnv;

  @IsString()
  APP_NAME!: string;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(65535)
  APP_PORT!: number;

  @IsString()
  @IsNotEmpty()
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
  })
  APP_URL!: string;

  @IsString()
  APP_VERSION!: string;

  @IsString()
  APP_TIMEZONE!: string;

  @IsString()
  LOG_LEVEL!: string;

  @Transform(toBoolean)
  @IsBoolean()
  LOG_PRETTY!: boolean;

  @IsString()
  @IsNotEmpty()
  @IsUrl({
    protocols: ['postgres', 'postgresql'],
    require_protocol: true,
    require_tld: false,
  })
  DATABASE_URL!: string;

  @IsString()
  @MinLength(32, {
    message: 'JWT_SECRET debe tener al menos 32 caracteres',
  })
  JWT_SECRET!: string;

  @Transform(toInt)
  @IsInt()
  @Min(60)
  @Max(3600)
  JWT_ACCESS_TTL_SECONDS!: number;

  @Transform(toInt)
  @IsInt()
  @Min(300)
  @Max(2592000)
  JWT_REFRESH_TTL_SECONDS!: number;

  @IsString()
  @IsNotEmpty()
  JWT_ISSUER!: string;

  @IsString()
  @IsNotEmpty()
  JWT_AUDIENCE!: string;

  @Transform(toBoolean)
  @IsBoolean()
  COOKIE_SECURE!: boolean;

  @IsOptional()
  @IsString()
  COOKIE_DOMAIN?: string;

  @IsString()
  CSRF_HEADER_NAME!: string;

  @Transform(toBoolean)
  @IsBoolean()
  ALLOW_MISSING_ORIGIN!: boolean;

  @IsString()
  CORS_ORIGINS!: string;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(50)
  AUTH_MAX_FAILED_ATTEMPTS!: number;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  AUTH_LOCK_MINUTES!: number;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(50)
  AUTH_MAX_SESSIONS!: number;

  @Transform(toInt)
  @IsInt()
  @Min(8)
  @Max(128)
  PASSWORD_MIN_LENGTH!: number;

  @Transform(toInt)
  @IsInt()
  @Min(5)
  @Max(1440)
  PASSWORD_RESET_TTL_MINUTES!: number;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(720)
  IDEMPOTENCY_TTL_HOURS!: number;

  @IsString()
  IDEMPOTENCY_HEADER!: string;

  @Transform(toInt)
  @IsInt()
  @Min(1000)
  RATE_LIMIT_TTL_MS!: number;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  RATE_LIMIT_LIMIT!: number;

  @Transform(toInt)
  @IsInt()
  @Min(1000)
  LOGIN_RATE_LIMIT_TTL_MS!: number;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  LOGIN_RATE_LIMIT_LIMIT!: number;

  @Transform(toBoolean)
  @IsBoolean()
  SWAGGER_ENABLED!: boolean;

  @Transform(toBoolean)
  @IsBoolean()
  TRUST_PROXY!: boolean;

  @Transform(toBoolean)
  @IsBoolean()
  AUTH_DEV_RETURN_RESET_TOKEN!: boolean;
}

/**
 * Valida la configuración al arrancar.
 * Si falta o es inválida, la aplicación no inicia.
 */
export function validateEnvironment(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const instance = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: false,
  });

  const errors = validateSync(instance, {
    skipMissingProperties: false,
    whitelist: false,
    forbidUnknownValues: false,
  });

  if (errors.length > 0) {
    const detail = errors
      .map((error) => Object.values(error.constraints ?? {}).join(', '))
      .filter(Boolean)
      .join(' | ');

    throw new Error(`Configuración de entorno inválida: ${detail}`);
  }

  /**
   * Reglas obligatorias para producción.
   */
  if (instance.NODE_ENV === NodeEnv.production) {
    const productionErrors: string[] = [];

    if (instance.COOKIE_SECURE !== true) {
      productionErrors.push(
        'COOKIE_SECURE debe ser true en producción',
      );
    }

    if (instance.SWAGGER_ENABLED !== false) {
      productionErrors.push(
        'SWAGGER_ENABLED debe ser false en producción',
      );
    }

    if (instance.ALLOW_MISSING_ORIGIN !== false) {
      productionErrors.push(
        'ALLOW_MISSING_ORIGIN debe ser false en producción',
      );
    }

    if (instance.AUTH_DEV_RETURN_RESET_TOKEN !== false) {
      productionErrors.push(
        'AUTH_DEV_RETURN_RESET_TOKEN debe ser false en producción',
      );
    }

    const normalizedJwtSecret = instance.JWT_SECRET.trim().toLowerCase();

    const exampleSecrets = [
      'change-me',
      'changeme',
      'your-secret',
      'your-secret-key',
      'placeholder',
      'test-only',
      'example-secret',
      'replace-me',
    ];

    if (
      exampleSecrets.some((placeholder) =>
        normalizedJwtSecret.includes(placeholder),
      )
    ) {
      productionErrors.push(
        'JWT_SECRET no puede ser un secreto de ejemplo en producción',
      );
    }

    if (productionErrors.length > 0) {
      throw new Error(
        `Configuración de producción insegura: ${productionErrors.join(' | ')}`,
      );
    }
  }

  return instance;
}
