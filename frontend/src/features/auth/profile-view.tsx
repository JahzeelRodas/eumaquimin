'use client';

import {
  Building2,
  Check,
  KeyRound,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  MonitorSmartphone,
  Sun,
  UserRound,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { PageHeader } from '@/components/shared/page-header';
import { StatusBadge } from '@/components/shared/status-badge';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { getErrorMessage } from '@/lib/api-client';
import { formatDateTime, formatNumber } from '@/lib/format';
import { userDisplayName, userInitials } from '@/lib/permissions';
import type { ThemePreference } from '@/types/auth';

const THEME_OPTIONS: Array<{
  value: ThemePreference;
  theme: 'light' | 'dark' | 'system';
  label: string;
  description: string;
  icon: typeof Sun;
}> = [
  { value: 'LIGHT', theme: 'light', label: 'Claro', description: 'Fondo claro', icon: Sun },
  { value: 'DARK', theme: 'dark', label: 'Oscuro', description: 'Fondo oscuro', icon: Moon },
  { value: 'SYSTEM', theme: 'system', label: 'Automático', description: 'Según el sistema', icon: Monitor },
];

export function ProfileView(): React.JSX.Element {
  const { user, updateTheme, logoutAll } = useAuth();
  const { setTheme } = useTheme();
  const router = useRouter();
  const [savingTheme, setSavingTheme] = React.useState<ThemePreference | null>(null);
  const [confirmLogoutAll, setConfirmLogoutAll] = React.useState(false);
  const [working, setWorking] = React.useState(false);

  if (!user) return <></>;

  const visiblePermissions = user.permissions.slice(0, 12);
  const remainingPermissions = user.permissions.length - visiblePermissions.length;

  async function chooseTheme(option: (typeof THEME_OPTIONS)[number]): Promise<void> {
    setTheme(option.theme);
    setSavingTheme(option.value);
    try {
      await updateTheme(option.value);
      toast.success(`Tema ${option.label.toLowerCase()} aplicado.`);
    } catch (error) {
      toast.error('No se pudo guardar el tema', { description: getErrorMessage(error) });
      setTheme(user!.themePreference.toLowerCase());
    } finally {
      setSavingTheme(null);
    }
  }

  async function handleLogoutAll(): Promise<void> {
    setWorking(true);
    try {
      await logoutAll();
      router.replace('/login');
      router.refresh();
    } catch (error) {
      toast.error('No se pudieron cerrar las sesiones', { description: getErrorMessage(error) });
      setWorking(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={UserRound}
        title="Mi perfil"
        description="Datos de la cuenta, roles efectivos, sucursales autorizadas y preferencias."
      />

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardContent className="pt-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
              <Avatar className="size-16 text-lg">
                <AvatarFallback className="text-lg">{userInitials(user)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold">{userDisplayName(user)}</h2>
                  <StatusBadge status={user.status} />
                  {user.isSuperAdmin ? <Badge variant="accent">Superadministrador</Badge> : null}
                </div>
                <p className="mt-0.5 truncate text-sm text-muted-foreground">{user.email}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Última conexión: {formatDateTime(user.lastLoginAt)}
                </p>
              </div>
            </div>

            <Separator className="my-5" />

            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Roles
                </dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {user.roles.length ? (
                    user.roles.map((role) => (
                      <Badge key={role} variant="secondary">
                        {role}
                      </Badge>
                    ))
                  ) : (
                    <span className="text-muted-foreground">Sin roles asignados</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Permisos efectivos
                </dt>
                <dd className="mt-1 flex items-center gap-2">
                  <span className="text-lg font-bold">{formatNumber(user.permissions.length)}</span>
                  {user.hasFinancialAccess ? (
                    <Badge variant="info">Acceso financiero</Badge>
                  ) : (
                    <Badge variant="outline">Sin acceso financiero</Badge>
                  )}
                </dd>
              </div>
            </dl>

            {visiblePermissions.length ? (
              <div className="mt-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Permisos principales
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {visiblePermissions.map((permission) => (
                    <Badge key={permission} variant="outline" className="font-mono text-[10px]">
                      {permission}
                    </Badge>
                  ))}
                  {remainingPermissions > 0 ? (
                    <Badge variant="secondary">+{remainingPermissions} más</Badge>
                  ) : null}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="size-4 text-muted-foreground" aria-hidden />
              Sucursales autorizadas
            </CardTitle>
            <CardDescription>Alcance asignado a su usuario.</CardDescription>
          </CardHeader>
          <CardContent>
            {user.branches.length ? (
              <ul className="space-y-2">
                {user.branches.map((branch) => (
                  <li
                    key={branch.id}
                    className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"
                  >
                    <span className="font-medium">{branch.name}</span>
                    <Badge variant="secondary" className="font-mono">
                      {branch.code}
                    </Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                No tiene sucursales asignadas. El administrador debe asignarlas para operar en fases
                posteriores.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Tema de la interfaz</CardTitle>
          <CardDescription>
            La preferencia se guarda en su usuario y se aplica sin recargar la página.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-3">
            {THEME_OPTIONS.map((option) => {
              const Icon = option.icon;
              const selected = user.themePreference === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => void chooseTheme(option)}
                  disabled={savingTheme !== null}
                  aria-pressed={selected}
                  className={`flex items-center gap-3 rounded-lg border p-3 text-left transition-colors ${
                    selected
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:bg-muted/50'
                  }`}
                >
                  <span
                    className={`flex size-9 items-center justify-center rounded-md ${
                      selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {savingTheme === option.value ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <Icon className="size-4" aria-hidden />
                    )}
                  </span>
                  <span className="flex-1">
                    <span className="block text-sm font-semibold">{option.label}</span>
                    <span className="block text-xs text-muted-foreground">{option.description}</span>
                  </span>
                  {selected ? <Check className="size-4 text-success" aria-hidden /> : null}
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Seguridad de la cuenta</CardTitle>
          <CardDescription>Acciones disponibles para proteger su acceso.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/dashboard/seguridad/contrasena">
              <KeyRound className="size-4" aria-hidden />
              Cambiar contraseña
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/dashboard/perfil/sesiones">
              <MonitorSmartphone className="size-4" aria-hidden />
              Gestionar sesiones
            </Link>
          </Button>
          <Button
            variant="destructive"
            onClick={() => setConfirmLogoutAll(true)}
          >
            <LogOut className="size-4" aria-hidden />
            Cerrar todas las sesiones
          </Button>
        </CardContent>
      </Card>

      <AlertDialog open={confirmLogoutAll} onOpenChange={setConfirmLogoutAll}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cerrar todas las sesiones?</AlertDialogTitle>
            <AlertDialogDescription>
              Se revocará el acceso desde todos los dispositivos, incluida esta sesión. Deberá
              iniciar sesión nuevamente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={working}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={working} onClick={() => void handleLogoutAll()}>
              {working ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              {working ? 'Procesando…' : 'Cerrar todas'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
