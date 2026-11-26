/**
 * Deterministic, fictitious environment for unit tests.
 * E2E tests override DATABASE_URL with the test cluster URL.
 */
process.env.NODE_ENV = process.env.NODE_ENV ?? 'test';
process.env.APP_NAME = process.env.APP_NAME ?? 'EUMAQUIMIN ERP Test';
process.env.APP_PORT = process.env.APP_PORT ?? '3001';
process.env.APP_URL = process.env.APP_URL ?? 'http://localhost:3000';
process.env.APP_VERSION = process.env.APP_VERSION ?? '0.1.0-test';
process.env.APP_TIMEZONE = process.env.APP_TIMEZONE ?? 'America/La_Paz';
process.env.LOG_LEVEL = process.env.LOG_LEVEL ?? 'silent';
process.env.LOG_PRETTY = process.env.LOG_PRETTY ?? 'false';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://eumaquimin_app:test_only@127.0.0.1:55432/eumaquimin_test?schema=public';
process.env.JWT_SECRET =
  process.env.JWT_SECRET ?? 'test-only-secret-0123456789abcdef0123456789abcdef';
process.env.JWT_ACCESS_TTL_SECONDS = process.env.JWT_ACCESS_TTL_SECONDS ?? '900';
process.env.JWT_REFRESH_TTL_SECONDS = process.env.JWT_REFRESH_TTL_SECONDS ?? '604800';
process.env.JWT_ISSUER = process.env.JWT_ISSUER ?? 'eumaquimin-erp-test';
process.env.JWT_AUDIENCE = process.env.JWT_AUDIENCE ?? 'eumaquimin-api-test';
process.env.COOKIE_SECURE = process.env.COOKIE_SECURE ?? 'false';
process.env.COOKIE_DOMAIN = process.env.COOKIE_DOMAIN ?? '';
process.env.CSRF_HEADER_NAME = process.env.CSRF_HEADER_NAME ?? 'x-csrf-token';
process.env.ALLOW_MISSING_ORIGIN = process.env.ALLOW_MISSING_ORIGIN ?? 'true';
process.env.CORS_ORIGINS = process.env.CORS_ORIGINS ?? 'http://localhost:3000';
process.env.AUTH_MAX_FAILED_ATTEMPTS = process.env.AUTH_MAX_FAILED_ATTEMPTS ?? '5';
process.env.AUTH_LOCK_MINUTES = process.env.AUTH_LOCK_MINUTES ?? '15';
process.env.AUTH_MAX_SESSIONS = process.env.AUTH_MAX_SESSIONS ?? '5';
process.env.PASSWORD_MIN_LENGTH = process.env.PASSWORD_MIN_LENGTH ?? '12';
process.env.PASSWORD_RESET_TTL_MINUTES = process.env.PASSWORD_RESET_TTL_MINUTES ?? '30';
process.env.IDEMPOTENCY_TTL_HOURS = process.env.IDEMPOTENCY_TTL_HOURS ?? '48';
process.env.IDEMPOTENCY_HEADER = process.env.IDEMPOTENCY_HEADER ?? 'Idempotency-Key';
process.env.RATE_LIMIT_TTL_MS = process.env.RATE_LIMIT_TTL_MS ?? '60000';
process.env.RATE_LIMIT_LIMIT = process.env.RATE_LIMIT_LIMIT ?? '10000';
process.env.LOGIN_RATE_LIMIT_TTL_MS = process.env.LOGIN_RATE_LIMIT_TTL_MS ?? '60000';
process.env.LOGIN_RATE_LIMIT_LIMIT = process.env.LOGIN_RATE_LIMIT_LIMIT ?? '1000';
process.env.SWAGGER_ENABLED = process.env.SWAGGER_ENABLED ?? 'false';
process.env.TRUST_PROXY = process.env.TRUST_PROXY ?? 'false';
process.env.AUTH_DEV_RETURN_RESET_TOKEN = process.env.AUTH_DEV_RETURN_RESET_TOKEN ?? 'true';
process.env.SEED_SUPERADMIN_EMAIL = process.env.SEED_SUPERADMIN_EMAIL ?? 'superadmin@example.local';
process.env.SEED_SUPERADMIN_PASSWORD =
  process.env.SEED_SUPERADMIN_PASSWORD ?? 'Cambiar.Esta.Clave.2026!';
process.env.SEED_SUPERADMIN_FIRST_NAME = process.env.SEED_SUPERADMIN_FIRST_NAME ?? 'Super';
process.env.SEED_SUPERADMIN_LAST_NAME = process.env.SEED_SUPERADMIN_LAST_NAME ?? 'Administrador';
