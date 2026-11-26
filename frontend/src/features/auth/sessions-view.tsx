'use client';

import { Loader2, LogOut, MonitorSmartphone, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import * as React from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { TableSkeleton } from '@/components/shared/loading-state';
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
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch, getErrorMessage } from '@/lib/api-client';
import { formatDateTime } from '@/lib/format';
import { describeUserAgent } from '@/lib/user-agent';
import type { SessionSummary } from '@/types/auth';

type PendingAction =
  | { type: 'one'; session: SessionSummary }
  | { type: 'all' }
  | null;

export function SessionsView(): React.JSX.Element {
  const { refreshUser } = useAuth();
  const router = useRouter();
  const [sessions, setSessions] = React.useState<SessionSummary[] | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [loading, setLoading] = React.useState(true);
  const [pending, setPending] = React.useState<PendingAction>(null);
  const [working, setWorking] = React.useState(false);

  const load = React.useCallback(async (): Promise<void> => {
    setLoading(true);
    try {
      const result = await apiFetch<{ data: SessionSummary[] }>('/auth/sessions');
      setSessions(result.data);
      setError(null);
    } catch (loadError) {
      setSessions(null);
      setError(loadError);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function confirmAction(): Promise<void> {
    if (!pending) return;
    setWorking(true);
    try {
      if (pending.type === 'one') {
        const result = await apiFetch<{ revoked: boolean; current: boolean }>(
          `/auth/sessions/${pending.session.id}`,
          { method: 'DELETE' },
        );
        if (result.current) {
          toast.success('Sesión actual cerrada.');
          router.replace('/login');
          router.refresh();
          return;
        }
        toast.success('Sesión revocada.');
        await load();
      } else {
        await apiFetch('/auth/sessions', { method: 'DELETE' });
        toast.success('Todas las sesiones fueron cerradas.');
        router.replace('/login');
        router.refresh();
        return;
      }
      setPending(null);
    } catch (actionError) {
      toast.error('No se pudo completar la acción', {
        description: getErrorMessage(actionError),
      });
    } finally {
      setWorking(false);
    }
  }

  async function refresh(): Promise<void> {
    await Promise.all([load(), refreshUser()]);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={MonitorSmartphone}
        title="Sesiones activas"
        description="Revise los dispositivos con acceso a su cuenta y cierre las sesiones que no reconozca."
        actions={
          <>
            <Button variant="outline" onClick={() => void refresh()} disabled={loading}>
              <RefreshCw className="size-4" aria-hidden />
              Actualizar
            </Button>
            <Button
              variant="destructive"
              onClick={() => setPending({ type: 'all' })}
              disabled={!sessions?.length}
            >
              <LogOut className="size-4" aria-hidden />
              Cerrar todas
            </Button>
          </>
        }
      />

      <Alert variant="info">
        <ShieldAlert aria-hidden />
        <AlertTitle>Control de sesiones concurrentes</AlertTitle>
        <AlertDescription>
          El backend aplica un límite de sesiones simultáneas y revoca las más antiguas cuando se
          supera. Cerrar una sesión invalida su refresh token de inmediato.
        </AlertDescription>
      </Alert>

      <Card>
        <CardContent className="pt-5">
          {loading ? (
            <TableSkeleton />
          ) : error ? (
            <ErrorState error={error} onRetry={() => void load()} />
          ) : !sessions?.length ? (
            <EmptyState
              icon={MonitorSmartphone}
              title="No hay sesiones activas"
              description="Inicie sesión nuevamente para crear una sesión."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Dispositivo</TableHead>
                  <TableHead>Dirección IP</TableHead>
                  <TableHead>Creada</TableHead>
                  <TableHead>Último uso</TableHead>
                  <TableHead>Expira</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sessions.map((session) => (
                  <TableRow key={session.id}>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <span className="font-medium">{describeUserAgent(session.userAgent)}</span>
                        {session.isCurrent ? (
                          <Badge variant="success" className="w-fit">
                            Sesión actual
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {session.ipAddress ?? '—'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDateTime(session.createdAt)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDateTime(session.lastUsedAt)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDateTime(session.expiresAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setPending({ type: 'one', session })}
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                        Revocar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.type === 'all' ? '¿Cerrar todas las sesiones?' : '¿Revocar esta sesión?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.type === 'all'
                ? 'Se cerrará el acceso desde todos los dispositivos, incluida esta sesión. Deberá iniciar sesión nuevamente.'
                : pending?.type === 'one' && pending.session.isCurrent
                  ? 'Esta es su sesión actual. Al revocarla se cerrará su acceso y volverá al inicio de sesión.'
                  : 'El dispositivo seleccionado perderá el acceso inmediatamente.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={working}>Cancelar</AlertDialogCancel>
            <AlertDialogAction disabled={working} onClick={() => void confirmAction()}>
              {working ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              {working ? 'Procesando…' : 'Confirmar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
