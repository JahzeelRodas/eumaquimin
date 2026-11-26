'use client';

import {
  Activity,
  ArrowRight,
  Building2,
  CheckCircle2,
  Database,
  KeyRound,
  MonitorSmartphone,
  ScrollText,
  ShieldCheck,
  UsersRound,
} from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/error-state';
import { StatusBadge } from '@/components/shared/status-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { usePermissions } from '@/hooks/use-permissions';
import { apiFetch } from '@/lib/api-client';
import { formatDateTime, formatNumber } from '@/lib/format';
import type { HealthStatus, SessionSummary } from '@/types/auth';

const FOUNDATION_ITEMS = [
  { label: 'Autenticación con cookies httpOnly y refresh rotativo', icon: ShieldCheck },
  { label: 'Auditoría append-only con trazabilidad', icon: ScrollText },
  { label: 'Permisos efectivos y alcance por sucursal', icon: UsersRound },
  { label: 'Gestión de sesiones concurrentes', icon: MonitorSmartphone },
  { label: 'Idempotencia y trace ID en la API', icon: Activity },
];

const NEXT_PHASES = [
  { phase: 'Fase 2', title: 'Estructura empresarial', detail: 'Sucursales, usuarios, socios y maestros.' },
  { phase: 'Fase 3', title: 'Productos e inventario', detail: 'Catálogo, kardex, transferencias y conteos.' },
  { phase: 'Fase 4', title: 'Compras y recepciones', detail: 'Órdenes, recepciones y costos.' },
];

export function DashboardOverview(): React.JSX.Element {
  const { user } = useAuth();
  const { can } = usePermissions();
  const [health, setHealth] = React.useState<HealthStatus | null>(null);
  const [healthError, setHealthError] = React.useState<unknown>(null);
  const [healthLoading, setHealthLoading] = React.useState(true);
  const [sessions, setSessions] = React.useState<SessionSummary[] | null>(null);
  const [sessionsError, setSessionsError] = React.useState<unknown>(null);
  const [reloadToken, setReloadToken] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    setHealthLoading(true);
    apiFetch<HealthStatus>('/health', { skipAuthRefresh: true })
      .then((result) => {
        if (cancelled) return;
        setHealth(result);
        setHealthError(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setHealth(null);
        setHealthError(error);
      })
      .finally(() => {
        if (!cancelled) setHealthLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadToken]);

  React.useEffect(() => {
    let cancelled = false;
    apiFetch<{ data: SessionSummary[] }>('/auth/sessions')
      .then((result) => {
        if (cancelled) return;
        setSessions(result.data);
        setSessionsError(null);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setSessions([]);
        setSessionsError(error);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!user) return <></>;

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Activity}
        title={`Hola, ${user.firstName}`}
        description={`Panel de control de la fundación del sistema. Última conexión: ${formatDateTime(user.lastLoginAt)}.`}
        actions={
          can('audit.log.read') ? (
            <Button asChild variant="outline">
              <Link href="/dashboard/auditoria">
                <ScrollText className="size-4" aria-hidden />
                Ver auditoría
              </Link>
            </Button>
          ) : undefined
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Estado del servicio</CardDescription>
              <Database className="size-4 text-muted-foreground" aria-hidden />
            </div>
            <CardTitle className="text-2xl">
              {healthLoading ? (
                <Skeleton className="h-7 w-24" />
              ) : health ? (
                <StatusBadge status={health.database.toUpperCase()} />
              ) : (
                <StatusBadge status="DOWN" />
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {healthLoading ? (
              <Skeleton className="h-4 w-32" />
            ) : health ? (
              <p className="text-xs text-muted-foreground">
                API v{health.version} · {health.databaseLatencyMs ?? 0} ms ·{' '}
                {formatNumber(health.uptimeSeconds)} s activo
              </p>
            ) : (
              <p className="text-xs text-destructive">No se pudo consultar la API.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Sesiones activas</CardDescription>
              <MonitorSmartphone className="size-4 text-muted-foreground" aria-hidden />
            </div>
            <CardTitle className="text-2xl">
              {sessions === null ? (
                <Skeleton className="h-7 w-12" />
              ) : (
                formatNumber(sessions.length)
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Link
              href="/dashboard/perfil/sesiones"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              Gestionar sesiones
              <ArrowRight className="size-3" aria-hidden />
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Roles asignados</CardDescription>
              <UsersRound className="size-4 text-muted-foreground" aria-hidden />
            </div>
            <CardTitle className="text-2xl">{formatNumber(user.roles.length)}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-1.5">
            {user.roles.length ? (
              user.roles.map((role) => (
                <Badge key={role} variant="secondary">
                  {role}
                </Badge>
              ))
            ) : (
              <p className="text-xs text-muted-foreground">Sin roles asignados.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardDescription>Sucursales autorizadas</CardDescription>
              <Building2 className="size-4 text-muted-foreground" aria-hidden />
            </div>
            <CardTitle className="text-2xl">{formatNumber(user.branches.length)}</CardTitle>
          </CardHeader>
          <CardContent>
            {user.branches.length ? (
              <p className="truncate text-xs text-muted-foreground">
                {user.branches.map((branch) => branch.name).join(' · ')}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">Sin sucursales asignadas.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {healthError ? <ErrorState error={healthError} onRetry={() => setReloadToken((value) => value + 1)} /> : null}
      {sessionsError ? (
        <ErrorState
          error={sessionsError}
          title="No se pudo consultar las sesiones"
          onRetry={() => setReloadToken((value) => value + 1)}
        />
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Fundación de Fase 1</CardTitle>
            <CardDescription>
              Capacidades entregadas y verificadas en esta etapa del sistema.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3">
              {FOUNDATION_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.label} className="flex items-start gap-3 text-sm">
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-success/10 text-success">
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span className="flex-1">{item.label}</span>
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Accesos rápidos</CardTitle>
            <CardDescription>Opciones disponibles según sus permisos efectivos.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2">
            {can('audit.log.read') ? (
              <Button asChild variant="outline" className="justify-between">
                <Link href="/dashboard/auditoria">
                  <span className="flex items-center gap-2">
                    <ScrollText className="size-4" aria-hidden />
                    Auditoría del sistema
                  </span>
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </Button>
            ) : null}
            <Button asChild variant="outline" className="justify-between">
              <Link href="/dashboard/perfil/sesiones">
                <span className="flex items-center gap-2">
                  <MonitorSmartphone className="size-4" aria-hidden />
                  Sesiones activas
                </span>
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
            <Button asChild variant="outline" className="justify-between">
              <Link href="/dashboard/perfil">
                <span className="flex items-center gap-2">
                  <UsersRound className="size-4" aria-hidden />
                  Mi perfil y permisos
                </span>
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
            <Button asChild variant="outline" className="justify-between">
              <Link href="/dashboard/seguridad/contrasena">
                <span className="flex items-center gap-2">
                  <KeyRound className="size-4" aria-hidden />
                  Cambiar contraseña
                </span>
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Próximas fases</CardTitle>
          <CardDescription>
            Módulos planificados. No están habilitados en la Fase 1 para evitar operaciones
            incompletas.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          {NEXT_PHASES.map((item) => (
            <div key={item.phase} className="rounded-lg border border-border bg-muted/30 p-4">
              <Badge variant="secondary">{item.phase}</Badge>
              <p className="mt-2 text-sm font-semibold">{item.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">{item.detail}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
