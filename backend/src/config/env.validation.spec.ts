
import { validateEnvironment } from './env.validation';

const validEnvironment = (): Record<string, unknown> => ({
  NODE_ENV: 'test',
  APP_NAME: 'EUMAQUIMIN ERP Test',
  APP_PORT: '3001',
  APP_URL: 'http://localhost:3000',
  APP_VERSION: '0.1.0-test',
  APP_TIMEZONE: 'America/La_Paz',
  LOG_LEVEL: 'silent',
  LOG_PRETTY: 'false',
  DATABASE_URL:
    'postgresql://eumaquimin_app:test_only@127.0.0.1:55432/eumaquimin_test?schema=public',
  JWT_SECRET: 'test-only-secret-0123456789abcdef0123456789abcdef',
  JWT_ACCESS_TTL_SECONDS: '900',
  JWT_REFRESH_TTL_SECONDS: '604800',
  JWT_ISSUER: 'eumaquimin-erp-test',
  JWT_AUDIENCE: 'eumaquimin-api-test',
  COOKIE_SECURE: 'false',
  COOKIE_DOMAIN: '',
  CSRF_HEADER_NAME: 'x-csrf-token',
  ALLOW_MISSING_ORIGIN: 'true',
  CORS_ORIGINS: 'http://localhost:3000',
  AUTH_MAX_FAILED_ATTEMPTS: '5',
  AUTH_LOCK_MINUTES: '15',
  AUTH_MAX_SESSIONS: '5',
  PASSWORD_MIN_LENGTH: '12',
  PASSWORD_RESET_TTL_MINUTES: '30',
  IDEMPOTENCY_TTL_HOURS: '48',
  IDEMPOTENCY_HEADER: 'Idempotency-Key',
  RATE_LIMIT_TTL_MS: '60000',
  RATE_LIMIT_LIMIT: '10000',
  LOGIN_RATE_LIMIT_TTL_MS: '60000',
  LOGIN_RATE_LIMIT_LIMIT: '1000',
  SWAGGER_ENABLED: 'false',
  TRUST_PROXY: 'false',
  AUTH_DEV_RETURN_RESET_TOKEN: 'true',
});

