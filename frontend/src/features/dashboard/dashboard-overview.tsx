'use client';

import {
  BarChart3,
  Package,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import * as React from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { ErrorState } from '@/components/shared/error-state';
import { ForbiddenState } from '@/components/shared/forbidden-state';
import { PageHeader } from '@/components/shared/page-header';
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
import {
  DonutChart,
  RankedBarList,
  SalesTrendChart,
  TrendBarChart,
  type DonutSegment,
  type RankedBarItem,
} from '@/features/dashboard/dashboard-charts';
import { usePermissions } from '@/hooks/use-permissions';
import { apiFetch } from '@/lib/api-client';
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  formatNumber,
} from '@/lib/format';
import { cn } from '@/lib/utils';
import type { DashboardSummary } from '@/types/dashboard';

const RANGE_OPTIONS = [
  { months: 3, label: '3 meses' },
  { months: 6, label: '6 meses' },
  { months: 12, label: '12 meses' },
  { months: 24, label: '24 meses' },
];

const STATUS_COLORS: Record<string, string> = {
  CONFIRMED: 'var(--success)',
  DRAFT: 'var(--warning)',
  CANCELLED: 'var(--destructive)',
};

function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'primary',
}: {
  label: string;
  value: string;
  hint?: string;
  icon: LucideIcon;
  tone?: 'primary' | 'accent' | 'success' | 'warning' | 'info' | 'destructive';
}): React.JSX.Element {
  const toneClasses: Record<string, string> = {
    primary: 'bg-primary/10 text-primary',
    accent: 'bg-accent/20 text-accent-foreground dark:text-accent',
    success: 'bg-success/10 text-success',
    warning: 'bg-warning/10 text-warning',
    info: 'bg-info/10 text-info',
    destructive: 'bg-destructive/10 text-destructive',
  };

  return (
    <Card>
      <CardContent className="flex items-start gap-3 p-5">
        <span
          className={cn(
            'flex size-10 shrink-0 items-center justify-center rounded-lg',
            toneClasses[tone],
          )}
        >
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 space-y-0.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            {label}
          </p>
          <p className="truncate text-xl font-bold tabular-nums tracking-tight">{value}</p>
          {hint ? <p className="truncate text-xs text-muted-foreground">{hint}</p> : null}
        </div>
      </CardContent>
    </Card>
  );
}

function CardHeading({
  title,
  description,
  badge,
}: {
  title: string;
  description: string;
  badge?: React.ReactNode;
}): React.JSX.Element {
  return (
    <CardHeader>
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        {badge}
      </div>
    </CardHeader>
  );
}

