'use client';

import {
  ChevronLeft,
  ChevronRight,
  Filter,
  Loader2,
  RefreshCw,
  ScrollText,
  Search,
  ShieldAlert,
} from 'lucide-react';
import * as React from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { ForbiddenState } from '@/components/shared/forbidden-state';
import { TableSkeleton } from '@/components/shared/loading-state';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { usePermissions } from '@/hooks/use-permissions';
import { apiFetch, buildQuery } from '@/lib/api-client';
import { formatDateTime, formatNumber, humanizeCode } from '@/lib/format';
import type { AuditLogEntry, PaginatedResult } from '@/types/auth';

interface AppliedFilters {
  action: string;
  entityType: string;
}

export function AuditView(): React.JSX.Element {
  const { can, canViewFinancial } = usePermissions();
  const allowed = can('audit.log.read');
  const [data, setData] = React.useState<PaginatedResult<AuditLogEntry> | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [loading, setLoading] = React.useState(true);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(25);
  const [action, setAction] = React.useState('');
  const [entityType, setEntityType] = React.useState('');
  const [applied, setApplied] = React.useState<AppliedFilters>({ action: '', entityType: '' });
  const [selected, setSelected] = React.useState<AuditLogEntry | null>(null);

  const load = React.useCallback(async (): Promise<void> => {
    if (!allowed) return;
    setLoading(true);
    try {
      const query = buildQuery({
        page,
        pageSize,
        action: applied.action || undefined,
        entityType: applied.entityType || undefined,
      });
      const result = await apiFetch<PaginatedResult<AuditLogEntry>>(`/audit-logs${query}`);
      setData(result);
      setError(null);
    } catch (loadError) {
      setData(null);
      setError(loadError);
    } finally {
      setLoading(false);
    }
  }, [allowed, page, pageSize, applied]);

  React.useEffect(() => {
    void load();
  }, [load]);

  function applyFilters(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setPage(1);
    setApplied({ action: action.trim(), entityType: entityType.trim() });
  }

  function clearFilters(): void {
    setAction('');
    setEntityType('');
    setApplied({ action: '', entityType: '' });
    setPage(1);
  }

  const totalPages = data?.meta.totalPages ?? 0;

  if (!allowed) {
    return (
      <div className="space-y-6">
        <PageHeader
          icon={ScrollText}
          title="Auditoría"
          description="Registro append-only de la actividad del sistema."
        />
        <ForbiddenState description="La auditoría requiere el permiso audit.log.read. Contacte al administrador si necesita consultar estos registros." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ScrollText}
        title="Auditoría"
        description="Consulte inicios de sesión, cambios y eventos de seguridad registrados por la API."
        actions={
          <Button variant="outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw className="size-4" aria-hidden />
            Actualizar
          </Button>
        }
      />

      {!canViewFinancial ? (
        <Alert variant="info">
          <ShieldAlert aria-hidden />
          <AlertTitle>Redacción financiera activa</AlertTitle>
          <AlertDescription>
            Los campos financieros se muestran como [REDACTED] porque su usuario no tiene el permiso
            view_financial.
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardContent className="pt-5">
          <form className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end" onSubmit={applyFilters}>
            <div className="flex-1 space-y-1.5">
              <label htmlFor="action-filter" className="text-xs font-semibold text-muted-foreground">
                Acción
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  id="action-filter"
                  value={action}
                  onChange={(event) => setAction(event.target.value)}
                  placeholder="auth.login.succeeded"
                  className="pl-9"
                />
              </div>
            </div>
            <div className="flex-1 space-y-1.5">
              <label
                htmlFor="entity-filter"
                className="text-xs font-semibold text-muted-foreground"
              >
                Tipo de entidad
              </label>
              <Input
                id="entity-filter"
                value={entityType}
                onChange={(event) => setEntityType(event.target.value)}
                placeholder="user, session…"
              />
            </div>
            <div className="w-full space-y-1.5 lg:w-40">
              <span className="text-xs font-semibold text-muted-foreground">Filas</span>
              <Select
                value={String(pageSize)}
                onValueChange={(value) => {
                  setPageSize(Number(value));
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Filas por página">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="25">25</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                  <SelectItem value="100">100</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex gap-2">
              <Button type="submit">
                <Filter className="size-4" aria-hidden />
                Filtrar
              </Button>
              <Button type="button" variant="outline" onClick={clearFilters}>
                Limpiar
              </Button>
            </div>
          </form>

          {loading ? (
            <TableSkeleton rows={8} />
          ) : error ? (
            <ErrorState error={error} onRetry={() => void load()} />
          ) : !data?.data.length ? (
            <EmptyState
              icon={ScrollText}
              title="No hay registros de auditoría"
              description="No se encontraron eventos con los filtros seleccionados."
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Acción</TableHead>
                    <TableHead>Entidad</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead>IP</TableHead>
                    <TableHead className="text-right">Detalle</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.data.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDateTime(entry.createdAt)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <span className="font-mono text-xs font-semibold">{entry.action}</span>
                          <span className="text-[11px] text-muted-foreground">
                            {humanizeCode(entry.action)}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <Badge variant="secondary" className="w-fit">
                            {entry.entityType}
                          </Badge>
                          {entry.entityId ? (
                            <span className="max-w-40 truncate font-mono text-[10px] text-muted-foreground">
                              {entry.entityId}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        {entry.actor ? (
                          <div className="flex flex-col">
                            <span className="text-xs font-medium">
                              {entry.actor.firstName} {entry.actor.lastName}
                            </span>
                            <span className="max-w-40 truncate text-[11px] text-muted-foreground">
                              {entry.actor.email}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">Sistema</span>
                        )}
                      </TableCell>
                      <TableCell className="font-mono text-[11px] text-muted-foreground">
                        {entry.ipAddress ?? '—'}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" onClick={() => setSelected(entry)}>
                          Ver
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              <div className="mt-4 flex flex-col items-center justify-between gap-3 sm:flex-row">
                <p className="text-xs text-muted-foreground">
                  Página {data.meta.page} de {Math.max(totalPages, 1)} ·{' '}
                  {formatNumber(data.meta.total)} registros
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1 || loading}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    <ChevronLeft className="size-4" aria-hidden />
                    Anterior
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages || loading}
                    onClick={() => setPage((current) => current + 1)}
                  >
                    Siguiente
                    <ChevronRight className="size-4" aria-hidden />
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={selected !== null} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="font-mono text-base">{selected?.action}</DialogTitle>
            <DialogDescription>
              {selected ? formatDateTime(selected.createdAt) : ''} · {selected?.entityType}
              {selected?.entityId ? ` · ${selected.entityId}` : ''}
            </DialogDescription>
          </DialogHeader>
          {selected ? (
            <div className="space-y-3 text-sm">
              <div className="grid gap-2 sm:grid-cols-2">
                <p>
                  <span className="text-xs font-semibold uppercase text-muted-foreground">Actor</span>
                  <br />
                  {selected.actor
                    ? `${selected.actor.firstName} ${selected.actor.lastName} (${selected.actor.email})`
                    : 'Sistema'}
                </p>
                <p>
                  <span className="text-xs font-semibold uppercase text-muted-foreground">
                    Trace ID
                  </span>
                  <br />
                  <span className="font-mono text-xs">{selected.traceId ?? '—'}</span>
                </p>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
                  Datos anteriores
                </p>
                <pre className="max-h-40 overflow-auto rounded-lg bg-muted p-3 text-xs">
                  {selected.beforeData ? JSON.stringify(selected.beforeData, null, 2) : '—'}
                </pre>
              </div>
              <div>
                <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">
                  Datos posteriores
                </p>
                <pre className="max-h-52 overflow-auto rounded-lg bg-muted p-3 text-xs">
                  {selected.afterData ? JSON.stringify(selected.afterData, null, 2) : '—'}
                </pre>
              </div>
              {loading ? (
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="size-3 animate-spin" aria-hidden />
                  Actualizando…
                </p>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
