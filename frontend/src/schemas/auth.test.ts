
import { describe, expect, it } from 'vitest';
import {
  createChangePasswordSchema,
  createResetPasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  passwordCriteria,
} from '@/schemas/auth';

const CONTEXT = {
  email: 'ana.torres@example.local',
  firstName: 'Ana',
  lastName: 'Torres',
};

describe('esquemas de autenticación', () => {
  it('permite iniciar sesión con correo electrónico', () => {
    expect(
      loginSchema.safeParse({
        identifier: 'ana@example.local',
        password: 'x',
      }).success,
    ).toBe(true);
  });

  it('permite iniciar sesión con nombre de usuario', () => {
    expect(
      loginSchema.safeParse({
        identifier: 'atorres',
        password: 'x',
      }).success,
    ).toBe(true);
  });

  it('recorta espacios externos del identificador', () => {
    const result = loginSchema.safeParse({
      identifier: '  atorres  ',
      password: 'x',
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.identifier).toBe('atorres');
    }
  });

  it('rechaza un identificador vacío o demasiado largo', () => {
    expect(
      loginSchema.safeParse({
        identifier: '',
        password: 'x',
      }).success,
    ).toBe(false);

    expect(
      loginSchema.safeParse({
        identifier: 'a'.repeat(321),
        password: 'x',
      }).success,
    ).toBe(false);
  });

  it('exige una contraseña para el login', () => {
    expect(
      loginSchema.safeParse({
        identifier: 'atorres',
        password: '',
      }).success,
    ).toBe(false);
  });

  it('valida el correo de recuperación', () => {
    expect(forgotPasswordSchema.safeParse({ email: 'ana@example.local' }).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: 'ana' }).success).toBe(false);
  });

  it('aplica la política de contraseñas y la confirmación', () => {
    const schema = createChangePasswordSchema(CONTEXT);

    const weak = schema.safeParse({
      currentPassword: 'Actual.Clave.2026!',
      newPassword: 'corta',
      confirmPassword: 'corta',
    });
    expect(weak.success).toBe(false);

    const mismatch = schema.safeParse({
      currentPassword: 'Actual.Clave.2026!',
      newPassword: 'Nueva.Clave.Segura.2026!',
      confirmPassword: 'Otra.Clave.Segura.2026!',
    });
    expect(mismatch.success).toBe(false);

    const same = schema.safeParse({
      currentPassword: 'Nueva.Clave.Segura.2026!',
      newPassword: 'Nueva.Clave.Segura.2026!',
      confirmPassword: 'Nueva.Clave.Segura.2026!',
    });
    expect(same.success).toBe(false);

    const valid = schema.safeParse({
      currentPassword: 'Actual.Clave.2026!',
      newPassword: 'Nueva.Clave.Segura.2026!',
      confirmPassword: 'Nueva.Clave.Segura.2026!',
    });
    expect(valid.success).toBe(true);
  });

  it('rechaza contraseñas con datos personales', () => {
    const schema = createChangePasswordSchema(CONTEXT);

    const result = schema.safeParse({
      currentPassword: 'Actual.Clave.2026!',
      newPassword: 'Ana.Torres.Clave.2026!',
      confirmPassword: 'Ana.Torres.Clave.2026!',
    });

    expect(result.success).toBe(false);
  });

  it('exige un token en el restablecimiento', () => {
    const schema = createResetPasswordSchema();

    expect(
      schema.safeParse({
        token: 'corto',
        newPassword: 'Nueva.Clave.Segura.2026!',
        confirmPassword: 'Nueva.Clave.Segura.2026!',
      }).success,
    ).toBe(false);
  });


it('calcula los criterios visuales de contraseña', () => {
  const criteria = passwordCriteria('Nueva.Clave.Segura.2026!');

  expect(criteria.every((criterion) => criterion.met)).toBe(true);
  expect(passwordCriteria('abc').every((criterion) => criterion.met)).toBe(false);
});

});
