'use client';

import {
  AlertTriangle,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Alert, AlertDescription } from '@/components/ui/alert';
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
import { apiFetch, buildQuery, getErrorMessage } from '@/lib/api-client';
import { formatCurrency } from '@/lib/format';
import type { SalesOrder } from '@/types/sales';

export interface EditableSaleOrder extends SalesOrder {
  paidAmount?: string | number;
  balanceDue?: string | number;
  paymentStatus?: 'UNPAID' | 'PARTIAL' | 'PAID';
  payments?: Array<{
    id: string;
    amount: string | number;
  }>;
}

interface StockEntry {
  warehouseId?: string;
  available?: number | string | null;
  quantity?: number | string | null;
  reservedQuantity?: number | string | null;
  warehouse?: {
    id: string;
    code: string;
    name: string;
  } | null;
}

interface ProductVariantOption {
  id: string;
  sku: string;
  name: string;
  isActive: boolean;
  salePrice?: string | null;
  minSalePrice?: string | null;
  unitOfMeasure?: { id: string; symbol: string } | null;
  stocks?: StockEntry[];
}

interface ProductOption {
  id: string;
  code: string;
  name: string;
  variants: ProductVariantOption[];
}

interface PaginatedProducts {
  data: ProductOption[];
}

interface EditCartItem {
  variantId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: string;
  discountAmount: string;
}

function stockAvailableForWarehouse(
  variant: ProductVariantOption,
  warehouseId: string,
): number {
  const entry = (variant.stocks ?? []).find(
    (s) => (s.warehouseId ?? s.warehouse?.id) === warehouseId,
  );
  if (!entry) return 0;
  if (entry.available !== undefined && entry.available !== null) {
    const parsed = Number(entry.available);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }
  const qty = Number(entry.quantity ?? 0);
  const reserved = Number(entry.reservedQuantity ?? 0);
  return Math.max(0, qty - (Number.isFinite(reserved) ? reserved : 0));
}

function lineGross(item: Pick<EditCartItem, 'quantity' | 'unitPrice'>): number {
  const qty = Number(item.quantity) || 0;
  const price = Number(item.unitPrice) || 0;
  return Math.max(0, qty * price);
}

function clampDiscount(value: number, gross: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), Math.max(gross, 0));
}

