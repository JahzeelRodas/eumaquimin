'use client';

import { KeyRound, LogOut, MonitorSmartphone, ShieldAlert, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { getErrorMessage } from '@/lib/api-client';
import { isSellerOnly, userDisplayName, userInitials } from '@/lib/permissions';

export function UserMenu(): React.JSX.Element {
  const { user, logout, logoutAll } = useAuth();
  const router = useRouter();
  const [confirmAll, setConfirmAll] = React.useState(false);
  const [working, setWorking] = React.useState(false);

  if (!user) {
    return <span className="size-9 rounded-full bg-muted" aria-hidden />;
  }

  const sellerOnly = isSellerOnly(user);

  async function handleLogout(): Promise<void> {
    setWorking(true);
    try {
      await logout();
      router.replace('/login');
      router.refresh();
    } catch (error) {
      toast.error('No se pudo cerrar la sesión', { description: getErrorMessage(error) });
      setWorking(false);
    }
  }

  async function handleLogoutAll(): Promise<void> {
    setWorking(true);
    try {
      await logoutAll();
      setConfirmAll(false);
      toast.success('Todas las sesiones fueron cerradas.');
      router.replace('/login');
      router.refresh();
    } catch (error) {
      toast.error('No se pudieron cerrar las sesiones', { description: getErrorMessage(error) });
      setWorking(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="h-10 gap-2 px-2" aria-label="Menú de usuario">
            <Avatar>
              <AvatarFallback>{userInitials(user)}</AvatarFallback>
            </Avatar>
            <span className="hidden min-w-0 flex-col items-start text-left xl:flex">
              <span className="max-w-36 truncate text-xs font-semibold">
                {userDisplayName(user)}
              </span>
              <span className="max-w-36 truncate text-[11px] text-muted-foreground">
                {user.email}
              </span>
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="normal-case tracking-normal">
            <span className="block text-sm font-semibold text-foreground">
              {userDisplayName(user)}
            </span>
            <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
            <span className="mt-1 block text-[11px] text-muted-foreground">
              {user.roles.join(', ') || 'Sin rol asignado'}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {!sellerOnly ? (
            <>
              <DropdownMenuItem asChild>
                <Link href="/dashboard/perfil">
                  <UserRound className="size-4" aria-hidden />
                  Mi perfil
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/dashboard/perfil/sesiones">
                  <MonitorSmartphone className="size-4" aria-hidden />
                  Sesiones activas
                </Link>
              </DropdownMenuItem>
            </>
          ) : null}
          <DropdownMenuItem asChild>
            <Link href="/dashboard/seguridad/contrasena">
              <KeyRound className="size-4" aria-hidden />
              Cambiar contraseña
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={working} onSelect={() => void handleLogout()}>
            <LogOut className="size-4" aria-hidden />
            Cerrar sesión
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={working}
            className="text-destructive focus:text-destructive"
            onSelect={() => setConfirmAll(true)}
          >
            <ShieldAlert className="size-4" aria-hidden />
            Cerrar todas las sesiones
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirmAll} onOpenChange={setConfirmAll}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cerrar todas las sesiones?</AlertDialogTitle>
            <AlertDialogDescription>
              Se revocarán todas las sesiones activas de su usuario, incluida esta. Deberá iniciar
              sesión nuevamente en todos sus dispositivos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={working}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={working} onClick={() => void handleLogoutAll()}>
              {working ? 'Cerrando…' : 'Cerrar todas'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
