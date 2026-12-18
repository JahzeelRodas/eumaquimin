'use client';

import { AlertTriangle, Boxes, RefreshCw, Search, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { ExportExcelButton } from '@/components/shared/export-excel-button';
import { ForbiddenState } from '@/components/shared/forbidden-state';
import { PageSkeleton, TableSkeleton } from '@/components/shared/loading-state';
import { PageHeader } from '@/components/shared/page-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
import { formatDateTime } from '@/lib/format';
import type {
  InventoryWarehouse,
  LowStockSummary,
  PaginatedInventoryStock,
} from '@/types/inventory';

const PAGE_SIZE = 20;
const LOW_STOCK_FALLBACK = 5;

interface WarehousePage {
  data: InventoryWarehouse[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

interface AdjustmentForm {
  warehouseId: string;
  warehouseLabel: string;
  variantId: string;
  itemLabel: string;
  direction: 'IN' | 'OUT';
  quantity: string;
  reason: string;
  reference: string;
}

const EMPTY_FORM: AdjustmentForm = {
  warehouseId: '',
  warehouseLabel: '',
  variantId: '',
  itemLabel: '',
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

  const [rows, setRows] = useState<PaginatedInventoryStock['data']>([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [lowStock, setLowStock] = useState<LowStockSummary | null>(null);

  const [warehouses, setWarehouses] = useState<InventoryWarehouse[]>([]);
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

  const loadLowStock = useCallback(async () => {
    if (!canRead) return;
    try {
      const query = buildQuery({
        warehouseId: warehouseId || undefined,
      });
      const result = await apiFetch<LowStockSummary>(
        `/inventory/stock/low-stock${query}`,
      );
      setLowStock(result);
    } catch {
      setLowStock(null);
    }
  }, [canRead, warehouseId]);

  useEffect(() => {
    void loadLowStock();
  }, [loadLowStock]);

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

  function openRowAdjustment(row: PaginatedInventoryStock['data'][number]): void {
    setForm({
      ...EMPTY_FORM,
      warehouseId: row.warehouse.id,
      warehouseLabel: `${row.warehouse.code} · ${row.warehouse.name}`,
      variantId: row.variant.id,
      itemLabel: `${row.variant.product.name} · ${row.variant.name} (${row.variant.sku})`,
    });
    setIsDialogOpen(true);
  }

  async function submitAdjustment(): Promise<void> {
    const quantity = Number(form.quantity);
    if (!form.warehouseId || !form.variantId) {
      toast.error('Seleccione un registro válido de almacén y variante.');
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
            <ExportExcelButton
              path="/inventory/stock/export"
              params={{
                search: debouncedSearch || undefined,
                warehouseId: warehouseId || undefined,
              }}
              fallbackFilename="inventario-stock.xlsx"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                void loadStock(page);
                void loadLowStock();
              }}
              disabled={isLoading}
            >
              <RefreshCw className={isLoading ? 'animate-spin' : undefined} aria-hidden />
              Actualizar
            </Button>
          </>
        }
      />

      {lowStock && lowStock.count > 0 ? (
        <Alert variant="warning">
          <AlertTriangle aria-hidden />
          <AlertTitle>
            {lowStock.count} registro(s) con stock disponible menor a{' '}
            {lowStock.threshold} unidades
          </AlertTitle>
          <AlertDescription>
            <p>
              Revisa estos productos para reponer existencias o ajustar el
              inventario:
            </p>
            <ul className="mt-2 space-y-1">
              {lowStock.items.slice(0, 5).map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-foreground">
                    {item.variant.product.name}
                  </span>
                  <span className="text-muted-foreground">
                    · {item.variant.sku} · {item.warehouse.code}
                  </span>
                  <Badge variant="destructive">Disponible: {item.available}</Badge>
                </li>
              ))}
            </ul>
            {lowStock.count > 5 ? (
              <p className="mt-2 text-xs">
                y {lowStock.count - 5} registro(s) más.
              </p>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}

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
          description="Al registrar productos, se cargarán automáticamente en el inventario."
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
                  {canAdjust ? <TableHead className="text-right">Acciones</TableHead> : null}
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
                    {canAdjust ? (
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openRowAdjustment(row)}
                        >
                          <SlidersHorizontal className="size-3.5" aria-hidden />
                          Ajustar stock
                        </Button>
                      </TableCell>
                    ) : null}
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
              Registre una entrada o salida manual para este registro. El movimiento queda auditado y
              no se puede editar.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4">
            <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
              <p className="text-xs text-muted-foreground">Registro seleccionado</p>
              <p className="font-medium text-foreground">{form.itemLabel}</p>
              <p className="text-xs text-muted-foreground">Almacén: {form.warehouseLabel}</p>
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