export function EditSaleDialog({
  order,
  onClose,
  onSaved,
}: {
  order: EditableSaleOrder | null;
  onClose: () => void;
  onSaved: (updatedOrder: EditableSaleOrder) => Promise<void> | void;
}): React.JSX.Element {
  const [items, setItems] = useState<EditCartItem[]>([]);
  const [notes, setNotes] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const warehouseId = order?.warehouse?.id ?? '';
  const isConfirmed = order?.status === 'CONFIRMED';

  const paidAmount = useMemo(() => {
    if (!order) return 0;
    if (order.paidAmount !== undefined) return Number(order.paidAmount) || 0;
    return (order.payments ?? []).reduce(
      (sum, p) => sum + (Number(p.amount) || 0),
      0,
    );
  }, [order]);

  useEffect(() => {
    if (!order) {
      setItems([]);
      setNotes('');
      setSearch('');
      setDebouncedSearch('');
      setProducts([]);
      return;
    }

    setItems(
      (order.items ?? []).map((item) => ({
        variantId: item.variant.id,
        productName: item.variant.product.name,
        sku: item.variant.sku,
        quantity: Number(item.quantity) || 1,
        unitPrice: String(Number(item.unitPrice) || 0),
        discountAmount: String(Number(item.discountAmount) || 0),
      })),
    );
    setNotes(order.notes ?? '');
    setSearch('');
    setDebouncedSearch('');
  }, [order]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadProducts = useCallback(async () => {
    if (!order) return;
    setIsSearching(true);
    try {
      const query = buildQuery({
        page: 1,
        pageSize: 15,
        isActive: true,
        includeStock: true,
        search: debouncedSearch || undefined,
      });
      const res = await apiFetch<PaginatedProducts>(`/products${query}`);
      setProducts(res.data ?? []);
    } catch {
      setProducts([]);
    } finally {
      setIsSearching(false);
    }
  }, [order, debouncedSearch]);

  useEffect(() => {
    if (order) {
      void loadProducts();
    }
  }, [order, loadProducts]);

  const totals = useMemo(() => {
    const newTotal = items.reduce((sum, item) => {
      const gross = lineGross(item);
      const disc = clampDiscount(Number(item.discountAmount), gross);
      return sum + Math.max(0, gross - disc);
    }, 0);
    const roundedTotal = Number(newTotal.toFixed(2));
    const newBalance = Number((roundedTotal - paidAmount).toFixed(2));
    return { newTotal: roundedTotal, newBalance };
  }, [items, paidAmount]);

  function addVariant(product: ProductOption, variant: ProductVariantOption) {
    if (!variant.isActive) {
      toast.error('La variante está inactiva.');
      return;
    }

    setItems((current) => {
      const existing = current.find((i) => i.variantId === variant.id);
      if (existing) {
        return current.map((i) =>
          i.variantId === variant.id ? { ...i, quantity: i.quantity + 1 } : i,
        );
      }
      return [
        ...current,
        {
          variantId: variant.id,
          productName: product.name,
          sku: variant.sku,
          quantity: 1,
          unitPrice: variant.salePrice ?? '0',
          discountAmount: '0',
        },
      ];
    });
    toast.success(`Agregado: ${product.name} (${variant.sku})`);
  }

  function updateItem(
    variantId: string,
    patch: Partial<Pick<EditCartItem, 'quantity' | 'unitPrice' | 'discountAmount'>>,
  ) {
    setItems((current) =>
      current.map((item) =>
        item.variantId === variantId ? { ...item, ...patch } : item,
      ),
    );
  }

  function removeItem(variantId: string) {
    setItems((current) => current.filter((item) => item.variantId !== variantId));
  }

  async function handleSave() {
    if (!order) return;

    if (items.length === 0) {
      toast.error('La venta debe tener al menos un producto.');
      return;
    }

    const invalidItem = items.find(
      (i) =>
        !Number.isFinite(i.quantity) ||
        i.quantity < 1 ||
        !Number.isFinite(Number(i.unitPrice)) ||
        Number(i.unitPrice) < 0,
    );
    if (invalidItem) {
      toast.error(`Revise la cantidad y el precio de "${invalidItem.sku}".`);
      return;
    }

    setIsSaving(true);
    try {
      const updated = await apiFetch<EditableSaleOrder>(
        `/sales-orders/${order.id}`,
        {
          method: 'PUT',
          body: {
            notes: notes.trim() || null,
            items: items.map((item) => {
              const gross = lineGross(item);
              return {
                variantId: item.variantId,
                quantity: Number(item.quantity),
                unitPrice: Number(item.unitPrice),
                discountAmount: clampDiscount(Number(item.discountAmount), gross),
              };
            }),
          },
        },
      );

      toast.success(`Venta ${order.code} actualizada correctamente.`);
      await onSaved(updated);
      onClose();
    } catch (err) {
      toast.error('No se pudo actualizar la venta', {
        description: getErrorMessage(err),
      });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog open={order !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[92vh] w-[min(96vw,64rem)] max-w-4xl flex-col gap-0 overflow-hidden p-0">
        {order ? (
          <>
            <DialogHeader className="shrink-0 border-b border-border px-5 py-4 pr-12">
              <DialogTitle className="flex items-center gap-2">
                <Pencil className="size-4 text-primary" aria-hidden />
                Editar venta · {order.code}
              </DialogTitle>
              <DialogDescription>
                Almacén: <strong>{order.warehouse?.name}</strong> · Cliente:{' '}
                <strong>
                  {order.customer?.tradeName ||
                    order.customer?.legalName ||
                    'Sin cliente'}
                </strong>
              </DialogDescription>
            </DialogHeader>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
              {isConfirmed ? (
                <Alert variant="warning">
                  <AlertTriangle aria-hidden />
                  <AlertDescription>
                    Esta venta ya está <strong>confirmada/cobrada</strong> (Pagado:{' '}
                    <strong>{formatCurrency(paidAmount)}</strong>). Al guardar, el
                    sistema ajustará el inventario y recalculará el total y el saldo.
                  </AlertDescription>
                </Alert>
              ) : null}

              <div className="grid gap-4 lg:grid-cols-2">
                {/* Columna izquierda: buscador para adicionar productos */}
                <div className="space-y-3 rounded-xl border border-border bg-muted/15 p-3.5">
                  <Label htmlFor="edit-sale-search" className="text-sm font-semibold">
                    Adicionar productos
                  </Label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden
                    />
                    <Input
                      id="edit-sale-search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar por nombre, código o SKU..."
                      className="h-9 pl-9"
                    />
                  </div>

                  <div className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-card">
                    {isSearching ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
                        <Loader2 className="size-4 animate-spin" />
                        Buscando productos...
                      </div>
                    ) : products.length === 0 ? (
                      <p className="py-8 text-center text-xs text-muted-foreground">
                        No se encontraron productos.
                      </p>
                    ) : (
                      products.map((product) => (
                        <div key={product.id} className="space-y-1.5 p-2.5">
                          <p className="text-xs font-semibold">{product.name}</p>
                          <div className="space-y-1">
                            {(product.variants ?? []).map((variant) => {
                              const available = stockAvailableForWarehouse(
                                variant,
                                warehouseId,
                              );
                              return (
                                <div
                                  key={variant.id}
                                  className="flex items-center justify-between gap-2 rounded-md border border-border/70 px-2 py-1 text-xs"
                                >
                                  <div className="min-w-0">
                                    <span className="font-medium">{variant.sku}</span>
                                    <span className="ml-1.5 text-muted-foreground">
                                      · Disp: {available}
                                    </span>
                                    <span className="ml-1.5 font-semibold">
                                      · {formatCurrency(Number(variant.salePrice ?? 0))}
                                    </span>
                                  </div>
                                  <Button
                                    type="button"
                                    size="sm"
                                    className="h-6 shrink-0 px-2 text-[11px]"
                                    disabled={!variant.isActive}
                                    onClick={() => addVariant(product, variant)}
                                  >
                                    <Plus className="size-3" aria-hidden />
                                    Agregar
                                  </Button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Columna derecha: ítems actuales de la venta */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label className="text-sm font-semibold">
                      Productos en la venta ({items.length})
                    </Label>
                  </div>

                  {items.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
                      No quedan productos. Agregue al menos uno para guardar.
                    </p>
                  ) : (
                    <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                      {items.map((item) => {
                        const gross = lineGross(item);
                        const disc = clampDiscount(Number(item.discountAmount), gross);
                        const subtotal = Math.max(0, gross - disc);

                        return (
                          <div
                            key={item.variantId}
                            className="space-y-2 rounded-xl border border-border bg-card p-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium">
                                  {item.productName}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  SKU: {item.sku}
                                </p>
                              </div>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Quitar ${item.productName}`}
                                onClick={() => removeItem(item.variantId)}
                              >
                                <Trash2 className="size-4 text-destructive" aria-hidden />
                              </Button>
                            </div>

                            <div className="grid grid-cols-3 gap-2">
                              <div className="space-y-1">
                                <Label className="text-[11px]">Cantidad</Label>
                                <div className="flex items-center gap-1">
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon-sm"
                                    className="size-8"
                                    onClick={() =>
                                      updateItem(item.variantId, {
                                        quantity: Math.max(1, item.quantity - 1),
                                      })
                                    }
                                  >
                                    <Minus className="size-3" />
                                  </Button>
                                  <Input
                                    type="number"
                                    min={1}
                                    value={item.quantity}
                                    onChange={(e) =>
                                      updateItem(item.variantId, {
                                        quantity: Math.max(1, Number(e.target.value) || 1),
                                      })
                                    }
                                    className="h-8 text-center text-xs"
                                  />
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="icon-sm"
                                    className="size-8"
                                    onClick={() =>
                                      updateItem(item.variantId, {
                                        quantity: item.quantity + 1,
                                      })
                                    }
                                  >
                                    <Plus className="size-3" />
                                  </Button>
                                </div>
                              </div>

                              <div className="space-y-1">
                                <Label className="text-[11px]">Precio (Bs)</Label>
                                <Input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={item.unitPrice}
                                  onChange={(e) =>
                                    updateItem(item.variantId, {
                                      unitPrice: e.target.value,
                                    })
                                  }
                                  className="h-8 text-xs"
                                />
                              </div>

                              <div className="space-y-1">
                                <Label className="text-[11px]">Desc. (Bs)</Label>
                                <Input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={item.discountAmount}
                                  onChange={(e) =>
                                    updateItem(item.variantId, {
                                      discountAmount: e.target.value,
                                    })
                                  }
                                  className="h-8 text-xs"
                                />
                              </div>
                            </div>

                            <div className="flex justify-end text-xs">
                              <span className="text-muted-foreground">Subtotal: </span>
                              <span className="ml-1 font-semibold">
                                {formatCurrency(subtotal)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="space-y-1">
                    <Label htmlFor="edit-sale-notes" className="text-xs">
                      Notas (opcional)
                    </Label>
                    <textarea
                      id="edit-sale-notes"
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Motivo del cambio u observaciones..."
                      className="w-full rounded-md border border-input bg-card px-3 py-1.5 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-muted/25 p-3.5 text-sm sm:grid-cols-3">
                <div>
                  <p className="text-xs text-muted-foreground">Total anterior</p>
                  <p className="font-semibold">
                    {formatCurrency(Number(order.total) || 0)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Nuevo total</p>
                  <p className="font-bold text-primary">
                    {formatCurrency(totals.newTotal)}
                  </p>
                </div>
                {isConfirmed ? (
                  <div>
                    <p className="text-xs text-muted-foreground">
                      {totals.newBalance >= 0
                        ? 'Nuevo saldo pendiente'
                        : 'Saldo a favor del cliente'}
                    </p>
                    <p
                      className={`font-bold ${
                        totals.newBalance > 0.009
                          ? 'text-amber-700 dark:text-amber-400'
                          : totals.newBalance < -0.009
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {formatCurrency(Math.abs(totals.newBalance))}
                    </p>
                  </div>
                ) : null}
              </div>
            </div>

            <DialogFooter className="shrink-0 border-t border-border px-5 py-3">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isSaving}
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={() => void handleSave()}
                disabled={isSaving || items.length === 0}
              >
                {isSaving ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Pencil className="size-4" aria-hidden />
                )}
                {isSaving ? 'Guardando...' : 'Guardar cambios'}
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
