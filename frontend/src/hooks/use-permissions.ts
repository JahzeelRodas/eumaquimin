'use client';

import * as React from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import {
  canViewFinancial,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
} from '@/lib/permissions';

export interface PermissionsApi {
  user: ReturnType<typeof useAuth>['user'];
  can: (permission: string) => boolean;
  canAny: (permissions: readonly string[]) => boolean;
  canAll: (permissions: readonly string[]) => boolean;
  canViewFinancial: boolean;
}

export function usePermissions(): PermissionsApi {
  const { user } = useAuth();
  return React.useMemo(
    () => ({
      user,
      can: (permission: string) => hasPermission(user, permission),
      canAny: (permissions: readonly string[]) => hasAnyPermission(user, permissions),
      canAll: (permissions: readonly string[]) => hasAllPermissions(user, permissions),
      canViewFinancial: canViewFinancial(user),
    }),
    [user],
  );
}
