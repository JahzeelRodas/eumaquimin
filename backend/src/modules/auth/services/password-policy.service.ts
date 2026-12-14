import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_CONFIG_KEYS } from '../../../config/app.config';
import { BusinessRuleError } from '../../../common/exceptions/app-error';

const COMMON_PASSWORDS = new Set([
  'password',
  'password123',
  'password1234',
  '123456789012',
  '1234567890123',
  'qwerty123456',
  'qwertyuiop123',
  'administrador',
  'administrator',
  'eumaquimin',
  'bienvenido123',
  'cambiar123456',
  'letmein123456',
]);

export interface PasswordContext {
  email: string;
  firstName?: string;
  lastName?: string;
}

export interface PasswordValidationOptions {
  /**
   * Permite que contraseñas temporales generadas por el sistema incluyan el
   * nombre del usuario. El resto de reglas de la política se sigue validando.
   */
  allowPersonalData?: boolean;
}

@Injectable()
export class PasswordPolicyService {
  constructor(private readonly config: ConfigService) {}

  validate(
    password: string,
    context: PasswordContext,
    options: PasswordValidationOptions = {},
  ): void {
    const minLength = this.config.get<number>(APP_CONFIG_KEYS.passwordMinLength) ?? 12;
    const violations: string[] = [];

    if (password.length < minLength) {
      violations.push(`Debe tener al menos ${minLength} caracteres.`);
    }
    if (!/[A-Z]/.test(password)) violations.push('Debe incluir una letra mayúscula.');
    if (!/[a-z]/.test(password)) violations.push('Debe incluir una letra minúscula.');
    if (!/[0-9]/.test(password)) violations.push('Debe incluir un número.');
    if (!/[^A-Za-z0-9]/.test(password)) violations.push('Debe incluir un símbolo.');
    if (/\s/.test(password)) violations.push('No debe contener espacios en blanco.');

    const normalized = password.toLowerCase();
    if (COMMON_PASSWORDS.has(normalized)) {
      violations.push('La contraseña es demasiado común.');
    }

    const localPart = context.email.split('@')[0]?.toLowerCase() ?? '';
    if (
      !options.allowPersonalData &&
      localPart.length >= 3 &&
      normalized.includes(localPart)
    ) {
      violations.push('No debe contener el correo del usuario.');
    }
    for (const value of [context.firstName, context.lastName]) {
      const normalizedValue = value?.trim().toLowerCase() ?? '';
      if (
        !options.allowPersonalData &&
        normalizedValue.length >= 3 &&
        normalized.includes(normalizedValue)
      ) {
        violations.push('No debe contener nombres personales del usuario.');
        break;
      }
    }

    if (violations.length > 0) {
      throw new BusinessRuleError(
        'PASSWORD_POLICY_VIOLATION',
        'La contraseña no cumple la política de seguridad.',
        { violations },
      );
    }
  }
}
