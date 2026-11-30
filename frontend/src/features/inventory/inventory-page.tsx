'use client';

import { Boxes, Plus, RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { ForbiddenState } from '@/components/shared/forbidden-state';
import { PageSkeleton, TableSkeleton } from '@/components/shared/loading-state';
import { PageHeader } from '@/components/shared/page-header';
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
import { formatDateTime } from '@/lib/format';
import type {
  InventoryWarehouse,
  PaginatedInventoryStock,
} from '@/types/inventory';

const PAGE_SIZE = 20;

interface WarehousePage {
  data: InventoryWarehouse[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

interface ProductVariant {
  id: string;
  sku: string;
  name: string;
  isActive: boolean;
}

interface Product {
  id: string;
  code: string;
  name: string;
  variants: ProductVariant[];
}

interface ProductPage {
  data: Product[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

interface AdjustmentForm {
  warehouseId: string;
  variantId: string;
  direction: 'IN' | 'OUT';
  quantity: string;
  reason: string;
  reference: string;
}

const EMPTY_FORM: AdjustmentForm = {
  warehouseId: '',
  variantId: '',
  direction: 'IN',
  quantity: '1',
  reason: '',
  reference: '',
};

export function InventoryPage(): React.JSX.Element {
  const { can } = usePermissions();
  const canRead = can('inventory.stock.read');
  const canAdjust = can('inventory.adjustment.create');
  const canReadWarehouses = can('warehouses.warehouse.read');
  const canReadProducts = can('products.product.read');

  const [rows, setRows] = useState<PaginatedInventoryStock['data']>([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const [warehouses, setWarehouses] = useState<InventoryWarehouse[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [form, setForm] = useState<AdjustmentForm>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadStock = useCallback(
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
          search: debouncedSearch || undefined,
          warehouseId: warehouseId || undefined,
        });
        const result = await apiFetch<PaginatedInventoryStock>(`/inventory/stock${query}`);
        setRows(result.data);
        setMeta(result.meta);
      } catch (loadError) {
        setError(loadError);
      } finally {
        setIsLoading(false);
      }
    },
    [canRead, debouncedSearch, warehouseId],
  );

  useEffect(() => {
    void loadStock(page);
  }, [loadStock, page]);

  useEffect(() => {
    if (!canReadWarehouses) return;
    let cancelled = false;
    apiFetch<WarehousePage>('/warehouses?pageSize=100&isActive=true')
      .then((result) => {
        if (!cancelled) setWarehouses(result.data);
      })
      .catch(() => {
        if (!cancelled) setWarehouses([]);
      });
    return () => {
      cancelled = true;
    };
  }, [canReadWarehouses]);

  useEffect(() => {
    if (!canAdjust || !canReadProducts) return;
    let cancelled = false;
    apiFetch<ProductPage>('/products?pageSize=100&isActive=true')
      .then((result) => {
        if (!cancelled) setProducts(result.data);
      })
      .catch(() => {
        if (!cancelled) setProducts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [canAdjust, canReadProducts]);

  const variants = useMemo(
    () =>
      products.flatMap((product) =>
        product.variants.map((variant) => ({
          id: variant.id,
          label: `${product.name} · ${variant.name} (${variant.sku})`,
          isActive: variant.isActive,
        })),
      ),
    [products],
  );

  if (!canRead) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Inventario"
          description="Existencias por almacén y variante."
          icon={Boxes}
        />
        <ForbiddenState />
      </div>
    );
  }

  function openAdjustment(): void {
    setForm({
      ...EMPTY_FORM,
      warehouseId: warehouseId || warehouses[0]?.id || '',
      variantId: '',
    });
    setIsDialogOpen(true);
  }

  async function submitAdjustment(): Promise<void> {
    const quantity = Number(form.quantity);
    if (!form.warehouseId || !form.variantId) {
      toast.error('Seleccione el almacén y la variante.');
      return;
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      toast.error('La cantidad debe ser mayor que cero.');
      return;
    }
    if (form.reason.trim().length < 3) {
      toast.error('Indique un motivo de al menos 3 caracteres.');
      return;
    }

    setIsSaving(true);
    try {
      await apiFetch('/inventory/stock/adjustments', {
        method: 'POST',
        body: {
          warehouseId: form.warehouseId,
          variantId: form.variantId,
          quantity: form.direction === 'IN' ? quantity : -quantity,
          reason: form.reason.trim(),
          reference: form.reference.trim() || undefined,
        },
      });
      toast.success('Inventario ajustado correctamente.');
      setIsDialogOpen(false);
      setForm(EMPTY_FORM);
      await loadStock(page);
    } catch (submitError) {
      toast.error('No se pudo ajustar el inventario', {
        description: getErrorMessage(submitError),
      });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventario"
        description="Consulte existencias y registre entradas o salidas manuales con auditoría."
        icon={Boxes}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => void loadStock(page)}
              disabled={isLoading}
            >
              <RefreshCw className={isLoading ? 'animate-spin' : undefined} aria-hidden />
              Actualizar
            </Button>
            {canAdjust ? (
              <Button type="button" onClick={openAdjustment}>
                <Plus aria-hidden />
                Ajustar stock
              </Button>
            ) : null}
          </>
        }
      />

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <Label htmlFor="inventory-search">Buscar</Label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              id="inventory-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Producto, SKU o almacén"
              className="pl-9"
            />
          </div>
        </div>
        {warehouses.length > 0 ? (
          <div className="w-full space-y-1.5 sm:w-64">
            <Label htmlFor="inventory-warehouse">Almacén</Label>
            <select
              id="inventory-warehouse"
              value={warehouseId}
              onChange={(event) => {
                setWarehouseId(event.target.value);
                setPage(1);
              }}
              className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Todos</option>
              {warehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.code} · {warehouse.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <p className="text-sm text-muted-foreground sm:pb-2">
          {meta.total} {meta.total === 1 ? 'registro' : 'registros'}
        </p>
      </div>

      {error ? (
        <ErrorState error={error} onRetry={() => void loadStock(page)} />
      ) : isLoading && rows.length === 0 ? (
        <PageSkeleton />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="No hay existencias registradas"
          description={
            canAdjust
              ? 'Registre la primera entrada con el botón Ajustar stock.'
              : 'Aún no hay stock cargado en los almacenes.'
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Almacén</TableHead>
                  <TableHead>Producto / SKU</TableHead>
                  <TableHead className="text-right">Cantidad</TableHead>
                  <TableHead className="text-right">Reservado</TableHead>
                  <TableHead className="text-right">Disponible</TableHead>
                  <TableHead className="text-right">Mínimo</TableHead>
                  <TableHead>Actualizado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <span className="font-medium">{row.warehouse.code}</span>
                      <span className="block text-xs text-muted-foreground">
                        {row.warehouse.name}
                      </span>
                    </TableCell>
                    <TableCell>
                      <span className="font-medium">{row.variant.product.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {row.variant.sku} · {row.variant.name}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">{row.quantity}</TableCell>
                    <TableCell className="text-right">{row.reservedQuantity}</TableCell>
                    <TableCell className="text-right font-medium">{row.available}</TableCell>
                    <TableCell className="text-right">{row.minStockLevel ?? '—'}</TableCell>
                    <TableCell>{formatDateTime(row.updatedAt)}</TableCell>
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

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ajustar stock</DialogTitle>
            <DialogDescription>
              Registre una entrada o salida manual. El movimiento queda auditado y no se puede
              editar.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="adjust-warehouse">Almacén</Label>
              <select
                id="adjust-warehouse"
                value={form.warehouseId}
                onChange={(event) => setForm({ ...form, warehouseId: event.target.value })}
                className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Seleccionar almacén</option>
                {warehouses.map((warehouse) => (
                  <option key={warehouse.id} value={warehouse.id}>
                    {warehouse.code} · {warehouse.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="adjust-variant">Producto / variante</Label>
              <select
                id="adjust-variant"
                value={form.variantId}
                onChange={(event) => setForm({ ...form, variantId: event.target.value })}
                className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="">Seleccionar variante</option>
                {variants
                  .filter((variant) => variant.isActive)
                  .map((variant) => (
                    <option key={variant.id} value={variant.id}>
                      {variant.label}
                    </option>
                  ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="adjust-direction">Tipo</Label>
                <select
                  id="adjust-direction"
                  value={form.direction}
                  onChange={(event) =>
                    setForm({ ...form, direction: event.target.value as 'IN' | 'OUT' })
                  }
                  className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="IN">Entrada</option>
                  <option value="OUT">Salida</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="adjust-quantity">Cantidad</Label>
                <Input
                  id="adjust-quantity"
                  type="number"
                  min={0.0001}
                  step="0.0001"
                  value={form.quantity}
                  onChange={(event) => setForm({ ...form, quantity: event.target.value })}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="adjust-reason">Motivo</Label>
              <Input
                id="adjust-reason"
                value={form.reason}
                onChange={(event) => setForm({ ...form, reason: event.target.value })}
                maxLength={500}
                placeholder="Ej.: carga inicial de inventario"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="adjust-reference">Referencia (opcional)</Label>
              <Input
                id="adjust-reference"
                value={form.reference}
                onChange={(event) => setForm({ ...form, reference: event.target.value })}
                maxLength={120}
                placeholder="Acta, factura o documento"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsDialogOpen(false)}
              disabled={isSaving}
            >
              Cancelar
            </Button>
            <Button type="button" onClick={() => void submitAdjustment()} disabled={isSaving}>
              {isSaving ? 'Guardando…' : 'Registrar ajuste'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