function DashboardSkeleton(): React.JSX.Element {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <Card key={index}>
            <CardContent className="flex items-start gap-3 p-5">
              <Skeleton className="size-10 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-6 w-28" />
                <Skeleton className="h-3 w-20" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-4 w-64" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-64 w-full" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-56" />
          </CardHeader>
          <CardContent>
            <Skeleton className="h-64 w-full" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function DashboardOverview(): React.JSX.Element {
  const { user } = useAuth();
  const { can } = usePermissions();
  const canView = can('dashboard.summary.read');

  const [months, setMonths] = React.useState(12);
  const [data, setData] = React.useState<DashboardSummary | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [loading, setLoading] = React.useState(true);
  const [reloadToken, setReloadToken] = React.useState(0);

  React.useEffect(() => {
    if (!canView) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiFetch<DashboardSummary>(`/dashboard/summary?months=${months}`)
      .then((result) => {
        if (cancelled) return;
        setData(result);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [canView, months, reloadToken]);

  if (!user) return <></>;

  if (!canView) {
    return <ForbiddenState title="No tiene permiso para ver el panel de estadísticas" />;
  }

  const kpis = data?.kpis;
  const paymentSegments: DonutSegment[] = (data?.salesByPaymentMethod ?? []).map((row) => ({
    id: row.method,
    label: row.label,
    value: row.total,
  }));
  const statusItems: RankedBarItem[] = (data?.salesByStatus ?? []).map((row) => ({
    id: row.status,
    label: row.label,
    value: row.count,
    color: STATUS_COLORS[row.status],
  }));
  const sellerItems: RankedBarItem[] = (data?.sellers.top ?? []).map((row) => ({
    id: row.id,
    label: row.name,
    value: row.total,
    meta: `${formatNumber(row.count)} ventas`,
  }));
  const customerItems: RankedBarItem[] = (data?.customers.top ?? []).map((row) => ({
    id: row.id ?? row.name,
    label: row.name,
    value: row.total,
    meta: `${formatNumber(row.count)} compras`,
  }));
  const productItems: RankedBarItem[] = (data?.products.top ?? []).map((row) => ({
    id: row.id,
    label:
      row.productName && row.productName !== row.name
        ? `${row.productName} · ${row.name}`
        : (row.productName ?? row.name),
    value: row.total,
    meta: `${formatNumber(row.quantity)} u.`,
  }));
  const customerTypeSegments: DonutSegment[] = (data?.customers.byType ?? []).map((row) => ({
    id: row.type,
    label: row.label,
    value: row.count,
  }));
  const categorySegments: DonutSegment[] = (data?.products.byCategory ?? []).map((row) => ({
    id: row.id,
    label: row.name,
    value: row.count,
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        icon={BarChart3}
        title={`Hola, ${user.firstName}`}
        description={
          data
            ? `Estadísticas de ventas, vendedores, clientes y productos. Periodo: últimos ${data.range.months} meses (${formatDate(data.range.from)} — ${formatDate(data.range.to)}).`
            : 'Estadísticas de ventas, vendedores, clientes y productos.'
        }
        actions={
          <>
            <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1">
              {RANGE_OPTIONS.map((option) => (
                <Button
                  key={option.months}
                  type="button"
                  size="sm"
                  variant={months === option.months ? 'default' : 'ghost'}
                  onClick={() => setMonths(option.months)}
                >
                  {option.label}
                </Button>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Actualizar estadísticas"
              title="Actualizar estadísticas"
              onClick={() => setReloadToken((value) => value + 1)}
              disabled={loading}
            >
              <RefreshCw className={cn('size-4', loading && 'animate-spin')} aria-hidden />
            </Button>
            {can('sales.sale.read') ? (
              <Button asChild variant="outline">
                <Link href="/dashboard/sales">
                  <ShoppingCart className="size-4" aria-hidden />
                  Ir a ventas
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      {error && !data ? (
        <ErrorState
          error={error}
          title="No se pudieron cargar las estadísticas"
          onRetry={() => setReloadToken((value) => value + 1)}
        />
      ) : loading && !data ? (
        <DashboardSkeleton />
      ) : data && kpis ? (
        <div className={cn('space-y-8', loading && 'opacity-60')} aria-busy={loading}>
          {error ? (
            <ErrorState
              error={error}
              title="No se pudieron actualizar las estadísticas"
              onRetry={() => setReloadToken((value) => value + 1)}
            />
          ) : null}

          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard
              label="Ventas del periodo"
              value={formatCurrency(kpis.totalSold)}
              hint={`${formatNumber(kpis.confirmedSales)} ventas confirmadas`}
              icon={TrendingUp}
              tone="primary"
            />
            <MetricCard
              label="Ventas de hoy"
              value={formatCurrency(kpis.todayTotal)}
              hint={`${formatNumber(kpis.todaySales)} ventas registradas`}
              icon={ShoppingCart}
              tone="info"
            />
            <MetricCard
              label="Ticket promedio"
              value={formatCurrency(kpis.averageTicket)}
              hint={`Cobrado: ${formatCurrency(kpis.totalPaid)}`}
              icon={Wallet}
              tone="accent"
            />
            <MetricCard
              label="Cobrado en el periodo"
              value={formatCurrency(kpis.totalPaid)}
              hint="Pagos aplicados a ventas"
              icon={Wallet}
              tone="success"
            />
            <MetricCard
              label="Saldo pendiente"
              value={formatCurrency(kpis.pendingBalance)}
              hint="Por cobrar en el periodo"
              icon={Wallet}
              tone="warning"
            />
            <MetricCard
              label="Clientes activos"
              value={formatNumber(kpis.activeCustomers)}
              hint={`+${formatNumber(kpis.newCustomersThisMonth)} este mes`}
              icon={Users}
              tone="success"
            />
            <MetricCard
              label="Vendedores activos"
              value={formatNumber(kpis.activeSellers)}
              hint="Perfiles de venta activos"
              icon={UserRound}
              tone="primary"
            />
            <MetricCard
              label="Productos activos"
              value={formatNumber(kpis.activeProducts)}
              hint={`${formatNumber(kpis.totalVariants)} variantes`}
              icon={Package}
              tone="info"
            />
          </section>

          <section className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Ventas</h2>
              <p className="text-sm text-muted-foreground">
                Evolución de las ventas confirmadas y su composición por método de pago.
              </p>
            </div>
            <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
              <Card>
                <CardHeading
                  title="Evolución mensual de ventas"
                  description="Monto total confirmado por mes en el periodo seleccionado."
                  badge={<Badge variant="secondary">{formatCurrency(kpis.totalSold)}</Badge>}
                />
                <CardContent>
                  <SalesTrendChart data={data.salesTrend} />
                </CardContent>
              </Card>

              <Card>
                <CardHeading
                  title="Métodos de pago"
                  description="Distribución de los cobros registrados."
                  badge={
                    <Badge variant="outline">
                      {formatNumber(kpis.confirmedSales)} ventas
                    </Badge>
                  }
                />
                <CardContent className="space-y-4">
                  <DonutChart
                    segments={paymentSegments}
                    centerLabel="cobrado"
                    valueFormatter={formatCurrency}
                  />
                  <div className="border-t border-border pt-4">
                    <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Estado de las ventas
                    </p>
                    <RankedBarList
                      items={statusItems}
                      valueFormatter={(value) => `${formatNumber(value)} ventas`}
                    />
                  </div>
                </CardContent>
              </Card>
            </div>
          </section>

          <section className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Vendedores</h2>
              <p className="text-sm text-muted-foreground">
                Ranking por monto vendido y cantidad de ventas confirmadas.
              </p>
            </div>
            <Card>
              <CardHeading
                title="Vendedores con mayor volumen de ventas"
                description="Top de vendedores en el periodo seleccionado."
                badge={
                  <Badge variant="secondary">
                    {formatNumber(kpis.activeSellers)} activos
                  </Badge>
                }
              />
              <CardContent>
                <RankedBarList
                  items={sellerItems}
                  valueFormatter={formatCurrency}
                  emptyLabel="No hay ventas confirmadas por vendedores en el periodo."
                />
              </CardContent>
            </Card>
          </section>

          <section className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Clientes</h2>
              <p className="text-sm text-muted-foreground">
                Crecimiento de la cartera y clientes con mayor volumen de compra.
              </p>
            </div>
            <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
              <Card>
                <CardHeading
                  title="Nuevos clientes por mes"
                  description="Altas de clientes registradas en el periodo."
                  badge={
                    <Badge variant="success">
                      +{formatNumber(kpis.newCustomersThisMonth)} este mes
                    </Badge>
                  }
                />
                <CardContent>
                  <TrendBarChart
                    data={data.customers.newTrend}
                    ariaLabel="Nuevos clientes por mes"
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeading
                  title="Composición de clientes"
                  description="Clientes registrados según su tipo."
                />
                <CardContent>
                  <DonutChart
                    segments={customerTypeSegments}
                    centerLabel="clientes"
                    valueFormatter={formatNumber}
                  />
                </CardContent>
              </Card>
            </div>

            <Card>
              <CardHeading
                title="Clientes con mayor volumen de compra"
                description="Top de clientes por monto comprado en el periodo."
              />
              <CardContent>
                <RankedBarList
                  items={customerItems}
                  valueFormatter={formatCurrency}
                  emptyLabel="No hay compras de clientes registradas en el periodo."
                />
              </CardContent>
            </Card>
          </section>

          <section className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Productos</h2>
              <p className="text-sm text-muted-foreground">
                Productos más vendidos y distribución del catálogo por categoría.
              </p>
            </div>
            <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
              <Card>
                <CardHeading
                  title="Productos más vendidos"
                  description="Ranking por monto vendido en el periodo."
                  badge={
                    <Badge variant="secondary">
                      {formatNumber(kpis.activeProducts)} activos
                    </Badge>
                  }
                />
                <CardContent>
                  <RankedBarList
                    items={productItems}
                    valueFormatter={formatCurrency}
                    emptyLabel="No hay productos vendidos en el periodo."
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeading
                  title="Catálogo por categoría"
                  description="Cantidad de productos activos por categoría."
                />
                <CardContent>
                  <DonutChart
                    segments={categorySegments}
                    centerLabel="productos"
                    valueFormatter={formatNumber}
                  />
                </CardContent>
              </Card>
            </div>
          </section>

          <p className="text-xs text-muted-foreground">
            Datos actualizados al {formatDateTime(data.generatedAt)}. Los importes se expresan
            en bolivianos (BOB).
          </p>
        </div>
      ) : null}
    </div>
  );
}
