'use client';

import {
  AlertTriangle,
  CheckCircle2,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { ForbiddenState } from '@/components/shared/forbidden-state';
import { PageSkeleton, TableSkeleton } from '@/components/shared/loading-state';
import { PageHeader } from '@/components/shared/page-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import type { InventoryStock } from '@/types/inventory';
import type {
  PaginatedSalesOrders,
  SalesOrderContext,
  SalesOrderStatus,
} from '@/types/sales';

const PAGE_SIZE = 10;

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

interface ProductVariant {
  id: string;
  sku: string;
  name: string;
  isActive: boolean;
  unitOfMeasure?: { id: string; symbol: string } | null;
}

interface Product {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  variants: ProductVariant[];
}

interface PaginatedProducts {
  data: Product[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

interface Customer {
  id: string;
  legalName: string;
  tradeName?: string | null;
}

interface PaginatedCustomers {
  data: Customer[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

interface PaginatedInventoryStock {
  data: InventoryStock[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

interface CartItem {
  variantId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: string;
  discountPct: string;
  available: number;
}

export function SellerSalesPage(): React.JSX.Element {
  const { can } = usePermissions();
  const canCreate = can('sales.sale.create');
  const canReadCustomers = can('customers.customer.read');
  const canReadStock = can('inventory.stock.read');

  const [context, setContext] = useState<SalesOrderContext | null>(null);
  const [contextError, setContextError] = useState<unknown>(null);
  const [isLoadingContext, setIsLoadingContext] = useState(true);

  const [warehouseId, setWarehouseId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [notes, setNotes] = useState('');

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [productError, setProductError] = useState<unknown>(null);

  const [stockByVariant, setStockByVariant] = useState<Record<string, number>>({});
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [sales, setSales] = useState<PaginatedSalesOrders['data']>([]);
  const [salesMeta, setSalesMeta] = useState({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 });
  const [isLoadingSales, setIsLoadingSales] = useState(true);
  const [salesError, setSalesError] = useState<unknown>(null);
  const [salesPage, setSalesPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadContext = useCallback(async () => {
    setIsLoadingContext(true);
    setContextError(null);
    try {
      const result = await apiFetch<SalesOrderContext>('/sales-orders/context');
      setContext(result);
      setWarehouseId((current) => current || result.warehouses[0]?.id || '');
    } catch (loadError) {
      setContextError(loadError);
    } finally {
      setIsLoadingContext(false);
    }
  }, []);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  const loadProducts = useCallback(async () => {
    setIsSearching(true);
    setProductError(null);
    try {
      const query = buildQuery({
        page: 1,
        pageSize: 25,
        isActive: true,
        search: debouncedSearch || undefined,
      });
      const result = await apiFetch<PaginatedProducts>(`/products${query}`);
      setProducts(result.data);
    } catch (loadError) {
      setProductError(loadError);
    } finally {
      setIsSearching(false);
    }
  }, [debouncedSearch]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    if (!canReadCustomers) return;
    let cancelled = false;
    apiFetch<PaginatedCustomers>('/customers?status=ACTIVE&page=1&pageSize=100')
      .then((result) => {
        if (!cancelled) setCustomers(result.data);
      })
      .catch(() => {
        if (!cancelled) setCustomers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [canReadCustomers]);

  useEffect(() => {
    if (!warehouseId || !canReadStock) {
      setStockByVariant({});
      return;
    }
    let cancelled = false;
    apiFetch<PaginatedInventoryStock>(
      `/inventory/stock${buildQuery({ warehouseId, page: 1, pageSize: 100 })}`,
    )
      .then((result) => {
        if (cancelled) return;
        const map: Record<string, number> = {};
        for (const row of result.data) {
          map[row.variant.id] = Number(row.available);
        }
        setStockByVariant(map);
      })
      .catch(() => {
        if (!cancelled) setStockByVariant({});
      });
    return () => {
      cancelled = true;
    };
  }, [warehouseId, canReadStock]);

  const loadSales = useCallback(async (targetPage: number) => {
    setIsLoadingSales(true);
    setSalesError(null);
    try {
      const query = buildQuery({ page: targetPage, pageSize: PAGE_SIZE });
      const result = await apiFetch<PaginatedSalesOrders>(`/sales-orders${query}`);
      setSales(result.data);
      setSalesMeta(result.meta);
    } catch (loadError) {
      setSalesError(loadError);
    } finally {
      setIsLoadingSales(false);
    }
  }, []);

  useEffect(() => {
    void loadSales(salesPage);
  }, [loadSales, salesPage]);

  const totals = useMemo(() => {
    const subtotal = cart.reduce((sum, item) => {
      const quantity = Number(item.quantity) || 0;
      const price = Number(item.unitPrice) || 0;
      const discount = Number(item.discountPct) || 0;
      return sum + quantity * price * (1 - discount / 100);
    }, 0);
    return { subtotal, total: subtotal };
  }, [cart]);

  if (!canCreate) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Ventas"
          description="Registro de ventas del vendedor."
          icon={ShoppingCart}
        />
        <ForbiddenState />
      </div>
    );
  }

  function addVariant(product: Product, variant: ProductVariant): void {
    if (!variant.isActive) {
      toast.error('La variante está inactiva.');
      return;
    }
    const available = stockByVariant[variant.id] ?? 0;
    if (available <= 0) {
      toast.error('No hay stock disponible de esta variante en el almacén seleccionado.');
      return;
    }
    setCart((current) => {
      const existing = current.find((item) => item.variantId === variant.id);
      if (existing) {
        if (existing.quantity >= available) {
          toast.error('La cantidad supera el stock disponible.');
          return current;
        }
        return current.map((item) =>
          item.variantId === variant.id
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }
      return [
        ...current,
        {
          variantId: variant.id,
          productName: product.name,
          sku: variant.sku,
          quantity: 1,
          unitPrice: '0',
          discountPct: '0',
          available,
        },
      ];
    });
  }

  function updateQuantity(variantId: string, quantity: number): void {
    setCart((current) =>
      current.map((item) => {
        if (item.variantId !== variantId) return item;
        if (quantity <= 0) return item;
        if (quantity > item.available) {
          toast.error(`Solo hay ${item.available} unidades disponibles.`);
          return item;
        }
        return { ...item, quantity };
      }),
    );
  }

  function updatePrice(variantId: string, unitPrice: string): void {
    setCart((current) =>
      current.map((item) => (item.variantId === variantId ? { ...item, unitPrice } : item)),
    );
  }

  function updateDiscount(variantId: string, discountPct: string): void {
    setCart((current) =>
      current.map((item) => (item.variantId === variantId ? { ...item, discountPct } : item)),
    );
  }

  function removeItem(variantId: string): void {
    setCart((current) => current.filter((item) => item.variantId !== variantId));
  }

  async function submitSale(): Promise<void> {
    if (!warehouseId) {
      toast.error('Seleccione un almacén.');
      return;
    }
    if (cart.length === 0) {
      toast.error('Agregue al menos un producto.');
      return;
    }
    const invalid = cart.find((item) => !Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0);
    if (invalid) {
      toast.error('El precio unitario debe ser un número mayor o igual a cero.');
      return;
    }

    setIsSubmitting(true);
    try {
      await apiFetch('/sales-orders', {
        method: 'POST',
        body: {
          warehouseId,
          customerId: customerId || null,
          notes: notes.trim() || null,
          items: cart.map((item) => ({
            variantId: item.variantId,
            quantity: Number(item.quantity),
            unitPrice: Number(item.unitPrice),
            discountPct: Number(item.discountPct) || 0,
          })),
        },
      });
      toast.success('Venta registrada como borrador. Un administrador debe confirmarla.');
      setCart([]);
      setNotes('');
      setCustomerId('');
      await Promise.all([loadContext(), loadSales(1)]);
      setSalesPage(1);
    } catch (submitError) {
      toast.error('No se pudo registrar la venta', {
        description: getErrorMessage(submitError),
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoadingContext) {
    return <PageSkeleton />;
  }

  if (contextError) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Ventas"
          description="Registro de ventas del vendedor."
          icon={ShoppingCart}
        />
        <ErrorState error={contextError} onRetry={() => void loadContext()} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ventas"
        description="Registre ventas para su cartera. Quedarán en borrador hasta que un administrador las confirme."
        icon={ShoppingCart}
        actions={
          <Button
            type="button"
            variant="outline"
            onClick={() => void Promise.all([loadContext(), loadProducts(), loadSales(salesPage)])}
          >
            <RefreshCw aria-hidden />
            Actualizar
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Vendedor
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-semibold">{context?.seller?.code ?? '—'}</p>
            <p className="text-xs text-muted-foreground">
              {context?.seller?.branches.map((branch) => branch.name).join(', ') || 'Sin sucursal'}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Ventas de hoy
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-semibold">{context?.stats.todaySales ?? 0}</p>
            <p className="text-xs text-muted-foreground">
              {formatCurrency(Number(context?.stats.todayTotal ?? 0))}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Ventas confirmadas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-semibold">{context?.stats.confirmedSales ?? 0}</p>
            <p className="text-xs text-muted-foreground">Histórico del vendedor</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total vendido
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-semibold">
              {formatCurrency(Number(context?.stats.totalSold ?? 0))}
            </p>
            <p className="text-xs text-muted-foreground">Solo ventas confirmadas</p>
          </CardContent>
        </Card>
      </div>

      <Alert variant="info">
        <AlertTriangle aria-hidden />
        <AlertTitle>Flujo de confirmación</AlertTitle>
        <AlertDescription>
          La venta se registra sin descontar stock. El administrador la confirma y en ese momento
          se genera la salida de inventario.
        </AlertDescription>
      </Alert>

      {(!context?.warehouses.length || Object.keys(stockByVariant).length === 0) && (
        <Alert variant="warning">
          <AlertTriangle aria-hidden />
          <AlertTitle>Sin almacén o stock disponible</AlertTitle>
          <AlertDescription>
            {context?.warehouses.length
              ? 'El almacén seleccionado no tiene existencias cargadas. Un administrador debe registrar stock en Inventario.'
              : 'No hay almacenes operativos en su sucursal. Solicite al administrador que cree uno.'}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Buscar producto por nombre, código o SKU"
                className="pl-9"
              />
            </div>
          </div>

          {productError ? (
            <ErrorState error={productError} onRetry={() => void loadProducts()} />
          ) : isSearching ? (
            <TableSkeleton rows={4} />
          ) : products.length === 0 ? (
            <EmptyState
              icon={ShoppingCart}
              title="No se encontraron productos"
              description="Pruebe con otro término de búsqueda."
            />
          ) : (
            <div className="space-y-3">
              {products.map((product) => (
                <Card key={product.id}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">{product.name}</CardTitle>
                    <p className="text-xs text-muted-foreground">
                      {product.code}
                      {product.description ? ` · ${product.description}` : ''}
                    </p>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {product.variants.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        El producto no tiene variantes disponibles.
                      </p>
                    ) : (
                      product.variants.map((variant) => {
                        const available = stockByVariant[variant.id] ?? 0;
                        return (
                          <div
                            key={variant.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
                          >
                            <div>
                              <p className="text-sm font-medium">{variant.name}</p>
                              <p className="text-xs text-muted-foreground">
                                SKU {variant.sku} · Disponible: {available}
                                {variant.unitOfMeasure ? ` ${variant.unitOfMeasure.symbol}` : ''}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant={available > 0 ? 'default' : 'outline'}
                              disabled={!variant.isActive || available <= 0}
                              onClick={() => addVariant(product, variant)}
                            >
                              <Plus aria-hidden />
                              Agregar
                            </Button>
                          </div>
                        );
                      })
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4 xl:sticky xl:top-4 xl:self-start">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShoppingCart className="size-4" aria-hidden />
                Carrito ({cart.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="sale-warehouse">Almacén</Label>
                <select
                  id="sale-warehouse"
                  value={warehouseId}
                  onChange={(event) => {
                    setWarehouseId(event.target.value);
                    setCart([]);
                  }}
                  className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Seleccionar almacén</option>
                  {context?.warehouses.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.code} · {warehouse.name}
                    </option>
                  ))}
                </select>
              </div>

              {canReadCustomers ? (
                <div className="space-y-1.5">
                  <Label htmlFor="sale-customer">Cliente (opcional)</Label>
                  <select
                    id="sale-customer"
                    value={customerId}
                    onChange={(event) => setCustomerId(event.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Sin cliente registrado</option>
                    {customers.map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.tradeName || customer.legalName}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {cart.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
                  Agregue productos para comenzar.
                </p>
              ) : (
                <div className="space-y-3">
                  {cart.map((item) => (
                    <div key={item.variantId} className="space-y-2 rounded-lg border border-border p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium">{item.productName}</p>
                          <p className="text-xs text-muted-foreground">SKU {item.sku}</p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Quitar ${item.productName}`}
                          onClick={() => removeItem(item.variantId)}
                        >
                          <Trash2 aria-hidden />
                        </Button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-xs">Cantidad</Label>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              aria-label="Disminuir cantidad"
                              onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                            >
                              <Minus aria-hidden />
                            </Button>
                            <Input
                              type="number"
                              min={1}
                              max={item.available}
                              value={item.quantity}
                              onChange={(event) =>
                                updateQuantity(item.variantId, Number(event.target.value))
                              }
                              className="h-8 text-center"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              aria-label="Aumentar cantidad"
                              onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                            >
                              <Plus aria-hidden />
                            </Button>
                          </div>
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Precio unitario</Label>
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            value={item.unitPrice}
                            onChange={(event) => updatePrice(item.variantId, event.target.value)}
                            className="h-8"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Descuento %</Label>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            step="0.01"
                            value={item.discountPct}
                            onChange={(event) => updateDiscount(item.variantId, event.target.value)}
                            className="h-8"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Subtotal</Label>
                          <p className="flex h-8 items-center text-sm font-medium">
                            {formatCurrency(
                              item.quantity *
                                (Number(item.unitPrice) || 0) *
                                (1 - (Number(item.discountPct) || 0) / 100),
                            )}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1 border-t border-border pt-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>{formatCurrency(totals.subtotal)}</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span>Total</span>
                  <span>{formatCurrency(totals.total)}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  El backend recalcula los totales al guardar.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sale-notes">Notas (opcional)</Label>
                <textarea
                  id="sale-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows={2}
                  maxLength={5000}
                  className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  placeholder="Observaciones de la venta"
                />
              </div>

              <Button
                type="button"
                className="w-full"
                onClick={() => void submitSale()}
                disabled={isSubmitting || cart.length === 0 || !warehouseId}
              >
                <CheckCircle2 aria-hidden />
                {isSubmitting ? 'Registrando…' : 'Registrar venta'}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Mis últimas ventas</h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void loadSales(salesPage)}
            disabled={isLoadingSales}
          >
            <RefreshCw className={isLoadingSales ? 'animate-spin' : undefined} aria-hidden />
            Recargar
          </Button>
        </div>

        {salesError ? (
          <ErrorState error={salesError} onRetry={() => void loadSales(salesPage)} />
        ) : isLoadingSales && sales.length === 0 ? (
          <TableSkeleton rows={3} />
        ) : sales.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            title="Aún no tiene ventas registradas"
            description="Registre su primera venta desde el carrito."
          />
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Ítems</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sales.map((sale) => (
                  <TableRow key={sale.id}>
                    <TableCell className="font-medium">{sale.code}</TableCell>
                    <TableCell>{formatDateTime(sale.orderDate)}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS_VARIANTS[sale.status]}>
                        {STATUS_LABELS[sale.status]}
                      </Badge>
                    </TableCell>
                    <TableCell>{sale.items.length}</TableCell>
                    <TableCell className="text-right font-medium">
                      {formatCurrency(Number(sale.total))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm">
              <span className="text-muted-foreground">
                Página {salesMeta.page} de {Math.max(salesMeta.totalPages, 1)}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={salesMeta.page <= 1 || isLoadingSales}
                  onClick={() => setSalesPage((current) => Math.max(current - 1, 1))}
                >
                  Anterior
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={salesMeta.page >= salesMeta.totalPages || isLoadingSales}
                  onClick={() => setSalesPage((current) => current + 1)}
                >
                  Siguiente
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
