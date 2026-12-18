'use client';

import { Building2, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as React from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { usePermissions } from '@/hooks/use-permissions';
import { NAVIGATION_GROUPS } from '@/lib/navigation';
import { isSellerOnly } from '@/lib/permissions';
import { cn } from '@/lib/utils';

export interface SidebarProps {
  collapsed?: boolean;
  onNavigate?: () => void;
  onClose?: () => void;
  mobile?: boolean;
}

export function Brand({
  collapsed = false,
  onClose,
}: {
  collapsed?: boolean;
  onClose?: () => void;
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-between gap-2 px-4 py-5',
        collapsed && 'justify-center px-2',
      )}
    >
      <div className={cn('flex min-w-0 items-center gap-3', collapsed && 'justify-center')}>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent text-base font-black text-accent-foreground shadow-sm">
          E
        </span>
        {!collapsed ? (
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-wide text-sidebar-foreground">
              EUMAQUIMIN
            </p>
            <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-sidebar-muted">
              ERP · Fase 1
            </p>
          </div>
        ) : null}
      </div>

      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar menú"
          className="flex size-8 shrink-0 items-center justify-center rounded-lg text-sidebar-muted transition-colors hover:bg-sidebar-active/70 hover:text-sidebar-foreground"
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}

export function Sidebar({
  collapsed = false,
  onNavigate,
  onClose,
  mobile = false,
}: SidebarProps): React.JSX.Element {
  const pathname = usePathname() ?? '';
  const { user } = useAuth();
  const { can } = usePermissions();

  const sellerOnly = isSellerOnly(user);
  const sourceGroups = sellerOnly
    ? NAVIGATION_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => item.href === '/dashboard/sales'),
      }))
    : NAVIGATION_GROUPS;

  const groups = sourceGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.permission || can(item.permission)),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <aside
      className={cn(
        'flex min-h-0 flex-col bg-sidebar text-sidebar-foreground',
        mobile
          ? 'h-dvh max-h-dvh w-full overflow-hidden'
          : 'fixed inset-y-0 left-0 z-30 hidden h-dvh border-r border-sidebar-border lg:flex',
        !mobile && (collapsed ? 'w-[76px]' : 'w-64'),
      )}
      aria-label="Navegación principal"
    >
      <Brand collapsed={!mobile && collapsed} onClose={mobile ? onClose : undefined} />

      <div
        className={cn(
          'mx-4 h-px shrink-0 bg-sidebar-border',
          collapsed && !mobile && 'mx-2',
        )}
      />

      <nav className="scrollbar-thin min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain touch-pan-y px-3 py-4 pb-6">
        {groups.map((group) => (
          <div key={group.label}>
            {!collapsed || mobile ? (
              <p className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-sidebar-muted">
                {group.label}
              </p>
            ) : (
              <div className="mx-2 mb-2 h-px bg-sidebar-border" />
            )}
            <ul className="space-y-1">
              {group.items.map((item) => {
                const isSalesRoot = item.href === '/dashboard/sales';
                const active =
                  item.href === '/dashboard'
                    ? pathname === '/dashboard'
                    : isSalesRoot
                      ? pathname === '/dashboard/sales'
                      : pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                const link = (
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                      active
                        ? 'bg-sidebar-active text-sidebar-foreground shadow-sm'
                        : 'text-sidebar-muted hover:bg-sidebar-active/60 hover:text-sidebar-foreground',
                      collapsed && !mobile && 'justify-center px-2',
                    )}
                  >
                    <Icon className="size-[18px] shrink-0" aria-hidden />
                    {!collapsed || mobile ? <span className="truncate">{item.label}</span> : null}
                    {active && (!collapsed || mobile) ? (
                      <span className="ml-auto size-1.5 rounded-full bg-accent" aria-hidden />
                    ) : null}
                  </Link>
                );

                if (collapsed && !mobile) {
                  return (
                    <li key={item.href}>
                      <Tooltip>
                        <TooltipTrigger asChild>{link}</TooltipTrigger>
                        <TooltipContent side="right">{item.label}</TooltipContent>
                      </Tooltip>
                    </li>
                  );
                }
                return <li key={item.href}>{link}</li>;
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div
        className={cn(
          'shrink-0 border-t border-sidebar-border p-4',
          collapsed && !mobile && 'px-2',
        )}
      >
        <div
          className={cn(
            'flex items-center gap-2 text-xs text-sidebar-muted',
            collapsed && !mobile && 'justify-center',
          )}
        >
          <Building2 className="size-4 shrink-0" aria-hidden />
          {!collapsed || mobile ? (
            <span className="truncate">
              {user?.branches.length
                ? `${user.branches.length} sucursal${user.branches.length === 1 ? '' : 'es'}`
                : 'Sin sucursales'}
            </span>
          ) : null}
        </div>
      </div>
    </aside>
  );
}
