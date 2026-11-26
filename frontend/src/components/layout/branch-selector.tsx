'use client';

import { Building2, Check, ChevronsUpDown } from 'lucide-react';
import * as React from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const STORAGE_KEY = 'euma-active-branch';

export function BranchSelector(): React.JSX.Element {
  const { user } = useAuth();
  const [activeBranchId, setActiveBranchId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!user) return;
    const stored = window.localStorage.getItem(STORAGE_KEY);
    const valid = user.branches.some((branch) => branch.id === stored);
    if (valid) {
      setActiveBranchId(stored);
    } else if (user.branches.length === 1) {
      setActiveBranchId(user.branches[0]?.id ?? null);
    }
  }, [user]);

  function selectBranch(branchId: string): void {
    setActiveBranchId(branchId);
    window.localStorage.setItem(STORAGE_KEY, branchId);
  }

  const branches = user?.branches ?? [];
  const active = branches.find((branch) => branch.id === activeBranchId);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="h-9 max-w-[220px] justify-between gap-2 bg-card"
          disabled={branches.length === 0}
          aria-label="Seleccionar sucursal activa"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Building2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <span className="truncate text-xs font-semibold">
              {active?.name ?? (branches.length ? 'Seleccionar sucursal' : 'Sin sucursal')}
            </span>
          </span>
          <ChevronsUpDown className="size-3.5 shrink-0 opacity-60" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Sucursal activa</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {branches.map((branch) => (
          <DropdownMenuItem key={branch.id} onSelect={() => selectBranch(branch.id)}>
            <span className="flex-1 truncate">
              {branch.name}
              <span className="ml-2 text-xs text-muted-foreground">{branch.code}</span>
            </span>
            {activeBranchId === branch.id ? <Check className="size-4 text-success" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
