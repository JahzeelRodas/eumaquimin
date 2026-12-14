import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedUser } from '../types/authenticated-user';
import { ForbiddenError, UnauthorizedError } from '../exceptions/app-error';
import { PermissionsGuard } from './permissions.guard';

function contextWith(user?: Partial<AuthenticatedUser>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
    getHandler: () => undefined,
    getClass: () => undefined,
  } as unknown as ExecutionContext;
}

function buildGuard(required: string[] | undefined, requiredAny?: string[]): PermissionsGuard {
  const reflector = {
    getAllAndOverride: (key: string) => {
      if (key === 'euma:isPublic') return false;
      if (key === 'euma:permissions') return required;
      if (key === 'euma:permissionsAny') return requiredAny;
      return undefined;
    },
  } as unknown as Reflector;
  return new PermissionsGuard(reflector);
}

describe('PermissionsGuard', () => {
  it('permite rutas sin permisos declarados', () => {
    expect(buildGuard(undefined).canActivate(contextWith({ id: 'u1' }))).toBe(true);
  });

  it('permite al superadministrador sin comprobar la lista', () => {
    const user: Partial<AuthenticatedUser> = { id: 'u1', isSuperAdmin: true, permissions: [] };
    expect(buildGuard(['audit.log.read']).canActivate(contextWith(user))).toBe(true);
  });

  it('permite cuando el usuario tiene todos los permisos', () => {
    const user: Partial<AuthenticatedUser> = {
      id: 'u1',
      isSuperAdmin: false,
      permissions: ['audit.log.read', 'users.read'],
    };
    expect(buildGuard(['audit.log.read']).canActivate(contextWith(user))).toBe(true);
  });

  it('rechaza con 403 cuando falta un permiso e informa cuál', () => {
    const user: Partial<AuthenticatedUser> = {
      id: 'u1',
      isSuperAdmin: false,
      permissions: ['users.read'],
    };
    try {
      buildGuard(['audit.log.read', 'users.read']).canActivate(contextWith(user));
      fail('Debió lanzar ForbiddenError');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenError);
      expect((error as ForbiddenError).details).toEqual({
        missingPermissions: ['audit.log.read'],
      });
    }
  });

  it('rechaza con 401 cuando no hay usuario autenticado', () => {
    expect(() => buildGuard(['audit.log.read']).canActivate(contextWith(undefined))).toThrow(
      UnauthorizedError,
    );
  });

  it('permite cuando el usuario tiene al menos uno de los permisos alternativos', () => {
    const user: Partial<AuthenticatedUser> = {
      id: 'u1',
      isSuperAdmin: false,
      permissions: ['sales.sale.pay'],
    };
    expect(
      buildGuard(undefined, ['sales.sale.pay', 'sales.sale.authorize']).canActivate(
        contextWith(user),
      ),
    ).toBe(true);
  });

  it('rechaza cuando el usuario no tiene ninguno de los permisos alternativos', () => {
    const user: Partial<AuthenticatedUser> = {
      id: 'u1',
      isSuperAdmin: false,
      permissions: ['sales.sale.read'],
    };
    try {
      buildGuard(undefined, ['sales.sale.pay', 'sales.sale.authorize']).canActivate(
        contextWith(user),
      );
      fail('Debió lanzar ForbiddenError');
    } catch (error) {
      expect(error).toBeInstanceOf(ForbiddenError);
      expect((error as ForbiddenError).details).toEqual({
        missingPermissions: ['sales.sale.pay', 'sales.sale.authorize'],
      });
    }
  });

  it('sigue exigiendo todos los permisos cuando se declaran como obligatorios', () => {
    const user: Partial<AuthenticatedUser> = {
      id: 'u1',
      isSuperAdmin: false,
      permissions: ['sales.sale.pay'],
    };
    expect(() =>
      buildGuard(['sales.sale.pay', 'sales.sale.authorize']).canActivate(contextWith(user)),
    ).toThrow(ForbiddenError);
  });
});
