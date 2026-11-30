'use client';

import {
  CheckCircle2,
  Eye,
  RefreshCw,
  Search,
  ShoppingCart,
  UserRoundCog,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { ForbiddenState } from '@/components/shared/forbidden-state';
import { PageSkeleton, TableSkeleton } from '@/components/shared/loading-state';
import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { usePermissions } from '@/hooks/use-permissions';
import { apiFetch, buildQuery, getErrorMessage } from '@/lib/api-client';
import { formatCurrency, formatDateTime } from '@/lib/format';
import type {
  PaginatedSalesOrders,
  SalesOrder,
  SalesOrderSeller,
  SalesOrderStatus,
} from '@/types/sales';

const PAGE_SIZE = 15;

const STATUS_LABELS: Record<SalesOrderStatus, string> = {
  DRAFT: 'Borrador',
  CONFIRMED: 'Confirmada',
  CANCELLED: 'Cancelada',
};

const STATUS_VARIANTS: Record<SalesOrderStatus, 'warning' | 'success' | 'destructive'> = {
  DRAFT: 'warning',
  CONFIRMED: 'success',
  CANCELLED: 'destructive',
};

interface SellerPage {
  data: SalesOrderSeller[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

function OrderStatusBadge({ status }: { status: SalesOrderStatus }): React.JSX.Element {
  return <Badge variant={STATUS_VARIANTS[status]}>{STATUS_LABELS[status]}</Badge>;
}

function NewIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sales-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function sellerName(order: SalesOrder): string {
  return `${order.seller.user.firstName} ${order.seller.user.lastName}`.trim();
}

export function AdminSalesPage(): React.JSX.Element {
  const { can } = usePermissions();
  const canRead = can('sales.sale.read');
  const canAuthorize = can('sales.sale.authorize');
  const canCancel = can('sales.sale.cancel');

  const [orders, setOrders] = useState<SalesOrder[]>([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<'' | SalesOrderStatus>('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const [detail, setDetail] = useState<SalesOrder | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<SalesOrder | null>(null);
  const [cancelTarget, setCancelTarget] = useState<SalesOrder | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [reassignTarget, setReassignTarget] = useState<SalesOrder | null>(null);
  const [reassignSellerId, setReassignSellerId] = useState('');
  const [sellers, setSellers] = useState<SalesOrderSeller[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadOrders = useCallback(
    async (targetPage: number) => {
      if (!canRead) {
        setIsLoading(false);
        return;
      }
      setIsLoading(true);
      setError(null);
      try {
        const query = buildQuery({
          page: targetPage,
          pageSize: PAGE_SIZE,
          status: status || undefined,
          search: debouncedSearch || undefined,
        });
        const result = await apiFetch<PaginatedSalesOrders>(`/sales-orders${query}`);
        setOrders(result.data);
        setMeta(result.meta);
      } catch (loadError) {
        setError(loadError);
      } finally {
        setIsLoading(false);
      }
    },
    [canRead, status, debouncedSearch],
  );

  useEffect(() => {
    void loadOrders(page);
  }, [loadOrders, page]);

  useEffect(() => {
    if (!canAuthorize) return;
    let cancelled = false;
    apiFetch<SellerPage>('/sellers?pageSize=100&isActive=true')
      .then((result) => {
        if (!cancelled) setSellers(result.data);
      })
      .catch(() => {
        if (!cancelled) setSellers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [canAuthorize]);

  const totalLabel = useMemo(() => {
    if (meta.total === 1) return '1 venta';
    return `${meta.total} ventas`;
  }, [meta.total]);

  if (!canRead) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Ventas"
          description="Administración de ventas registradas por los vendedores."
          icon={ShoppingCart}
        />
        <ForbiddenState />
      </div>
    );
  }

  async function confirmOrder(order: SalesOrder): Promise<void> {
    setIsSubmitting(true);
    try {
      await apiFetch(`/sales-orders/${order.id}/confirm`, {
        method: 'POST',
        idempotencyKey: NewIdempotencyKey(),
      });
      toast.success(`Venta ${order.code} confirmada.`);
      setConfirmTarget(null);
      setDetail(null);
      await loadOrders(page);
    } catch (submitError) {
      toast.error('No se pudo confirmar la venta', {
        description: getErrorMessage(submitError),
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function cancelOrder(): Promise<void> {
    if (!cancelTarget) return;
    const reason = cancelReason.trim();
    if (reason.length < 3) {
      toast.error('Indique un motivo de al menos 3 caracteres.');
      return;
    }
    setIsSubmitting(true);
    try {
      await apiFetch(`/sales-orders/${cancelTarget.id}/cancel`, {
        method: 'POST',
        body: { reason },
      });
      toast.success(`Venta ${cancelTarget.code} cancelada.`);
      setCancelTarget(null);
      setCancelReason('');
      setDetail(null);
      await loadOrders(page);
    } catch (submitError) {
      toast.error('No se pudo cancelar la venta', {
        description: getErrorMessage(submitError),
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function reassignOrder(): Promise<void> {
    if (!reassignTarget) return;
    if (!reassignSellerId) {
      toast.error('Seleccione el nuevo vendedor.');
      return;
    }
    setIsSubmitting(true);
    try {
      await apiFetch(`/sales-orders/${reassignTarget.id}/reassign-seller`, {
        method: 'PUT',
        body: { sellerId: reassignSellerId },
      });
      toast.success(`Venta ${reassignTarget.code} reasignada.`);
      setReassignTarget(null);
      setReassignSellerId('');
      setDetail(null);
      await loadOrders(page);
    } catch (submitError) {
      toast.error('No se pudo reasignar la venta', {
        description: getErrorMessage(submitError),
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ventas"
        description="Consulte, confirme, cancele o reasigne las ventas de los vendedores."
        icon={ShoppingCart}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadOrders(page)}
            disabled={isLoading}
          >
            <RefreshCw className={isLoading ? 'animate-spin' : undefined} aria-hidden />
            Actualizar
          </Button>
        }
      />

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <Label htmlFor="sales-search">Buscar</Label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              id="sales-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Código, cliente o notas"
              className="pl-9"
            />
          </div>
        </div>
        <div className="w-full space-y-1.5 sm:w-52">
          <Label htmlFor="sales-status">Estado</Label>
          <select
            id="sales-status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as '' | SalesOrderStatus);
              setPage(1);
            }}
            className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="">Todos</option>
            <option value="DRAFT">Borrador</option>
            <option value="CONFIRMED">Confirmada</option>
            <option value="CANCELLED">Cancelada</option>
          </select>
        </div>
        <p className="text-sm text-muted-foreground sm:pb-2">{totalLabel}</p>
      </div>

      {error ? (
        <ErrorState error={error} onRetry={() => void loadOrders(page)} />
      ) : isLoading && orders.length === 0 ? (
        <PageSkeleton />
      ) : orders.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title="No hay ventas registradas"
          description="Cuando los vendedores registren ventas aparecerán aquí para su confirmación."
        />
      ) : (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Vendedor</TableHead>
                  <TableHead>Almacén</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {orders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-medium">{order.code}</TableCell>
                    <TableCell>{formatDateTime(order.orderDate)}</TableCell>
                    <TableCell>{sellerName(order)}</TableCell>
                    <TableCell>{order.warehouse.name}</TableCell>
                    <TableCell>
                      {order.customer
                        ? order.customer.tradeName || order.customer.legalName
                        : 'Sin cliente'}
                    </TableCell>
                    <TableCell>
                      <OrderStatusBadge status={order.status} />
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {formatCurrency(Number(order.total))}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Ver venta ${order.code}`}
                          title="Ver detalle"
                          onClick={() => setDetail(order)}
                        >
                          <Eye aria-hidden />
                        </Button>
                        {order.status === 'DRAFT' && canAuthorize ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Confirmar venta ${order.code}`}
                            title="Confirmar"
                            onClick={() => setConfirmTarget(order)}
                          >
                            <CheckCircle2 aria-hidden />
                          </Button>
                        ) : null}
                        {order.status === 'DRAFT' && canAuthorize ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Reasignar venta ${order.code}`}
                            title="Reasignar vendedor"
                            onClick={() => {
                              setReassignTarget(order);
                              setReassignSellerId('');
                            }}
                          >
                            <UserRoundCog aria-hidden />
                          </Button>
                        ) : null}
                        {order.status === 'DRAFT' && canCancel ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Cancelar venta ${order.code}`}
                            title="Cancelar"
                            onClick={() => {
                              setCancelTarget(order);
                              setCancelReason('');
                            }}
                          >
                            <XCircle aria-hidden />
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={3} />
              </div>
            ) : null}
          </div>

          <div className="flex flex-col items-center justify-between gap-3 text-sm sm:flex-row">
            <p className="text-muted-foreground">
              Página {meta.page} de {Math.max(meta.totalPages, 1)}
            </p>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={meta.page <= 1 || isLoading}
                onClick={() => setPage((current) => Math.max(current - 1, 1))}
              >
                Anterior
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={meta.page >= meta.totalPages || isLoading}
                onClick={() => setPage((current) => current + 1)}
              >
                Siguiente
              </Button>
            </div>
          </div>
        </div>
      )}

      <Dialog open={detail !== null} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          {detail ? (
            <>
              <DialogHeader>
                <DialogTitle>Venta {detail.code}</DialogTitle>
                <DialogDescription>
                  {STATUS_LABELS[detail.status]} · {formatDateTime(detail.orderDate)}
                </DialogDescription>
              </DialogHeader>

              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Vendedor</dt>
                  <dd className="font-medium">{sellerName(detail)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Almacén</dt>
                  <dd className="font-medium">
                    {detail.warehouse.code} · {detail.warehouse.name}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Cliente</dt>
                  <dd className="font-medium">
                    {detail.customer
                      ? detail.customer.tradeName || detail.customer.legalName
                      : 'Sin cliente registrado'}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Estado</dt>
                  <dd>
                    <OrderStatusBadge status={detail.status} />
                  </dd>
                </div>
              </dl>

              <div className="overflow-hidden rounded-lg border border-border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Producto / SKU</TableHead>
                      <TableHead className="text-right">Cantidad</TableHead>
                      <TableHead className="text-right">Precio</TableHead>
                      <TableHead className="text-right">Desc.</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detail.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>
                          <span className="font-medium">{item.variant.product.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {item.variant.sku}
                          </span>
                        </TableCell>
                        <TableCell className="text-right">{item.quantity}</TableCell>
                        <TableCell className="text-right">
                          {formatCurrency(Number(item.unitPrice))}
                        </TableCell>
                        <TableCell className="text-right">{item.discountPct}%</TableCell>
                        <TableCell className="text-right">
                          {formatCurrency(Number(item.total))}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="ml-auto w-full max-w-xs space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>{formatCurrency(Number(detail.subtotal))}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Impuesto</span>
                  <span>{formatCurrency(Number(detail.tax))}</span>
                </div>
                <div className="flex justify-between border-t border-border pt-1 font-semibold">
                  <span>Total</span>
                  <span>{formatCurrency(Number(detail.total))}</span>
                </div>
              </div>

              {detail.notes ? (
                <p className="rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
                  {detail.notes}
                </p>
              ) : null}
              {detail.cancellationReason ? (
                <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm">
                  Motivo de cancelación: {detail.cancellationReason}
                </p>
              ) : null}

              <DialogFooter>
                {detail.status === 'DRAFT' && canAuthorize ? (
                  <Button
                    type="button"
                    onClick={() => {
                      setConfirmTarget(detail);
                      setDetail(null);
                    }}
                  >
                    <CheckCircle2 aria-hidden />
                    Confirmar venta
                  </Button>
                ) : null}
                {detail.status === 'DRAFT' && canCancel ? (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => {
                      setCancelTarget(detail);
                      setCancelReason('');
                      setDetail(null);
                    }}
                  >
                    <XCircle aria-hidden />
                    Cancelar
                  </Button>
                ) : null}
                <Button type="button" variant="outline" onClick={() => setDetail(null)}>
                  Cerrar
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={confirmTarget !== null} onOpenChange={(open) => !open && setConfirmTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar venta</DialogTitle>
            <DialogDescription>
              Se descontará el stock del almacén y la venta quedará confirmada. Esta acción no se
              puede deshacer desde la venta.
            </DialogDescription>
          </DialogHeader>
          {confirmTarget ? (
            <p className="rounded-lg bg-muted/50 p-3 text-sm">
              {confirmTarget.code} · {sellerName(confirmTarget)} ·{' '}
              {formatCurrency(Number(confirmTarget.total))}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmTarget(null)}
              disabled={isSubmitting}
            >
              Volver
            </Button>
            <Button
              type="button"
              onClick={() => confirmTarget && void confirmOrder(confirmTarget)}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Confirmando…' : 'Confirmar venta'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={cancelTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCancelTarget(null);
            setCancelReason('');
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancelar venta</DialogTitle>
            <DialogDescription>
              Solo se pueden cancelar ventas en borrador. Indique el motivo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="cancel-reason">Motivo</Label>
            <textarea
              id="cancel-reason"
              value={cancelReason}
              onChange={(event) => setCancelReason(event.target.value)}
              rows={3}
              minLength={3}
              maxLength={1000}
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              placeholder="Ej.: el cliente desistió de la compra"
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setCancelTarget(null);
                setCancelReason('');
              }}
              disabled={isSubmitting}
            >
              Volver
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void cancelOrder()}
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Cancelando…' : 'Cancelar venta'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={reassignTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setReassignTarget(null);
            setReassignSellerId('');
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reasignar vendedor</DialogTitle>
            <DialogDescription>
              Solo se pueden reasignar ventas en borrador. El vendedor debe pertenecer a la misma
              sucursal del almacén.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="reassign-seller">Nuevo vendedor</Label>
            <select
              id="reassign-seller"
              value={reassignSellerId}
              onChange={(event) => setReassignSellerId(event.target.value)}
              className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Seleccionar vendedor</option>
              {sellers.map((seller) => (
                <option key={seller.id} value={seller.id}>
                  {seller.code} · {seller.user.firstName} {seller.user.lastName}
                </option>
              ))}
            </select>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setReassignTarget(null);
                setReassignSellerId('');
              }}
              disabled={isSubmitting}
            >
              Volver
            </Button>
            <Button
              type="button"
              onClick={() => void reassignOrder()}
              disabled={isSubmitting || !reassignSellerId}
            >
              {isSubmitting ? 'Reasignando…' : 'Reasignar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
