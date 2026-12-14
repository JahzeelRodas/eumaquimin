import { ConfigService } from '@nestjs/config';
import { BusinessRuleError } from '../../../common/exceptions/app-error';
import { PasswordPolicyService } from './password-policy.service';

function buildService(minLength = 12): PasswordPolicyService {
  const config = {
    get: (key: string) => (key === 'PASSWORD_MIN_LENGTH' ? minLength : undefined),
  } as unknown as ConfigService;
  return new PasswordPolicyService(config);
}

const CONTEXT = {
  email: 'ana.torres@example.local',
  firstName: 'Ana',
  lastName: 'Torres',
};

describe('PasswordPolicyService', () => {
  it('acepta una contraseña que cumple todas las reglas', () => {
    const service = buildService();
    expect(() => service.validate('Cumple.Clave.Segura.2026!', CONTEXT)).not.toThrow();
  });

  it('rechaza contraseñas cortas y sin complejidad', () => {
    const service = buildService();
    try {
      service.validate('abc', CONTEXT);
      fail('La validación debió fallar');
    } catch (error) {
      expect(error).toBeInstanceOf(BusinessRuleError);
      const violations = (error as BusinessRuleError).details as { violations: string[] };
      expect(violations.violations.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('rechaza contraseñas que contienen el correo del usuario', () => {
    const service = buildService();
    expect(() => service.validate('Ana.Torres.Clave.2026!', CONTEXT)).toThrow(
      BusinessRuleError,
    );
  });

  it('rechaza contraseñas que contienen el nombre del usuario', () => {
    const service = buildService();
    expect(() => service.validate('Torres.Clave.2026!X', CONTEXT)).toThrow(BusinessRuleError);
  });

  it('rechaza contraseñas comunes y con espacios', () => {
    const service = buildService();
    expect(() => service.validate('Password1234', CONTEXT)).toThrow(BusinessRuleError);
    expect(() => service.validate('Clave Segura.2026!', CONTEXT)).toThrow(BusinessRuleError);
  });

  it('permite datos personales en contraseñas temporales generadas', () => {
    const service = buildService();
    expect(() =>
      service.validate('AnaTorres+14/12/2026', CONTEXT, { allowPersonalData: true }),
    ).not.toThrow();
  });

  it('respeta el mínimo configurado', () => {
    const service = buildService(16);
    expect(() => service.validate('Corta.2026!Abc', CONTEXT)).toThrow(BusinessRuleError);
  });
});
