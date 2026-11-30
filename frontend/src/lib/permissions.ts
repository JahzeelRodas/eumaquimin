import type { AuthenticatedUser } from '@/types/auth';

export function hasPermission(
  user: AuthenticatedUser | null | undefined,
  permission: string,
): boolean {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  return user.permissions.includes(permission);
}

export function hasAnyPermission(
  user: AuthenticatedUser | null | undefined,
  permissions: readonly string[],
): boolean {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  return permissions.some((permission) => user.permissions.includes(permission));
}

export function hasAllPermissions(
  user: AuthenticatedUser | null | undefined,
  permissions: readonly string[],
): boolean {
  if (!user) return false;
  if (user.isSuperAdmin) return true;
  return permissions.every((permission) => user.permissions.includes(permission));
}

export function canViewFinancial(user: AuthenticatedUser | null | undefined): boolean {
  if (!user) return false;
  return user.isSuperAdmin || user.hasFinancialAccess;
}

const SELLER_ROLE = 'VENDEDOR';
const MANAGEMENT_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'GERENTE',
  'RESP_SUCURSAL',
  'RESP_ALMACEN',
] as const;

/**
 * Un usuario que solo tiene el rol VENDEDOR no debe ver el resto del ERP:
 * su única tarea es registrar ventas. Si comparte rol con un perfil de
 * gestión, se trata como usuario administrativo.
 */
export function isSellerOnly(user: AuthenticatedUser | null | undefined): boolean {
  if (!user || user.isSuperAdmin) return false;
  if (!user.roles.includes(SELLER_ROLE)) return false;
  return !user.roles.some((role) =>
    MANAGEMENT_ROLES.includes(role as (typeof MANAGEMENT_ROLES)[number]),
  );
}

export function userDisplayName(
  user: Pick<AuthenticatedUser, 'firstName' | 'lastName'> | null | undefined,
): string {
  if (!user) return '';
  return `${user.firstName} ${user.lastName}`.trim();
}

export function userInitials(
  user: Pick<AuthenticatedUser, 'firstName' | 'lastName'> | null | undefined,
): string {
  if (!user) return '?';
  const first = user.firstName.trim().charAt(0);
  const last = user.lastName.trim().charAt(0);
  return `${first}${last}`.toUpperCase() || '?';
}
