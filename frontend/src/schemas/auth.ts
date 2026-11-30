import { z } from 'zod';

export interface PasswordContext {
  email?: string;
  firstName?: string;
  lastName?: string;
}

export const PASSWORD_MIN_LENGTH = 12;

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

export interface PasswordCriterion {
  id: string;
  label: string;
  met: boolean;
}

export function passwordCriteria(password: string): PasswordCriterion[] {
  return [
    {
      id: 'length',
      label: `Al menos ${PASSWORD_MIN_LENGTH} caracteres`,
      met: password.length >= PASSWORD_MIN_LENGTH,
    },
    { id: 'upper', label: 'Una letra mayúscula', met: /[A-Z]/.test(password) },
    { id: 'lower', label: 'Una letra minúscula', met: /[a-z]/.test(password) },
    { id: 'digit', label: 'Un número', met: /[0-9]/.test(password) },
    { id: 'symbol', label: 'Un símbolo', met: /[^A-Za-z0-9]/.test(password) },
    { id: 'spaces', label: 'Sin espacios en blanco', met: password.length > 0 && !/\s/.test(password) },
  ];
}

export function createPasswordSchema(context: PasswordContext = {}) {
  return z
    .string()
    .min(PASSWORD_MIN_LENGTH, `Debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres.`)
    .regex(/[A-Z]/, 'Debe incluir una letra mayúscula.')
    .regex(/[a-z]/, 'Debe incluir una letra minúscula.')
    .regex(/[0-9]/, 'Debe incluir un número.')
    .regex(/[^A-Za-z0-9]/, 'Debe incluir un símbolo.')
    .refine((value) => !/\s/.test(value), 'No debe contener espacios en blanco.')
    .refine(
      (value) => !COMMON_PASSWORDS.has(value.toLowerCase()),
      'La contraseña es demasiado común.',
    )
    .refine((value) => {
      const localPart = context.email?.split('@')[0]?.toLowerCase() ?? '';
      return localPart.length < 3 || !value.toLowerCase().includes(localPart);
    }, 'No debe contener el correo del usuario.')
    .refine((value) => {
      const normalized = value.toLowerCase();
      return [context.firstName, context.lastName].every((entry) => {
        const candidate = entry?.trim().toLowerCase() ?? '';
        return candidate.length < 3 || !normalized.includes(candidate);
      });
    }, 'No debe contener nombres personales del usuario.');
}


export const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, 'Ingrese su correo electrónico o nombre de usuario.')
    .max(320, 'El identificador no puede superar los 320 caracteres.'),
  password: z.string().min(1, 'Ingrese su contraseña.').max(128),
});


export type LoginValues = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({
  email: z.email('Ingrese un correo electrónico válido.').max(320),
});

export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

export function createResetPasswordSchema(context: PasswordContext = {}) {
  return z
    .object({
      token: z.string().min(20, 'El enlace de recuperación no es válido.'),
      newPassword: createPasswordSchema(context),
      confirmPassword: z.string().min(1, 'Confirme la nueva contraseña.'),
    })
    .refine((values) => values.newPassword === values.confirmPassword, {
      message: 'Las contraseñas no coinciden.',
      path: ['confirmPassword'],
    });
}

export type ResetPasswordValues = z.infer<ReturnType<typeof createResetPasswordSchema>>;

export function createChangePasswordSchema(context: PasswordContext = {}) {
  return z
    .object({
      currentPassword: z.string().min(1, 'Ingrese la contraseña actual.').max(128),
      newPassword: createPasswordSchema(context),
      confirmPassword: z.string().min(1, 'Confirme la nueva contraseña.'),
    })
    .refine((values) => values.newPassword === values.confirmPassword, {
      message: 'Las contraseñas no coinciden.',
      path: ['confirmPassword'],
    })
    .refine((values) => values.newPassword !== values.currentPassword, {
      message: 'La nueva contraseña debe ser distinta de la actual.',
      path: ['newPassword'],
    });
}

export type ChangePasswordValues = z.infer<ReturnType<typeof createChangePasswordSchema>>;
