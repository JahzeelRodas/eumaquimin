'use client';

import {
  Banknote,
  CheckCircle2,
  Eye,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShoppingCart,
  UserRoundCog,
  Wallet,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import {
  RegisterPaymentDialog,
  type RegisterPaymentPayload,
} from './register-payment-dialog';
import {
  SaleReceiptDialog,
  type SaleOrderReceiptData,
} from './sale-receipt-dialog';
import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { ExportExcelButton } from '@/components/shared/export-excel-button';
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

type PaymentMethod = 'CASH' | 'QR';
type ActiveTab = 'sales' | 'receivables';
type PaymentBadgeState = 'UNPAID' | 'PARTIAL' | 'PAID';

interface SalesOrderWithPayments extends SalesOrder {
  paidAmount?: string | number;
  balanceDue?: string | number;
  paymentStatus?: PaymentBadgeState;
  payments?: SaleOrderReceiptData['payments'];
}

interface ReceivablesResponse {
  data: SalesOrderWithPayments[];
  summary: {
    totalPending: string;
    ordersCount: number;
    debtorsCount: number;
  };
}

interface SellerPage {
  data: SalesOrderSeller[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: 'Efectivo',
  QR: 'QR',
};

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

function getOrderFinancials(order: SalesOrderWithPayments) {
  const total = Number(order.total) || 0;
  const paid =
    order.paidAmount !== undefined
      ? Number(order.paidAmount) || 0
      : (order.payments ?? []).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const balance =
    order.balanceDue !== undefined
      ? Math.max(0, Number(order.balanceDue) || 0)
      : Math.max(0, Number((total - paid).toFixed(2)));

  const status: PaymentBadgeState =
    order.paymentStatus ??
    (order.status !== 'CONFIRMED'
      ? 'UNPAID'
      : balance <= 0.009
        ? 'PAID'
        : 'PARTIAL');

  const discount = (order.items ?? []).reduce(
    (sum, item) => sum + (Number(item.discountAmount) || 0),
    0,
  );

  return { total, paid, balance, status, discount };
}

function getCustomerPhone(customer: SalesOrder['customer'] | null | undefined): string | null {
  if (!customer) return null;
  const raw = (customer as { phone?: string | null }).phone;
  return typeof raw === 'string' && raw.trim().length > 0 ? raw.trim() : null;
}

function OrderStatusBadge({ status }: { status: SalesOrderStatus }): React.JSX.Element {
  return <Badge variant={STATUS_VARIANTS[status]}>{STATUS_LABELS[status]}</Badge>;
}

function PaymentStateBadge({
  order,
}: {
  order: SalesOrderWithPayments;
}): React.JSX.Element | null {
  if (order.status !== 'CONFIRMED') return null;
  const { status } = getOrderFinancials(order);
  if (status === 'PARTIAL') {
    return <Badge variant="warning">A cuenta</Badge>;
  }
  return <Badge variant="outline">Pagado</Badge>;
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

  const [activeTab, setActiveTab] = useState<ActiveTab>('sales');

  const [orders, setOrders] = useState<SalesOrderWithPayments[]>([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<'' | SalesOrderStatus>('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const [receivables, setReceivables] = useState<SalesOrderWithPayments[]>([]);
  const [receivablesSummary, setReceivablesSummary] = useState({
    totalPending: '0.00',
    ordersCount: 0,
    debtorsCount: 0,
  });
  const [isLoadingReceivables, setIsLoadingReceivables] = useState(false);
  const [receivablesError, setReceivablesError] = useState<unknown>(null);

  const [detail, setDetail] = useState<SalesOrderWithPayments | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<SaleOrderReceiptData | null>(null);
  const [paymentOrderTarget, setPaymentOrderTarget] =
    useState<SalesOrderWithPayments | null>(null);

  const [confirmTarget, setConfirmTarget] = useState<SalesOrderWithPayments | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [amountToPayInput, setAmountToPayInput] = useState('');
  const [amountReceivedInput, setAmountReceivedInput] = useState('');
  const [paymentReference, setPaymentReference] = useState('');

  const [cancelTarget, setCancelTarget] = useState<SalesOrderWithPayments | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [reassignTarget, setReassignTarget] = useState<SalesOrderWithPayments | null>(null);
  const [reassignSellerId, setReassignSellerId] = useState('');
  const [sellers, setSellers] = useState<SalesOrderSeller[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const openConfirmModal = useCallback((order: SalesOrderWithPayments) => {
    const totalNum = Number(order.total) || 0;
    const formattedTotal = totalNum > 0 ? totalNum.toFixed(2) : '';
    setConfirmTarget(order);
    setPaymentMethod('CASH');
    setAmountToPayInput(formattedTotal);
    setAmountReceivedInput(formattedTotal);
    setPaymentReference('');
  }, []);

  const closeConfirmModal = useCallback(() => {
    setConfirmTarget(null);
    setPaymentMethod('CASH');
    setAmountToPayInput('');
    setAmountReceivedInput('');
    setPaymentReference('');
  }, []);

  const confirmCalc = useMemo(() => {
    const orderTotal = confirmTarget ? Number(confirmTarget.total) || 0 : 0;
    const appliedAmount = Number.parseFloat(amountToPayInput);
    const hasValidApplied = Number.isFinite(appliedAmount) && appliedAmount > 0;
    const validApplied = hasValidApplied ? Number(appliedAmount.toFixed(2)) : 0;

    const exceedsTotal = hasValidApplied && validApplied > orderTotal + 0.0001;
    const isPartial = hasValidApplied && !exceedsTotal && validApplied < orderTotal - 0.0001;
    const remainingBalance =
      hasValidApplied && !exceedsTotal
        ? Math.max(0, Number((orderTotal - validApplied).toFixed(2)))
        : orderTotal;

    const missingCustomerForCredit = isPartial && !confirmTarget?.customer?.id;

    const received = Number.parseFloat(amountReceivedInput);
    const validReceived =
      paymentMethod === 'QR'
        ? validApplied
        : Number.isFinite(received) && received >= 0
          ? Number(received.toFixed(2))
          : 0;

    const isInsufficientCash =
      paymentMethod === 'CASH' &&
      (!hasValidApplied ||
        amountReceivedInput.trim() === '' ||
        !Number.isFinite(received) ||
        received < validApplied - 0.0001);

    const change =
      paymentMethod === 'CASH' && hasValidApplied && !isInsufficientCash
        ? Math.max(0, Number((validReceived - validApplied).toFixed(2)))
        : 0;

    const canConfirm =
      hasValidApplied &&
      !exceedsTotal &&
      !isInsufficientCash &&
      !missingCustomerForCredit;

    return {
      orderTotal,
      validApplied,
      validReceived,
      isPartial,
      remainingBalance,
      exceedsTotal,
      missingCustomerForCredit,
      isInsufficientCash,
      change,
      canConfirm,
    };
  }, [confirmTarget, paymentMethod, amountToPayInput, amountReceivedInput]);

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
        setOrders(result.data as SalesOrderWithPayments[]);
        setMeta(result.meta);
      } catch (loadError) {
        setError(loadError);
      } finally {
        setIsLoading(false);
      }
    },
    [canRead, status, debouncedSearch],
  );

  const loadReceivables = useCallback(async () => {
    if (!canRead) return;
    setIsLoadingReceivables(true);
    setReceivablesError(null);
    try {
      const result = await apiFetch<ReceivablesResponse>('/sales-orders/receivables');
      setReceivables(result.data ?? []);
      setReceivablesSummary(
        result.summary ?? {
          totalPending: '0.00',
          ordersCount: 0,
          debtorsCount: 0,
        },
      );
    } catch (loadError) {
      setReceivablesError(loadError);
    } finally {
      setIsLoadingReceivables(false);
    }
  }, [canRead]);

  useEffect(() => {
    void loadOrders(page);
  }, [loadOrders, page]);

  useEffect(() => {
    if (activeTab === 'receivables') {
      void loadReceivables();
    }
  }, [activeTab, loadReceivables]);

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

  const filteredReceivables = useMemo(() => {
    if (!debouncedSearch) return receivables;
    const needle = debouncedSearch.toLowerCase();
    return receivables.filter((order) => {
      const customerLabel = (
        order.customer?.tradeName ||
        order.customer?.legalName ||
        ''
      ).toLowerCase();
      return (
        order.code.toLowerCase().includes(needle) ||
        customerLabel.includes(needle) ||
        sellerName(order).toLowerCase().includes(needle)
      );
    });
  }, [receivables, debouncedSearch]);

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

  async function confirmOrder(order: SalesOrderWithPayments): Promise<void> {
    if (!confirmCalc.canConfirm) {
      if (confirmCalc.missingCustomerForCredit) {
        toast.error('Asigne un cliente a la venta para registrar un pago a cuenta.');
      } else if (confirmCalc.exceedsTotal) {
        toast.error('El monto a cobrar no puede superar el total de la venta.');
      } else if (confirmCalc.isInsufficientCash) {
        toast.error('El efectivo recibido no puede ser menor al monto a cobrar.');
      } else {
        toast.error('Ingrese un monto válido mayor a cero.');
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const confirmedOrder = await apiFetch<SalesOrderWithPayments>(
        `/sales-orders/${order.id}/confirm`,
        {
          method: 'POST',
          idempotencyKey: NewIdempotencyKey(),
          body: {
            paymentMethod,
            amount: confirmCalc.validApplied,
            amountReceived:
              paymentMethod === 'CASH' ? confirmCalc.validReceived : confirmCalc.validApplied,
            ...(paymentReference.trim()
              ? { paymentReference: paymentReference.trim() }
              : {}),
          },
        },
      );

      const parts = [
        `Venta ${order.code} confirmada (${PAYMENT_METHOD_LABELS[paymentMethod]}: ${formatCurrency(confirmCalc.validApplied)})`,
      ];
      if (confirmCalc.isPartial) {
        parts.push(`Saldo pendiente: ${formatCurrency(confirmCalc.remainingBalance)}`);
      }
      if (paymentMethod === 'CASH' && confirmCalc.change > 0) {
        parts.push(`Cambio: ${formatCurrency(confirmCalc.change)}`);
      }

      toast.success(parts.join(' · '));
      closeConfirmModal();
      setDetail(null);
      setReceiptOrder(confirmedOrder);
      await Promise.all([loadOrders(page), loadReceivables()]);
    } catch (submitError) {
      toast.error('No se pudo confirmar la venta', {
        description: getErrorMessage(submitError),
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRegisterPayment(
    orderId: string,
    payload: RegisterPaymentPayload,
  ): Promise<void> {
    setIsSubmitting(true);
    try {
      const updatedOrder = await apiFetch<SalesOrderWithPayments>(
        `/sales-orders/${orderId}/payments`,
        {
          method: 'POST',
          idempotencyKey: NewIdempotencyKey(),
          body: payload,
        },
      );

      const fin = getOrderFinancials(updatedOrder);
      toast.success(
        fin.balance <= 0.009
          ? `Abono registrado · ${updatedOrder.code} quedó saldada.`
          : `Abono registrado · Saldo restante: ${formatCurrency(fin.balance)}.`,
      );
      setPaymentOrderTarget(null);
      setReceiptOrder(updatedOrder);
      await Promise.all([loadOrders(page), loadReceivables()]);
    } catch (submitError) {
      toast.error('No se pudo registrar el abono', {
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
        description="Consulte, confirme, cobre a cuenta, emita recibos y controle cuentas por cobrar."
        icon={ShoppingCart}
        actions={
          <>
            <ExportExcelButton
              path="/sales-orders/export"
              params={{
                status: status || undefined,
                search: debouncedSearch || undefined,
              }}
              fallbackFilename="ventas.xlsx"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                void loadOrders(page);
                void loadReceivables();
              }}
              disabled={isLoading || isLoadingReceivables}
            >
              <RefreshCw
                className={isLoading || isLoadingReceivables ? 'animate-spin' : undefined}
                aria-hidden
              />
              Actualizar
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-border bg-muted/40 p-1">
          <button
            type="button"
            onClick={() => setActiveTab('sales')}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
              activeTab === 'sales'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Todas las ventas
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('receivables')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-sm font-medium transition ${
              activeTab === 'receivables'
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Cuentas por cobrar
            {receivables.length > 0 ? (
              <Badge variant="warning">{receivables.length}</Badge>
            ) : null}
          </button>
        </div>

        <p className="text-sm text-muted-foreground">
          {activeTab === 'sales'
            ? totalLabel
            : `${filteredReceivables.length} ${
                filteredReceivables.length === 1 ? 'venta con saldo' : 'ventas con saldo'
              }`}
        </p>
      </div>

      {/* Sector de búsqueda marcado en azul con título "Buscar Producto" */}
      <div className="flex flex-col gap-3 rounded-xl border-2 border-blue-500 bg-blue-50/80 p-4 shadow-xs dark:border-blue-500/70 dark:bg-blue-950/35 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <Label
            htmlFor="sales-search"
            className="font-bold text-blue-900 dark:text-blue-200"
          >
            Buscar Producto
          </Label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-blue-700 dark:text-blue-300"
              aria-hidden
            />
            <Input
              id="sales-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar producto, código, cliente o vendedor..."
              className="border-blue-400 bg-white pl-9 focus-visible:border-blue-600 focus-visible:ring-blue-500 dark:border-blue-600 dark:bg-slate-950"
            />
          </div>
        </div>
        {activeTab === 'sales' ? (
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
        ) : null}
      </div>

      {activeTab === 'sales' ? (
        error ? (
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
                    <TableHead className="text-right">Pagado</TableHead>
                    <TableHead className="text-right">Saldo (Debe)</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orders.map((order) => {
                    const fin = getOrderFinancials(order);
                    return (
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
                          <div className="flex flex-wrap items-center gap-1.5">
                            <OrderStatusBadge status={order.status} />
                            <PaymentStateBadge order={order} />
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          <span className="block">{formatCurrency(fin.total)}</span>
                          {fin.discount > 0.009 ? (
                            <span className="block text-xs font-normal text-amber-700 dark:text-amber-400">
                              Descuento: {formatCurrency(fin.discount)}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right text-emerald-700 dark:text-emerald-400">
                          {order.status === 'CONFIRMED' ? formatCurrency(fin.paid) : '—'}
                        </TableCell>
                        <TableCell
                          className={`text-right font-semibold ${
                            order.status === 'CONFIRMED' && fin.balance > 0.009
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-muted-foreground'
                          }`}
                        >
                          {order.status === 'CONFIRMED' ? formatCurrency(fin.balance) : '—'}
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

                            {order.status === 'CONFIRMED' ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Recibo de venta ${order.code}`}
                                title="Ver / imprimir recibo"
                                onClick={() => setReceiptOrder(order)}
                              >
                                <Printer aria-hidden />
                              </Button>
                            ) : null}

                            {order.status === 'CONFIRMED' &&
                            fin.balance > 0.009 &&
                            canAuthorize ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Registrar abono en venta ${order.code}`}
                                title="Registrar abono"
                                onClick={() => setPaymentOrderTarget(order)}
                              >
                                <Wallet aria-hidden />
                              </Button>
                            ) : null}

                            {order.status === 'DRAFT' && canAuthorize ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Confirmar venta ${order.code}`}
                                title="Confirmar y cobrar"
                                onClick={() => openConfirmModal(order)}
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
                    );
                  })}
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
        )
      ) : receivablesError ? (
        <ErrorState error={receivablesError} onRetry={() => void loadReceivables()} />
      ) : isLoadingReceivables && receivables.length === 0 ? (
        <PageSkeleton />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Saldo total por cobrar</p>
              <p className="mt-1 text-xl font-bold text-amber-700 dark:text-amber-400">
                {formatCurrency(Number(receivablesSummary.totalPending) || 0)}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Ventas con saldo pendiente</p>
              <p className="mt-1 text-xl font-bold">
                {receivablesSummary.ordersCount}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Clientes con deuda</p>
              <p className="mt-1 text-xl font-bold">
                {receivablesSummary.debtorsCount}
              </p>
            </div>
          </div>

          {filteredReceivables.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="No hay cuentas por cobrar pendientes"
              description="Todas las ventas confirmadas están saldadas o no coinciden con el filtro."
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Venta</TableHead>
                    <TableHead>Cliente</TableHead>
                    <TableHead>Vendedor</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Abonado</TableHead>
                    <TableHead className="text-right">Saldo (Debe)</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredReceivables.map((order) => {
                    const fin = getOrderFinancials(order);
                    const customerPhone = getCustomerPhone(order.customer);
                    return (
                      <TableRow key={order.id}>
                        <TableCell className="font-medium">{order.code}</TableCell>
                        <TableCell>
                          <div className="font-medium">
                            {order.customer
                              ? order.customer.tradeName || order.customer.legalName
                              : 'Sin cliente'}
                          </div>
                          {customerPhone ? (
                            <span className="text-xs text-muted-foreground">
                              {customerPhone}
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell>{sellerName(order)}</TableCell>
                        <TableCell>{formatDateTime(order.orderDate)}</TableCell>
                        <TableCell className="text-right">
                          {formatCurrency(fin.total)}
                        </TableCell>
                        <TableCell className="text-right text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(fin.paid)}
                        </TableCell>
                        <TableCell className="text-right font-bold text-amber-700 dark:text-amber-400">
                          {formatCurrency(fin.balance)}
                        </TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1.5">
                            {canAuthorize ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="default"
                                onClick={() => setPaymentOrderTarget(order)}
                              >
                                <Wallet className="size-3.5" aria-hidden />
                                Registrar abono
                              </Button>
                            ) : null}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setReceiptOrder(order)}
                            >
                              <Printer className="size-3.5" aria-hidden />
                              Recibo
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      )}

      {/* Detalle de venta */}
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
                  <dd className="flex items-center gap-1.5">
                    <OrderStatusBadge status={detail.status} />
                    <PaymentStateBadge order={detail} />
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
                        <TableCell className="text-right">
                          {Number(item.discountAmount) > 0
                            ? formatCurrency(Number(item.discountAmount))
                            : '—'}
                        </TableCell>
                        <TableCell className="text-right">
                          {formatCurrency(Number(item.total))}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {(() => {
                const fin = getOrderFinancials(detail);
                return (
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
                      <span>{formatCurrency(fin.total)}</span>
                    </div>
                    {detail.status === 'CONFIRMED' ? (
                      <>
                        <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                          <span>Pagado / abonado</span>
                          <span className="font-semibold">{formatCurrency(fin.paid)}</span>
                        </div>
                        <div className="flex justify-between font-bold">
                          <span>Saldo pendiente</span>
                          <span
                            className={
                              fin.balance > 0.009
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }
                          >
                            {formatCurrency(fin.balance)}
                          </span>
                        </div>
                      </>
                    ) : null}
                  </div>
                );
              })()}

              {detail.notes ? (
                <p className="whitespace-pre-line rounded-lg bg-muted/50 p-3 text-sm text-muted-foreground">
                  {detail.notes}
                </p>
              ) : null}
              {detail.cancellationReason ? (
                <p className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm">
                  Motivo de cancelación: {detail.cancellationReason}
                </p>
              ) : null}

              <DialogFooter>
                {detail.status === 'CONFIRMED' ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      const target = detail;
                      setDetail(null);
                      setReceiptOrder(target);
                    }}
                  >
                    <Printer aria-hidden />
                    Recibo
                  </Button>
                ) : null}
                {detail.status === 'CONFIRMED' &&
                getOrderFinancials(detail).balance > 0.009 &&
                canAuthorize ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      const target = detail;
                      setDetail(null);
                      setPaymentOrderTarget(target);
                    }}
                  >
                    <Wallet aria-hidden />
                    Registrar abono
                  </Button>
                ) : null}
                {detail.status === 'DRAFT' && canAuthorize ? (
                  <Button
                    type="button"
                    onClick={() => {
                      const target = detail;
                      setDetail(null);
                      openConfirmModal(target);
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

      {/* Confirmar venta con pago total o a cuenta */}
      <Dialog
        open={confirmTarget !== null}
        onOpenChange={(open) => !open && closeConfirmModal()}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmar venta y cobrar</DialogTitle>
            <DialogDescription>
              Ingrese el monto total o a cuenta para confirmar {confirmTarget?.code ?? 'la venta'} y
              emitir el recibo.
            </DialogDescription>
          </DialogHeader>

          {confirmTarget ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-4 py-3">
                <div className="text-xs text-muted-foreground">
                  <p className="font-medium text-foreground">
                    {confirmTarget.code} · {sellerName(confirmTarget)}
                  </p>
                  <p>
                    {confirmTarget.customer
                      ? confirmTarget.customer.tradeName || confirmTarget.customer.legalName
                      : 'Sin cliente registrado'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">Total venta</p>
                  <p className="text-lg font-bold text-foreground">
                    {formatCurrency(confirmCalc.orderTotal)}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Tipo de pago</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={paymentMethod === 'CASH' ? 'default' : 'outline'}
                    className="h-10 justify-center gap-2"
                    onClick={() => {
                      setPaymentMethod('CASH');
                      if (!amountReceivedInput) {
                        setAmountReceivedInput(amountToPayInput);
                      }
                    }}
                  >
                    <Banknote className="size-4" aria-hidden />
                    Efectivo
                  </Button>
                  <Button
                    type="button"
                    variant={paymentMethod === 'QR' ? 'default' : 'outline'}
                    className="h-10 justify-center gap-2"
                    onClick={() => {
                      setPaymentMethod('QR');
                    }}
                  >
                    <QrCode className="size-4" aria-hidden />
                    QR
                  </Button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="amount-to-pay">Monto a cobrar / abonar</Label>
                    <button
                      type="button"
                      className="text-[11px] font-medium text-primary hover:underline"
                      onClick={() => {
                        const full = confirmCalc.orderTotal.toFixed(2);
                        setAmountToPayInput(full);
                        if (paymentMethod === 'CASH') {
                          setAmountReceivedInput(full);
                        }
                      }}
                    >
                      Total
                    </button>
                  </div>
                  <Input
                    id="amount-to-pay"
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={confirmCalc.orderTotal}
                    value={amountToPayInput}
                    onChange={(event) => {
                      setAmountToPayInput(event.target.value);
                      if (paymentMethod === 'CASH') {
                        setAmountReceivedInput(event.target.value);
                      }
                    }}
                  />
                </div>

                {paymentMethod === 'CASH' ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="payment-received">Efectivo recibido</Label>
                    <Input
                      id="payment-received"
                      type="number"
                      step="0.01"
                      min={0}
                      value={amountReceivedInput}
                      onChange={(event) => setAmountReceivedInput(event.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label htmlFor="payment-reference">Referencia QR (opcional)</Label>
                    <Input
                      id="payment-reference"
                      value={paymentReference}
                      onChange={(event) => setPaymentReference(event.target.value)}
                      placeholder="Ej. QR-1024"
                    />
                  </div>
                )}
              </div>

              {paymentMethod === 'CASH' ? (
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 text-xs"
                    onClick={() =>
                      setAmountReceivedInput(confirmCalc.validApplied.toFixed(2))
                    }
                  >
                    Exacto ({formatCurrency(confirmCalc.validApplied)})
                  </Button>
                  {[50, 100, 200].map((bill) =>
                    bill >= confirmCalc.validApplied ? (
                      <Button
                        key={bill}
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs"
                        onClick={() => setAmountReceivedInput(bill.toFixed(2))}
                      >
                        {formatCurrency(bill)}
                      </Button>
                    ) : null,
                  )}
                </div>
              ) : (
                <div className="space-y-1">
                  <Label htmlFor="payment-reference-cash" className="text-xs">
                    Nro. de comprobante / referencia (opcional)
                  </Label>
                  <Input
                    id="payment-reference-cash"
                    value={paymentReference}
                    onChange={(event) => setPaymentReference(event.target.value)}
                    placeholder="Ej. Comprobante QR o transferencia"
                    className="h-9"
                  />
                </div>
              )}

              <div className="space-y-1.5 rounded-xl border border-border bg-muted/20 p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Saldo pendiente tras cobro</span>
                  <span
                    className={`font-bold ${
                      confirmCalc.remainingBalance > 0.009
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {formatCurrency(confirmCalc.remainingBalance)}
                  </span>
                </div>
                {paymentMethod === 'CASH' && !confirmCalc.isInsufficientCash ? (
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Cambio a devolver</span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(confirmCalc.change)}
                    </span>
                  </div>
                ) : null}
              </div>

              {confirmCalc.exceedsTotal ? (
                <p className="text-xs font-medium text-destructive">
                  El monto a cobrar no puede exceder el total de{' '}
                  {formatCurrency(confirmCalc.orderTotal)}.
                </p>
              ) : null}

              {confirmCalc.missingCustomerForCredit ? (
                <p className="text-xs font-medium text-destructive">
                  Esta venta no tiene cliente asignado. Asigne un cliente para poder dejar saldo a
                  cuenta.
                </p>
              ) : null}

              {confirmCalc.isInsufficientCash ? (
                <p className="text-xs font-medium text-destructive">
                  El efectivo recibido debe ser igual o mayor a{' '}
                  {formatCurrency(confirmCalc.validApplied)}.
                </p>
              ) : null}
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={closeConfirmModal}
              disabled={isSubmitting}
            >
              Volver
            </Button>
            <Button
              type="button"
              onClick={() => confirmTarget && void confirmOrder(confirmTarget)}
              disabled={isSubmitting || !confirmTarget || !confirmCalc.canConfirm}
            >
              {isSubmitting ? 'Confirmando…' : 'Confirmar y emitir recibo'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal para registrar abonos en cuentas por cobrar */}
      <RegisterPaymentDialog
        order={paymentOrderTarget}
        submitting={isSubmitting}
        onClose={() => setPaymentOrderTarget(null)}
        onSubmit={handleRegisterPayment}
      />

      {/* Recibo imprimible */}
      <SaleReceiptDialog
        order={receiptOrder}
        onClose={() => setReceiptOrder(null)}
      />

      {/* Cancelar borrador */}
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

      {/* Reasignar vendedor */}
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
