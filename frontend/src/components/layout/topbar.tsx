'use client';

import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import * as React from 'react';
import { BranchSelector } from '@/components/layout/branch-selector';
import { ThemeToggle } from '@/components/layout/theme-toggle';
import { UserMenu } from '@/components/layout/user-menu';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export interface TopbarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenMobileMenu: () => void;
}

export function Topbar({
  collapsed,
  onToggleCollapse,
  onOpenMobileMenu,
}: TopbarProps): React.JSX.Element {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div className="flex h-16 items-center gap-2 px-3 sm:px-5">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          onClick={onOpenMobileMenu}
          aria-label="Abrir menú"
        >
          <Menu className="size-5" aria-hidden />
        </Button>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="hidden lg:inline-flex"
              onClick={onToggleCollapse}
              aria-label={collapsed ? 'Expandir barra lateral' : 'Contraer barra lateral'}
            >
              {collapsed ? (
                <PanelLeftOpen className="size-4" aria-hidden />
              ) : (
                <PanelLeftClose className="size-4" aria-hidden />
              )}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {collapsed ? 'Expandir menú' : 'Contraer menú'}
          </TooltipContent>
        </Tooltip>

        <div className="mx-1 hidden h-6 w-px bg-border sm:block" aria-hidden />
        <BranchSelector />

        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          <div className="mx-1 h-6 w-px bg-border" aria-hidden />
          <UserMenu />
        </div>
      </div>
    </header>
  );
}
