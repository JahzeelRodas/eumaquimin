'use client';

import { ChevronRight, Home } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as React from 'react';
import { BREADCRUMB_LABELS } from '@/lib/navigation';

export function Breadcrumbs(): React.JSX.Element | null {
  const pathname = usePathname();
  if (!pathname || pathname === '/dashboard') return null;

  const segments = pathname.split('/').filter(Boolean);
  const crumbs = segments.map((segment, index) => ({
    href: `/${segments.slice(0, index + 1).join('/')}`,
    label: BREADCRUMB_LABELS[segment] ?? segment,
    isLast: index === segments.length - 1,
  }));

  return (
    <nav aria-label="Ruta de navegación" className="mb-4">
      <ol className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <li>
          <Link
            href="/dashboard"
            className="flex items-center gap-1 rounded px-1 py-0.5 transition-colors hover:text-foreground"
          >
            <Home className="size-3.5" aria-hidden />
            Inicio
          </Link>
        </li>
        {crumbs.map((crumb) => (
          <li key={crumb.href} className="flex items-center gap-1.5">
            <ChevronRight className="size-3.5 opacity-60" aria-hidden />
            {crumb.isLast ? (
              <span aria-current="page" className="font-medium text-foreground">
                {crumb.label}
              </span>
            ) : (
              <Link
                href={crumb.href}
                className="rounded px-1 py-0.5 transition-colors hover:text-foreground"
              >
                {crumb.label}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
