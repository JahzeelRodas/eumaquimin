import { describe, expect, it } from 'vitest';
import {
  canViewFinancial,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  userDisplayName,
  userInitials,
} from '@/lib/permissions';
import type { AuthenticatedUser } from '@/types/auth';

const baseUser: AuthenticatedUser = {
  id: 'u1',
  email: 'ana@example.local',
  firstName: 'Ana',
  lastName: 'Torres',
  username: 'atorres',
  status: 'ACTIVE',
  mustChangePassword: false,
  themePreference: 'SYSTEM',
  roles: ['AUDITOR'],
  permissions: ['audit.log.read', 'users.read'],
  branches: [],
  isSuperAdmin: false,
  hasFinancialAccess: false,
  lastLoginAt: null,
};

describe('permissions', () => {
  it('evalúa permisos individuales y compuestos', () => {
    expect(hasPermission(baseUser, 'audit.log.read')).toBe(true);
    expect(hasPermission(baseUser, 'sales.create')).toBe(false);
    expect(hasAnyPermission(baseUser, ['sales.create', 'users.read'])).toBe(true);
    expect(hasAllPermissions(baseUser, ['audit.log.read', 'sales.create'])).toBe(false);
  });

  it('el superadministrador siempre tiene acceso', () => {
    const superAdmin = { ...baseUser, isSuperAdmin: true, permissions: [] };
    expect(hasPermission(superAdmin, 'anything.at.all')).toBe(true);
    expect(hasAnyPermission(superAdmin, ['x'])).toBe(true);
    expect(hasAllPermissions(superAdmin, ['x', 'y'])).toBe(true);
  });

  it('considera el acceso financiero explícito', () => {
    expect(canViewFinancial(baseUser)).toBe(false);
    expect(canViewFinancial({ ...baseUser, hasFinancialAccess: true })).toBe(true);
    expect(canViewFinancial({ ...baseUser, isSuperAdmin: true })).toBe(true);
    expect(canViewFinancial(null)).toBe(false);
  });

  it('genera nombre e iniciales', () => {
    expect(userDisplayName(baseUser)).toBe('Ana Torres');
    expect(userInitials(baseUser)).toBe('AT');
    expect(userInitials(null)).toBe('?');
  });
});
