import { ForbiddenError } from '../exceptions/app-error';
import type { AuthenticatedUser } from '../types/authenticated-user';

/**
 * Devuelve los ids de sucursal que el usuario puede consultar.
 * `null` significa alcance total (superadministrador).
 */
export function allowedBranchIds(user: AuthenticatedUser): string[] | null {
  if (user.isSuperAdmin) return null;
  return user.branches.map((branch) => branch.id);
}

export function assertBranchInScope(
  user: AuthenticatedUser,
  branchId: string | null | undefined,
): void {
  if (!branchId || user.isSuperAdmin) return;
  if (!user.branches.some((branch) => branch.id === branchId)) {
    throw new ForbiddenError(
      'BRANCH_SCOPE_DENIED',
      'La sucursal no pertenece a su alcance autorizado.',
      { branchId },
    );
  }
}
