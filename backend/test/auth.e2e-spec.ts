import type { NestExpressApplication } from '@nestjs/platform-express';
import * as argon2 from 'argon2';
import request from 'supertest';
import { createApplication } from '../src/app.factory';
import { PrismaService } from '../src/database/prisma.service';

const ADMIN_EMAIL = 'admin.e2e@example.local';
const ADMIN_PASSWORD = 'Admin.Clave.Segura.2026!';
const LIMITED_EMAIL = 'limited.e2e@example.local';
const LIMITED_PASSWORD = 'Limited.Clave.Segura.2026!';

interface CookieJar {
  raw: Record<string, string>;
  header: string;
}

function parseCookies(setCookie: string[] | undefined): CookieJar {
  const raw: Record<string, string> = {};
  for (const cookie of setCookie ?? []) {
    const [pair] = cookie.split(';');
    const separator = pair?.indexOf('=') ?? -1;
    if (!pair || separator < 0) continue;
    raw[pair.slice(0, separator)] = pair.slice(separator + 1);
  }
  return {
    raw,
    header: Object.entries(raw)
      .map(([name, value]) => `${name}=${value}`)
      .join('; '),
  };
}

function bodyCode(body: unknown): string | undefined {
  return (body as { code?: string }).code;
}

describe('Auth y seguridad (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let adminCookies: CookieJar;

  beforeAll(async () => {
    app = await createApplication();
    await app.init();
    prisma = app.get(PrismaService);

    await prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        "audit_logs", "idempotency_keys", "sessions", "password_reset_tokens",
        "user_branch_access", "user_roles", "role_permissions", "branches",
        "permissions", "roles", "users"
      RESTART IDENTITY CASCADE
    `);

    const permission = await prisma.permission.create({
      data: {
        code: 'audit.log.read',
        name: 'Leer auditoría',
        module: 'audit',
        action: 'read',
      },
    });
    const role = await prisma.role.create({
      data: { code: 'SUPER_ADMIN', name: 'Superadministrador', isSystem: true },
    });
    await prisma.rolePermission.create({
      data: { roleId: role.id, permissionId: permission.id },
    });

    const admin = await prisma.user.create({
      data: {
        email: ADMIN_EMAIL,
        passwordHash: await argon2.hash(ADMIN_PASSWORD, { type: argon2.argon2id }),
        firstName: 'Admin',
        lastName: 'E2E',
        status: 'ACTIVE',
        mustChangePassword: false,
      },
    });
    await prisma.userRole.create({ data: { userId: admin.id, roleId: role.id } });

    await prisma.user.create({
      data: {
        email: LIMITED_EMAIL,
        passwordHash: await argon2.hash(LIMITED_PASSWORD, { type: argon2.argon2id }),
        firstName: 'Limitado',
        lastName: 'E2E',
        status: 'ACTIVE',
        mustChangePassword: false,
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('expone el estado de salud y de la base de datos', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(response.body).toMatchObject({ status: 'ok', database: 'up' });
  });

  it('rechaza credenciales inválidas con un código estable', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ADMIN_EMAIL, password: 'Clave.Incorrecta.2026!' })
      .expect(401);
    expect(bodyCode(response.body)).toBe('AUTH_INVALID_CREDENTIALS');
  });

  it('inicia sesión y emite cookies httpOnly + token CSRF', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
      .expect(200);

    adminCookies = parseCookies(response.headers['set-cookie'] as unknown as string[]);
    expect(response.body.user.email).toBe(ADMIN_EMAIL);
    expect(response.body.user.isSuperAdmin).toBe(true);
    expect(adminCookies.raw.euma_access).toBeDefined();
    expect(adminCookies.raw.euma_refresh).toBeDefined();
    expect(adminCookies.raw.euma_csrf).toBeDefined();

    const setCookie = (response.headers['set-cookie'] as unknown as string[]).join('\n');
    expect(setCookie).toContain('HttpOnly');
  });

  it('devuelve el perfil autenticado', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', adminCookies.header)
      .expect(200);
    expect(response.body.email).toBe(ADMIN_EMAIL);
    expect(response.body.permissions).toContain('audit.log.read');
  });

  it('exige el token CSRF en métodos mutantes autenticados', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', adminCookies.header)
      .expect(403);
    expect(bodyCode(response.body)).toBe('CSRF_TOKEN_MISSING');
  });

  it('rota el refresh token y detecta la reutilización revocando la familia', async () => {
    const rotated = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', adminCookies.header)
      .expect(200);
    const newCookies = parseCookies(rotated.headers['set-cookie'] as unknown as string[]);
    expect(newCookies.raw.euma_refresh).toBeDefined();
    expect(newCookies.raw.euma_refresh).not.toBe(adminCookies.raw.euma_refresh);

    const reuse = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', adminCookies.header)
      .expect(401);
    expect(bodyCode(reuse.body)).toBe('AUTH_REFRESH_REUSED');

    // El token rotado pertenece a la misma familia y también queda revocado.
    const afterFamilyRevocation = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', newCookies.header)
      .expect(401);
    expect(bodyCode(afterFamilyRevocation.body)).toBe('AUTH_REFRESH_REUSED');
  });

  it('rechaza el acceso a auditoría sin el permiso requerido', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: LIMITED_EMAIL, password: LIMITED_PASSWORD })
      .expect(200);
    const cookies = parseCookies(login.headers['set-cookie'] as unknown as string[]);

    const response = await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Cookie', cookies.header)
      .expect(403);
    expect(bodyCode(response.body)).toBe('AUTH_PERMISSION_DENIED');
  });

  it('bloquea la cuenta al alcanzar el máximo de intentos fallidos', async () => {
    await prisma.user.update({
      where: { email: LIMITED_EMAIL },
      data: { failedLoginAttempts: 4, lockedUntil: null },
    });

    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: LIMITED_EMAIL, password: 'Clave.Incorrecta.2026!' })
      .expect(423);
    expect(bodyCode(response.body)).toBe('AUTH_ACCOUNT_LOCKED');
  });

  it('impide modificar o eliminar registros de auditoría', async () => {
    const log = await prisma.auditLog.findFirst();
    expect(log).not.toBeNull();

    await expect(
      prisma.auditLog.update({
        where: { id: log!.id },
        data: { action: 'manipulado' },
      }),
    ).rejects.toThrow();

    await expect(prisma.auditLog.delete({ where: { id: log!.id } })).rejects.toThrow();
  });
});
