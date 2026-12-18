'use client';

import { Loader2 } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import * as React from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { ThemeSync } from '@/components/providers/theme-sync';
import { Breadcrumbs } from '@/components/layout/breadcrumbs';
import { Sidebar } from '@/components/layout/sidebar';
import { Topbar } from '@/components/layout/topbar';
import { ErrorState } from '@/components/shared/error-state';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { TooltipProvider } from '@/components/ui/tooltip';
import { isSellerOnly } from '@/lib/permissions';
import { cn } from '@/lib/utils';

const COLLAPSE_KEY = 'euma-sidebar-collapsed';

function FullScreenLoader(): React.JSX.Element {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background">
      <span className="flex size-14 items-center justify-center rounded-xl bg-primary text-xl font-black text-primary-foreground shadow-lg">
        E
      </span>
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        Verificando sesión…
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { status, user, bootstrapError, retryBootstrap } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const redirectedToLoginRef = React.useRef(false);

  React.useEffect(() => {
    setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === 'true');
  }, []);

  React.useEffect(() => {
    if (status === 'authenticated' || status === 'loading') {
      redirectedToLoginRef.current = false;
      return;
    }

    if (status !== 'anonymous' || redirectedToLoginRef.current) return;
    redirectedToLoginRef.current = true;

    const safeNext =
      pathname && pathname.startsWith('/dashboard') && pathname !== '/dashboard'
        ? `?next=${encodeURIComponent(pathname)}`
        : '';
    router.replace(`/login${safeNext}`);
  }, [status, pathname, router]);

  React.useEffect(() => {
    if (!user?.mustChangePassword) return;
    if (pathname !== '/dashboard/seguridad/contrasena') {
      router.replace('/dashboard/seguridad/contrasena?required=1');
    }
  }, [user, pathname, router]);

  React.useEffect(() => {
    if (!isSellerOnly(user) || user?.mustChangePassword || !pathname) return;
    const allowed =
      pathname === '/dashboard/sales' ||
      pathname.startsWith('/dashboard/sales/') ||
      pathname === '/dashboard/seguridad/contrasena' ||
      pathname === '/dashboard/403';
    if (!allowed) {
      router.replace('/dashboard/sales');
    }
  }, [user, pathname, router]);

  function toggleCollapsed(): void {
    setCollapsed((current) => {
      const next = !current;
      window.localStorage.setItem(COLLAPSE_KEY, String(next));
      return next;
    });
  }

  if (status === 'loading') return <FullScreenLoader />;

  if (status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-lg space-y-4">
          <div className="text-center">
            <span className="mx-auto flex size-14 items-center justify-center rounded-xl bg-primary text-xl font-black text-primary-foreground">
              E
            </span>
            <h1 className="mt-4 text-lg font-bold">No se pudo verificar la sesión</h1>
            <p className="text-sm text-muted-foreground">
              Verifique que la API esté disponible e intente nuevamente.
            </p>
          </div>
          <ErrorState error={bootstrapError} onRetry={retryBootstrap} />
        </div>
      </div>
    );
  }

  if (!user) return <FullScreenLoader />;

  return (
    <TooltipProvider delayDuration={150}>
      <ThemeSync />
      <div className="min-h-screen bg-background">
        <Sidebar collapsed={collapsed} />
        <div
          className={cn(
            'flex min-h-screen flex-col transition-[padding] duration-200',
            collapsed ? 'lg:pl-[76px]' : 'lg:pl-64',
          )}
        >
          <Topbar
            collapsed={collapsed}
            onToggleCollapse={toggleCollapsed}
            onOpenMobileMenu={() => setMobileOpen(true)}
          />
          <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
            <Breadcrumbs />
            {children}
          </main>
          <footer className="border-t border-border px-4 py-4 text-center text-xs text-muted-foreground sm:px-6">
            EUMAQUIMIN ERP · Fase 1 · Fundación del sistema
          </footer>
        </div>
      </div>

      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent
          className="left-0 top-0 flex h-dvh max-h-dvh w-72 max-w-[85vw] translate-x-0 translate-y-0 flex-col overflow-hidden rounded-none border-y-0 border-l-0 bg-sidebar p-0"
          aria-describedby={undefined}
        >
          <DialogTitle className="sr-only">Menú de navegación</DialogTitle>
          <Sidebar
            mobile
            onNavigate={() => setMobileOpen(false)}
            onClose={() => setMobileOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}