describe('validateEnvironment', () => {
  it('acepta una configuración válida de pruebas', () => {
    expect(() => validateEnvironment(validEnvironment())).not.toThrow();
  });

  it('convierte correctamente los booleanos true y false', () => {
    const config = validEnvironment();

    config.COOKIE_SECURE = 'true';
    config.SWAGGER_ENABLED = 'false';

    const result = validateEnvironment(config);

    expect(result.COOKIE_SECURE).toBe(true);
    expect(result.SWAGGER_ENABLED).toBe(false);
  });

  it('rechaza valores booleanos inválidos', () => {
    const config = validEnvironment();
    config.COOKIE_SECURE = 'tru';

    expect(() => validateEnvironment(config)).toThrow(
      'Configuración de entorno inválida',
    );
  });

  it('rechaza números con caracteres adicionales', () => {
    const config = validEnvironment();
    config.APP_PORT = '3001abc';

    expect(() => validateEnvironment(config)).toThrow(
      'Configuración de entorno inválida',
    );
  });

  it('rechaza números decimales', () => {
    const config = validEnvironment();
    config.APP_PORT = '3001.5';

    expect(() => validateEnvironment(config)).toThrow(
      'Configuración de entorno inválida',
    );
  });

  it('rechaza cookies inseguras en producción', () => {
    const config = validEnvironment();

    config.NODE_ENV = 'production';
    config.COOKIE_SECURE = 'false';

    expect(() => validateEnvironment(config)).toThrow(
      'COOKIE_SECURE debe ser true en producción',
    );
  });

  it('rechaza Swagger habilitado en producción', () => {
    const config = validEnvironment();

    config.NODE_ENV = 'production';
    config.COOKIE_SECURE = 'true';
    config.SWAGGER_ENABLED = 'true';

    expect(() => validateEnvironment(config)).toThrow(
      'SWAGGER_ENABLED debe ser false en producción',
    );
  });

  it('rechaza solicitudes sin origen permitido en producción', () => {
    const config = validEnvironment();

    config.NODE_ENV = 'production';
    config.COOKIE_SECURE = 'true';
    config.ALLOW_MISSING_ORIGIN = 'true';

    expect(() => validateEnvironment(config)).toThrow(
      'ALLOW_MISSING_ORIGIN debe ser false en producción',
    );
  });

  it('rechaza la devolución de tokens de recuperación en producción', () => {
    const config = validEnvironment();

    config.NODE_ENV = 'production';
    config.COOKIE_SECURE = 'true';
    config.AUTH_DEV_RETURN_RESET_TOKEN = 'true';

    expect(() => validateEnvironment(config)).toThrow(
      'AUTH_DEV_RETURN_RESET_TOKEN debe ser false en producción',
    );
  });

it('acepta una configuración segura de producción', () => {
  const config = validEnvironment();

  config.NODE_ENV = 'production';
  config.COOKIE_SECURE = 'true';
  config.SWAGGER_ENABLED = 'false';
  config.ALLOW_MISSING_ORIGIN = 'false';
  config.AUTH_DEV_RETURN_RESET_TOKEN = 'false';

  // Clave ficticia exclusiva para esta prueba.
  // No utilizar esta clave en ningún entorno real.
  config.JWT_SECRET =
    'Q7vN9xK2mP5rT8wY3aB6cD1fG4hJ0kLz';

  expect(() => validateEnvironment(config)).not.toThrow();
});

  it('rechaza una DATABASE_URL que no sea PostgreSQL', () => {
    const config = validEnvironment();
    config.DATABASE_URL = 'mysql://localhost/test';

    expect(() => validateEnvironment(config)).toThrow(
      'Configuración de entorno inválida',
    );
  });

  it('rechaza una APP_URL inválida', () => {
    const config = validEnvironment();
    config.APP_URL = 'esto-no-es-una-url';

    expect(() => validateEnvironment(config)).toThrow(
      'Configuración de entorno inválida',
    );
  });

  it('rechaza JWT_ISSUER vacío', () => {
    const config = validEnvironment();
    config.JWT_ISSUER = '';

    expect(() => validateEnvironment(config)).toThrow(
      'Configuración de entorno inválida',
    );
  });

  it('rechaza JWT_AUDIENCE vacío', () => {
    const config = validEnvironment();
    config.JWT_AUDIENCE = '';

    expect(() => validateEnvironment(config)).toThrow(
      'Configuración de entorno inválida',
    );
  });

  it('rechaza un access token con TTL superior a una hora', () => {
    const config = validEnvironment();
    config.JWT_ACCESS_TTL_SECONDS = '3601';

    expect(() => validateEnvironment(config)).toThrow(
      'Configuración de entorno inválida',
    );
  });

  it('rechaza un refresh token con TTL superior a 30 días', () => {
    const config = validEnvironment();
    config.JWT_REFRESH_TTL_SECONDS = '2592001';

    expect(() => validateEnvironment(config)).toThrow(
      'Configuración de entorno inválida',
    );
  });

  it('rechaza un tiempo de recuperación de contraseña superior a 24 horas', () => {
    const config = validEnvironment();
    config.PASSWORD_RESET_TTL_MINUTES = '1441';

    expect(() => validateEnvironment(config)).toThrow(
      'Configuración de entorno inválida',
    );
  });

  it('rechaza una retención de idempotencia superior a 30 días', () => {
    const config = validEnvironment();
    config.IDEMPOTENCY_TTL_HOURS = '721';

    expect(() => validateEnvironment(config)).toThrow(
      'Configuración de entorno inválida',
    );
  });

  it('rechaza un JWT_SECRET de ejemplo en producción', () => {
    const config = validEnvironment();

    config.NODE_ENV = 'production';
    config.COOKIE_SECURE = 'true';
    config.SWAGGER_ENABLED = 'false';
    config.ALLOW_MISSING_ORIGIN = 'false';
    config.AUTH_DEV_RETURN_RESET_TOKEN = 'false';
    config.JWT_SECRET = 'change-me-please-this-is-not-a-real-secret';

    expect(() => validateEnvironment(config)).toThrow(
      'JWT_SECRET no puede ser un secreto de ejemplo en producción',
    );
  });
});
