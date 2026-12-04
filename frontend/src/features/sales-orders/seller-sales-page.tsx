'use client';

import NextImage from 'next/image';
import {
  AlertTriangle,
  Barcode,
  Building2,
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IScannerControls } from '@zxing/browser';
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
import type {
  PaginatedSalesOrders,
  SalesOrderContext,
  SalesOrderSeller,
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

interface BarcodeReference {
  id?: string;
  barcode: string;
  type?: string | null;
  isPrimary?: boolean;
}

interface StockEntry {
  warehouseId?: string;
  available?: number | string | null;
  quantity?: number | string | null;
}

interface ProductVariant {
  id: string;
  sku: string;
  name: string;
  isActive: boolean;
  salePrice?: string | null;
  minSalePrice?: string | null;
  unitOfMeasure?: { id: string; symbol: string } | null;
  barcodes?: BarcodeReference[];
  stocks?: StockEntry[];
}

interface Product {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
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

interface NewCustomerFormState {
  legalName: string;
  tradeName: string;
  taxId: string;
  phone: string;
  email: string;
  address: string;
}

const EMPTY_NEW_CUSTOMER: NewCustomerFormState = {
  legalName: '',
  tradeName: '',
  taxId: '',
  phone: '',
  email: '',
  address: '',
};

interface RawStockRow {
  id?: string;
  warehouseId?: string;
  variantId?: string;
  productVariantId?: string;
  available?: number | string | null;
  quantity?: number | string | null;
  variant?: {
    id?: string;
  } | null;
}

interface PaginatedInventoryStock {
  data: RawStockRow[];
  meta?: { page: number; pageSize: number; total: number; totalPages: number };
}

interface AvailabilityLocation {
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  branchId: string | null;
  branchCode: string | null;
  branchName: string;
  available: number;
}

interface VariantAvailabilityResponse {
  variantId: string;
  hasStockElsewhere: boolean;
  locations: AvailabilityLocation[];
}

interface CartItem {
  variantId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: string;
  minSalePrice: string;
  discountPct: string;
  available: number;
}

interface BranchAvailabilityModalState {
  productName: string;
  variantName: string;
  sku: string;
  unitSymbol?: string;
  locations: AvailabilityLocation[];
}

function resolveStockVariantId(row: RawStockRow): string | null {
  return row.variant?.id ?? row.variantId ?? row.productVariantId ?? null;
}

function resolveStockQuantity(row: RawStockRow): number {
  const raw = row.available ?? row.quantity ?? 0;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

function clampDiscount(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), 100);
}

function SalesBarcodeScannerModal({
  onDetected,
  onClose,
}: {
  onDetected: (code: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const onDetectedRef = useRef(onDetected);
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState('');
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  useEffect(() => {
    let cancelled = false;

    async function startScanner() {
      if (!window.isSecureContext) {
        setError('La cámara requiere conexión segura (HTTPS) o localhost.');
        setStarting(false);
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Este navegador no permite acceder a la cámara.');
        setStarting(false);
        return;
      }

      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        if (cancelled || !videoRef.current) return;

        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromVideoDevice(
          undefined,
          videoRef.current,
          (result) => {
            if (!result) return;
            controlsRef.current?.stop();
            controlsRef.current = null;
            onDetectedRef.current(result.getText().trim());
          },
        );

        if (cancelled) {
          controls.stop();
          return;
        }

        controlsRef.current = controls;
        setStarting(false);
      } catch (err) {
        if (cancelled) return;
        setStarting(false);
        setError(
          err instanceof Error
            ? `No se pudo iniciar la cámara: ${err.message}`
            : 'No se pudo iniciar la cámara. Revise los permisos del navegador.',
        );
      }
    }

    void startScanner();

    return () => {
      cancelled = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, []);

  function handleManualSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    onDetected(trimmed);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Escanear código de barras para agregar a la venta"
        className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2">
            <Barcode className="size-5 text-primary" aria-hidden />
            <div>
              <h2 className="text-base font-semibold">Escanear código de barras</h2>
              <p className="text-xs text-muted-foreground">
                Apunte la cámara al código para agregarlo al carrito.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Cerrar escáner"
          >
            <X className="size-4" />
          </Button>
        </div>

        <div className="space-y-4 p-5">
          <div className="relative aspect-video overflow-hidden rounded-xl bg-black">
            <video
              ref={videoRef}
              className="h-full w-full object-cover"
              muted
              playsInline
            />
            {starting && !error && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-white">
                <Loader2 className="size-6 animate-spin" />
                Iniciando cámara...
              </div>
            )}
            {!starting && !error && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-24 w-4/5 rounded-lg border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.4)]" />
              </div>
            )}
          </div>

          {error && (
            <Alert variant="warning">
              <AlertTriangle aria-hidden />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleManualSubmit} className="space-y-2">
            <Label htmlFor="manual-barcode-input">
              O ingrese / lea el código manualmente
            </Label>
            <div className="flex gap-2">
              <Input
                id="manual-barcode-input"
                autoFocus
                value={manualCode}
                onChange={(event) => setManualCode(event.target.value)}
                placeholder="Ej. 7501234567890 o SKU"
                autoComplete="off"
              />
              <Button type="submit" disabled={!manualCode.trim()}>
                Buscar
              </Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

function ProductImageLightbox({
  product,
  onClose,
}: {
  product: Product;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Imagen de ${product.name}`}
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold">{product.name}</h2>
            <p className="text-xs text-muted-foreground">Código: {product.code}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Cerrar imagen ampliada"
          >
            <X className="size-4" />
          </Button>
        </div>

        <div className="flex max-h-[70vh] items-center justify-center bg-muted/40 p-4">
          {product.imageUrl ? (
            <NextImage
              src={product.imageUrl}
              alt={product.name}
              width={720}
              height={720}
              unoptimized
              className="max-h-[62vh] w-auto rounded-lg object-contain"
            />
          ) : (
            <div className="flex flex-col items-center gap-2 py-16 text-muted-foreground">
              <ImagePlus className="size-10" aria-hidden />
              <p className="text-sm">Este producto no tiene fotografía registrada.</p>
            </div>
          )}
        </div>

        {product.description && (
          <div className="border-t border-border px-5 py-3 text-sm text-muted-foreground">
            {product.description}
          </div>
        )}
      </div>
    </div>
  );
}

function BranchAvailabilityModal({
  modalData,
  onClose,
}: {
  modalData: BranchAvailabilityModalState;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Sucursales con stock de ${modalData.productName}`}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Building2 className="size-4 text-primary" aria-hidden />
              <span>Stock disponible en otras sucursales</span>
            </h2>
            <p className="mt-0.5 truncate text-xs text-muted-foreground">
              {modalData.productName} · {modalData.variantName} (SKU {modalData.sku})
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Cerrar"
          >
            <X className="size-4" />
          </Button>
        </div>

        <div className="space-y-2.5 p-5">
          {modalData.locations.map((loc) => (
            <div
              key={loc.warehouseId}
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 px-3.5 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{loc.branchName}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {loc.warehouseCode} · {loc.warehouseName}
                </p>
              </div>
              <span className="shrink-0 text-sm font-bold text-emerald-700 dark:text-emerald-400">
                {loc.available}
                {modalData.unitSymbol ? ` ${modalData.unitSymbol}` : ''}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function SellerSalesPage({
  adminMode = false,
}: {
  adminMode?: boolean;
} = {}): React.JSX.Element {
  const { can } = usePermissions();
  const canCreate = can('sales.sale.create');
  const canReadCustomers = can('customers.customer.read');

  const [context, setContext] = useState<SalesOrderContext | null>(null);
  const [contextError, setContextError] = useState<unknown>(null);
  const [isLoadingContext, setIsLoadingContext] = useState(true);

  const [warehouseId, setWarehouseId] = useState('');
  const [sellerId, setSellerId] = useState('');
  const [sellers, setSellers] = useState<SalesOrderSeller[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [isCreatingCustomer, setIsCreatingCustomer] = useState(false);
  const [newCustomer, setNewCustomer] = useState<NewCustomerFormState>(EMPTY_NEW_CUSTOMER);
  const [notes, setNotes] = useState('');

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [productError, setProductError] = useState<unknown>(null);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [isScanningLookup, setIsScanningLookup] = useState(false);
  const [lightboxProduct, setLightboxProduct] = useState<Product | null>(null);

  const [otherLocationsByVariant, setOtherLocationsByVariant] = useState<
    Record<string, AvailabilityLocation[]>
  >({});
  const [availabilityModalData, setAvailabilityModalData] =
    useState<BranchAvailabilityModalState | null>(null);

  const [stockByVariant, setStockByVariant] = useState<Record<string, number>>({});
  const [isLoadingStock, setIsLoadingStock] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [sales, setSales] = useState<PaginatedSalesOrders['data']>([]);
  const [salesMeta, setSalesMeta] = useState({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  const [isLoadingSales, setIsLoadingSales] = useState(true);
  const [salesError, setSalesError] = useState<unknown>(null);
  const [salesPage, setSalesPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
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

  useEffect(() => {
    if (!adminMode) return;
    let cancelled = false;

    apiFetch<{ data: SalesOrderSeller[] }>('/sellers?pageSize=100&isActive=true')
      .then((result) => {
        if (!cancelled) setSellers(result.data);
      })
      .catch(() => {
        if (!cancelled) setSellers([]);
      });

    return () => {
      cancelled = true;
    };
  }, [adminMode]);

  const selectedSeller = useMemo(
    () => sellers.find((seller) => seller.id === sellerId) ?? null,
    [sellers, sellerId],
  );

  const warehouseOptions = useMemo(() => context?.warehouses ?? [], [context]);

  const loadProducts = useCallback(async () => {
    setIsSearching(true);
    setProductError(null);
    try {
      const query = buildQuery({
        page: 1,
        pageSize: 30,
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

  const loadCustomers = useCallback(async () => {
    if (!canReadCustomers) return;
    try {
      const result = await apiFetch<PaginatedCustomers>(
        '/customers?status=ACTIVE&page=1&pageSize=100',
      );
      setCustomers(result.data);
    } catch {
      setCustomers([]);
    }
  }, [canReadCustomers]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const loadWarehouseStock = useCallback(
    async (targetWarehouseId: string, signal?: { cancelled: boolean }) => {
      if (!targetWarehouseId) {
        setStockByVariant({});
        return;
      }

      setIsLoadingStock(true);
      try {
        const map: Record<string, number> = {};

        for (const product of products) {
          for (const variant of product.variants ?? []) {
            const entry = (variant.stocks ?? []).find(
              (s) => !s.warehouseId || s.warehouseId === targetWarehouseId,
            );
            if (entry) {
              const qty = Number(entry.available ?? entry.quantity ?? 0);
              if (Number.isFinite(qty)) {
                map[variant.id] = qty;
              }
            }
          }
        }

        const result = await apiFetch<PaginatedInventoryStock>(
          `/sales-orders/stock${buildQuery({
            warehouseId: targetWarehouseId,
          })}`,
        );

        if (signal?.cancelled) return;

        for (const row of result.data ?? []) {
          if (row.warehouseId && row.warehouseId !== targetWarehouseId) {
            continue;
          }
          const variantId = resolveStockVariantId(row);
          if (!variantId) continue;
          map[variantId] = resolveStockQuantity(row);
        }

        if (!signal?.cancelled) {
          setStockByVariant(map);
        }
      } catch {
        if (!signal?.cancelled) {
          setStockByVariant({});
        }
      } finally {
        if (!signal?.cancelled) {
          setIsLoadingStock(false);
        }
      }
    },
    [products],
  );

  useEffect(() => {
    setOtherLocationsByVariant({});
    const signal = { cancelled: false };
    void loadWarehouseStock(warehouseId, signal);
    return () => {
      signal.cancelled = true;
    };
  }, [warehouseId, loadWarehouseStock]);

  useEffect(() => {
    if (isLoadingStock || !warehouseId || products.length === 0) {
      setOtherLocationsByVariant({});
      return;
    }

    const zeroStockVariantIds: string[] = [];
    for (const product of products) {
      for (const variant of product.variants ?? []) {
        const available = stockByVariant[variant.id] ?? 0;
        if (available <= 0) {
          zeroStockVariantIds.push(variant.id);
        }
      }
    }

    if (zeroStockVariantIds.length === 0) {
      setOtherLocationsByVariant({});
      return;
    }

    let cancelled = false;

    void (async () => {
      const entries = await Promise.all(
        zeroStockVariantIds.map(
          async (variantId): Promise<[string, AvailabilityLocation[]]> => {
            try {
              const res = await apiFetch<VariantAvailabilityResponse>(
                `/sales-orders/variants/${variantId}/availability${buildQuery({
                  excludeWarehouseId: warehouseId,
                })}`,
              );
              return [
                variantId,
                res.hasStockElsewhere ? [...res.locations] : [],
              ];
            } catch {
              return [variantId, []];
            }
          },
        ),
      );

      if (cancelled) return;

      const nextMap: Record<string, AvailabilityLocation[]> = {};
      for (const [variantId, locations] of entries) {
        if (locations.length > 0) {
          nextMap[variantId] = locations;
        }
      }
      setOtherLocationsByVariant(nextMap);
    })();

    return () => {
      cancelled = true;
    };
  }, [isLoadingStock, warehouseId, products, stockByVariant]);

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
      const discount = clampDiscount(Number(item.discountPct));
      return sum + quantity * price * (1 - discount / 100);
    }, 0);
    const totalUnits = cart.reduce(
      (sum, item) => sum + (Number(item.quantity) || 0),
      0,
    );
    return { subtotal, total: subtotal, totalUnits };
  }, [cart]);

  const addVariant = useCallback(
    (product: Product, variant: ProductVariant): boolean => {
      if (!variant.isActive) {
        toast.error('La variante está inactiva.');
        return false;
      }
      if (!warehouseId) {
        toast.error('Seleccione primero un almacén.');
        return false;
      }
      const available = stockByVariant[variant.id] ?? 0;
      if (available <= 0) {
        toast.error(
          'No hay stock disponible de esta variante en el almacén seleccionado.',
        );
        return false;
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
            unitPrice: variant.salePrice ?? '0',
            minSalePrice: variant.minSalePrice ?? '',
            discountPct: '0',
            available,
          },
        ];
      });

      toast.success(`Agregado: ${product.name} (${variant.sku})`);
      return true;
    },
    [stockByVariant, warehouseId],
  );

  const handleBarcodeDetected = useCallback(
    async (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;

      setScannerOpen(false);
      setIsScanningLookup(true);

      const normalized = code.toLowerCase();

      try {
        for (const product of products) {
          for (const variant of product.variants ?? []) {
            const skuMatch = variant.sku?.trim().toLowerCase() === normalized;
            const barcodeMatch = (variant.barcodes ?? []).some(
              (b) => b.barcode?.trim().toLowerCase() === normalized,
            );
            if (skuMatch || barcodeMatch) {
              addVariant(product, variant);
              return;
            }
          }
        }

        const query = buildQuery({
          page: 1,
          pageSize: 15,
          isActive: true,
          search: code,
        });
        const response = await apiFetch<PaginatedProducts>(`/products${query}`);
        const candidates = response.data ?? [];

        for (const product of candidates) {
          for (const variant of product.variants ?? []) {
            const skuMatch = variant.sku?.trim().toLowerCase() === normalized;
            const barcodeMatch = (variant.barcodes ?? []).some(
              (b) => b.barcode?.trim().toLowerCase() === normalized,
            );
            if (skuMatch || barcodeMatch) {
              addVariant(product, variant);
              return;
            }
          }
        }

        if (candidates.length === 1 && candidates[0]?.variants?.length === 1) {
          addVariant(candidates[0], candidates[0].variants[0]!);
          return;
        }

        setSearch(code);
        toast.info(`Código "${code}" enviado a búsqueda. Seleccione la variante.`);
      } catch (err) {
        toast.error('Error al buscar código de barras', {
          description: getErrorMessage(err),
        });
      } finally {
        setIsScanningLookup(false);
      }
    },
    [addVariant, products],
  );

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

  function updateQuantity(variantId: string, quantity: number): void {
    if (!Number.isFinite(quantity)) return;
    setCart((current) =>
      current.map((item) => {
        if (item.variantId !== variantId) return item;
        if (quantity < 1) return item;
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
      current.map((item) =>
        item.variantId === variantId ? { ...item, unitPrice } : item,
      ),
    );
  }

  function updateDiscount(variantId: string, discountPct: string): void {
    setCart((current) =>
      current.map((item) =>
        item.variantId === variantId ? { ...item, discountPct } : item,
      ),
    );
  }

  function removeItem(variantId: string): void {
    setCart((current) => current.filter((item) => item.variantId !== variantId));
  }

  function toggleNewCustomerMode(): void {
    setIsCreatingCustomer((prev) => {
      const next = !prev;
      if (next) {
        setCustomerId('');
      } else {
        setNewCustomer(EMPTY_NEW_CUSTOMER);
      }
      return next;
    });
  }

  async function submitSale(): Promise<void> {
    if (adminMode && !sellerId) {
      toast.error('Seleccione el vendedor.');
      return;
    }
    if (!warehouseId) {
      toast.error('Seleccione un almacén.');
      return;
    }
    if (cart.length === 0) {
      toast.error('Agregue al menos un producto.');
      return;
    }

    let newCustomerPayload: {
      legalName: string;
      tradeName?: string;
      taxId?: string;
      phone?: string;
      email?: string;
      address?: string;
    } | null = null;

    if (isCreatingCustomer) {
      const legalName = newCustomer.legalName.trim();
      if (!legalName) {
        toast.error('Ingrese la razón social o nombre del nuevo cliente.');
        return;
      }
      const email = newCustomer.email.trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        toast.error('Ingrese un correo electrónico válido para el cliente.');
        return;
      }
      newCustomerPayload = {
        legalName,
        ...(newCustomer.tradeName.trim()
          ? { tradeName: newCustomer.tradeName.trim() }
          : {}),
        ...(newCustomer.taxId.trim() ? { taxId: newCustomer.taxId.trim() } : {}),
        ...(newCustomer.phone.trim() ? { phone: newCustomer.phone.trim() } : {}),
        ...(email ? { email } : {}),
        ...(newCustomer.address.trim()
          ? { address: newCustomer.address.trim() }
          : {}),
      };
    }

    const invalid = cart.find(
      (item) =>
        !Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0,
    );
    if (invalid) {
      toast.error('El precio unitario debe ser un número mayor o igual a cero.');
      return;
    }

    const invalidDiscount = cart.find((item) => {
      if (item.discountPct.trim() === '') return false;
      const pct = Number(item.discountPct);
      return !Number.isFinite(pct) || pct < 0 || pct > 100;
    });
    if (invalidDiscount) {
      toast.error('El descuento debe estar entre 0% y 100%.');
      return;
    }

    const belowMinimum = cart.find((item) => {
      if (!item.minSalePrice) return false;
      const effective =
        Number(item.unitPrice) * (1 - clampDiscount(Number(item.discountPct)) / 100);
      return effective < Number(item.minSalePrice);
    });

    if (belowMinimum) {
      toast.error(
        `El precio final de "${belowMinimum.sku}" no puede ser inferior a ${formatCurrency(
          Number(belowMinimum.minSalePrice),
        )}.`,
      );
      return;
    }

    setIsSubmitting(true);
    try {
      await apiFetch('/sales-orders', {
        method: 'POST',
        body: {
          ...(adminMode && sellerId ? { sellerId } : {}),
          warehouseId,
          ...(newCustomerPayload
            ? { newCustomer: newCustomerPayload }
            : { customerId: customerId || null }),
          notes: notes.trim() || null,
          items: cart.map((item) => ({
            variantId: item.variantId,
            quantity: Number(item.quantity),
            unitPrice: Number(item.unitPrice),
            discountPct: clampDiscount(Number(item.discountPct)),
          })),
        },
      });
      toast.success(
        newCustomerPayload
          ? 'Cliente registrado y venta guardada como borrador.'
          : adminMode
            ? 'Venta registrada como borrador. Puedes confirmarla desde Administrar ventas.'
            : 'Venta registrada como borrador. Un administrador debe confirmarla.',
      );
      setCart([]);
      setNotes('');
      setCustomerId('');
      setIsCreatingCustomer(false);
      setNewCustomer(EMPTY_NEW_CUSTOMER);
      setSalesPage(1);
      await Promise.all([
        loadContext(),
        loadCustomers(),
        loadWarehouseStock(warehouseId),
        loadSales(1),
      ]);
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
    <div className="space-y-6 pb-24 xl:pb-8">
      <PageHeader
        title={adminMode ? 'Registrar venta' : 'Punto de venta'}
        description={
          adminMode
            ? 'Registre una venta a nombre de un vendedor. Quedará en borrador para su confirmación.'
            : 'Busque o escanee códigos de barras desde su dispositivo y arme el pedido.'
        }
        icon={ShoppingCart}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              onClick={() => setScannerOpen(true)}
              disabled={isScanningLookup}
            >
              {isScanningLookup ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <Camera aria-hidden />
              )}
              Escanear código
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSalesPage(1);
                void Promise.all([
                  loadContext(),
                  loadProducts(),
                  loadCustomers(),
                  loadWarehouseStock(warehouseId),
                  loadSales(1),
                ]);
              }}
            >
              <RefreshCw aria-hidden />
              Actualizar
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Card className="border-border/80 shadow-xs">
          <CardHeader className="pb-1.5">
            <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Vendedor
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="truncate text-base font-semibold sm:text-lg">
              {selectedSeller
                ? `${selectedSeller.user.firstName} ${selectedSeller.user.lastName}`.trim()
                : context?.seller?.code ?? '—'}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {selectedSeller
                ? selectedSeller.code
                : context?.seller?.branches
                    .map((branch) => branch.name)
                    .join(', ') || 'Sin sucursal'}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-xs">
          <CardHeader className="pb-1.5">
            <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Ventas de hoy
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-base font-semibold sm:text-lg">
              {context?.stats.todaySales ?? 0}
            </p>
            <p className="text-xs text-muted-foreground">
              {formatCurrency(Number(context?.stats.todayTotal ?? 0))}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-xs">
          <CardHeader className="pb-1.5">
            <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Confirmadas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-base font-semibold sm:text-lg">
              {context?.stats.confirmedSales ?? 0}
            </p>
            <p className="text-xs text-muted-foreground">Histórico del vendedor</p>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-xs">
          <CardHeader className="pb-1.5">
            <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Total vendido
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-base font-semibold sm:text-lg">
              {formatCurrency(Number(context?.stats.totalSold ?? 0))}
            </p>
            <p className="text-xs text-muted-foreground">Solo confirmadas</p>
          </CardContent>
        </Card>
      </div>

      <Alert variant="info">
        <AlertTriangle aria-hidden />
        <AlertTitle>Flujo de confirmación</AlertTitle>
        <AlertDescription>
          La venta se registra en borrador sin descontar stock hasta que un administrador la
          confirme.
        </AlertDescription>
      </Alert>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-card p-3.5 shadow-xs sm:p-4">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden
                />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && search.trim()) {
                      event.preventDefault();
                      void handleBarcodeDetected(search.trim());
                    }
                  }}
                  placeholder="Buscar por nombre, código, SKU o código de barras..."
                  className="h-11 pl-9"
                />
              </div>
              <Button
                type="button"
                variant="secondary"
                className="h-11 shrink-0"
                onClick={() => setScannerOpen(true)}
                disabled={isScanningLookup}
              >
                <Camera className="size-4" aria-hidden />
                <span>Escanear</span>
              </Button>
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
              description="Pruebe con otro término de búsqueda o escanee un código."
            />
          ) : (
            <div className="grid gap-3.5 md:grid-cols-2">
              {products.map((product) => (
                <Card
                  key={product.id}
                  className="flex flex-col justify-between overflow-hidden border-border/80 shadow-xs transition hover:border-primary/40"
                >
                  <div>
                    <CardHeader className="pb-3">
                      <div className="flex items-start gap-3.5">
                        <button
                          type="button"
                          onClick={() => setLightboxProduct(product)}
                          className="group relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted/40 transition hover:ring-2 hover:ring-primary/40"
                          title="Ampliar imagen del producto"
                          aria-label={`Ampliar imagen de ${product.name}`}
                        >
                          {product.imageUrl ? (
                            <NextImage
                              src={product.imageUrl}
                              alt={product.name}
                              width={80}
                              height={80}
                              unoptimized
                              className="size-full object-cover"
                            />
                          ) : (
                            <ImagePlus
                              className="size-6 text-muted-foreground"
                              aria-hidden
                            />
                          )}
                          <span className="absolute bottom-1 right-1 flex size-6 items-center justify-center rounded-md bg-black/65 text-white opacity-90 transition group-hover:scale-105">
                            <Maximize2 className="size-3.5" aria-hidden />
                          </span>
                        </button>

                        <div className="min-w-0 flex-1">
                          <CardTitle className="line-clamp-2 text-base leading-snug">
                            {product.name}
                          </CardTitle>
                          <p className="mt-1 text-xs font-medium text-muted-foreground">
                            {product.code}
                          </p>
                          {product.description && (
                            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                              {product.description}
                            </p>
                          )}
                        </div>
                      </div>
                    </CardHeader>
                  </div>

                  <CardContent className="space-y-2 pt-0">
                    {product.variants.length === 0 ? (
                      <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                        El producto no tiene variantes disponibles.
                      </p>
                    ) : (
                      product.variants.map((variant) => {
                        const available = stockByVariant[variant.id] ?? 0;
                        const priceNum = Number(variant.salePrice ?? 0);
                        const otherLocations =
                          otherLocationsByVariant[variant.id] ?? [];
                        const hasStockElsewhere =
                          available <= 0 && otherLocations.length > 0;

                        return (
                          <div
                            key={variant.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-background px-3 py-2.5"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">
                                {variant.name}
                              </p>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                                <span>SKU {variant.sku}</span>
                                <span>·</span>
                                <span
                                  className={
                                    isLoadingStock
                                      ? 'text-muted-foreground'
                                      : available > 0
                                        ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                        : 'text-destructive'
                                  }
                                >
                                  Stock: {isLoadingStock ? '…' : available}
                                  {variant.unitOfMeasure
                                    ? ` ${variant.unitOfMeasure.symbol}`
                                    : ''}
                                </span>
                                {variant.salePrice != null &&
                                  variant.salePrice !== '' && (
                                    <>
                                      <span>·</span>
                                      <span className="font-semibold text-foreground">
                                        {formatCurrency(priceNum)}
                                      </span>
                                    </>
                                  )}
                              </div>
                            </div>

                            {available > 0 ? (
                              <Button
                                type="button"
                                size="sm"
                                className="h-9 shrink-0"
                                disabled={isLoadingStock || !variant.isActive}
                                onClick={() => addVariant(product, variant)}
                              >
                                <Plus className="size-4" aria-hidden />
                                Agregar
                              </Button>
                            ) : hasStockElsewhere ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-9 shrink-0 text-xs"
                                onClick={() =>
                                  setAvailabilityModalData({
                                    productName: product.name,
                                    variantName: variant.name,
                                    sku: variant.sku,
                                    unitSymbol: variant.unitOfMeasure?.symbol,
                                    locations: otherLocations,
                                  })
                                }
                              >
                                <Building2 className="size-3.5" aria-hidden />
                                Ver en qué sucursal existe
                              </Button>
                            ) : null}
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
          <Card className="border-border/80 shadow-xs">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center justify-between gap-2 text-base">
                <span className="flex items-center gap-2">
                  <ShoppingCart className="size-4 text-primary" aria-hidden />
                  Carrito ({totals.totalUnits})
                </span>
                {cart.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs text-muted-foreground hover:text-destructive"
                    onClick={() => setCart([])}
                  >
                    Vaciar
                  </Button>
                )}
              </CardTitle>
            </CardHeader>

            <CardContent className="space-y-4">
              {adminMode && (
                <div className="space-y-1.5">
                  <Label htmlFor="sale-seller">Vendedor</Label>
                  <select
                    id="sale-seller"
                    value={sellerId}
                    onChange={(event) => {
                      setSellerId(event.target.value);
                      setCart([]);
                    }}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Seleccionar vendedor</option>
                    {sellers.map((seller) => (
                      <option key={seller.id} value={seller.id}>
                        {seller.code} ·{' '}
                        {`${seller.user.firstName} ${seller.user.lastName}`.trim()}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="sale-warehouse">Almacén</Label>
                <select
                  id="sale-warehouse"
                  value={warehouseId}
                  onChange={(event) => {
                    setWarehouseId(event.target.value);
                    setCart([]);
                  }}
                  className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Seleccionar almacén</option>
                  {warehouseOptions.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.code} · {warehouse.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={isCreatingCustomer ? 'new-customer-legal-name' : 'sale-customer'}>
                    {isCreatingCustomer ? 'Nuevo cliente' : 'Cliente (opcional)'}
                  </Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-primary"
                    onClick={toggleNewCustomerMode}
                  >
                    {isCreatingCustomer ? (
                      <>
                        <X className="size-3.5" aria-hidden />
                        Usar existente
                      </>
                    ) : (
                      <>
                        <UserPlus className="size-3.5" aria-hidden />
                        Registrar nuevo
                      </>
                    )}
                  </Button>
                </div>

                {isCreatingCustomer ? (
                  <div className="space-y-2.5 rounded-xl border border-border bg-muted/20 p-3">
                    <div className="space-y-1">
                      <Label htmlFor="new-customer-legal-name" className="text-xs">
                        Razón social o nombre *
                      </Label>
                      <Input
                        id="new-customer-legal-name"
                        value={newCustomer.legalName}
                        onChange={(event) =>
                          setNewCustomer((prev) => ({
                            ...prev,
                            legalName: event.target.value,
                          }))
                        }
                        placeholder="Ej. Constructora Andina S.R.L."
                        className="h-9"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label htmlFor="new-customer-tax-id" className="text-xs">
                          NIT / CI
                        </Label>
                        <Input
                          id="new-customer-tax-id"
                          value={newCustomer.taxId}
                          onChange={(event) =>
                            setNewCustomer((prev) => ({
                              ...prev,
                              taxId: event.target.value,
                            }))
                          }
                          placeholder="Opcional"
                          className="h-9"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="new-customer-phone" className="text-xs">
                          Teléfono
                        </Label>
                        <Input
                          id="new-customer-phone"
                          value={newCustomer.phone}
                          onChange={(event) =>
                            setNewCustomer((prev) => ({
                              ...prev,
                              phone: event.target.value,
                            }))
                          }
                          placeholder="Opcional"
                          className="h-9"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label htmlFor="new-customer-trade-name" className="text-xs">
                          Nombre comercial
                        </Label>
                        <Input
                          id="new-customer-trade-name"
                          value={newCustomer.tradeName}
                          onChange={(event) =>
                            setNewCustomer((prev) => ({
                              ...prev,
                              tradeName: event.target.value,
                            }))
                          }
                          placeholder="Opcional"
                          className="h-9"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label htmlFor="new-customer-email" className="text-xs">
                          Correo
                        </Label>
                        <Input
                          id="new-customer-email"
                          type="email"
                          value={newCustomer.email}
                          onChange={(event) =>
                            setNewCustomer((prev) => ({
                              ...prev,
                              email: event.target.value,
                            }))
                          }
                          placeholder="Opcional"
                          className="h-9"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label htmlFor="new-customer-address" className="text-xs">
                        Dirección
                      </Label>
                      <Input
                        id="new-customer-address"
                        value={newCustomer.address}
                        onChange={(event) =>
                          setNewCustomer((prev) => ({
                            ...prev,
                            address: event.target.value,
                          }))
                        }
                        placeholder="Opcional"
                        className="h-9"
                      />
                    </div>
                  </div>
                ) : canReadCustomers ? (
                  <select
                    id="sale-customer"
                    value={customerId}
                    onChange={(event) => setCustomerId(event.target.value)}
                    className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="">Sin cliente registrado</option>
                    {customers.map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.tradeName || customer.legalName}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="rounded-md border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                    Sin acceso a la lista de clientes. Use &ldquo;Registrar nuevo&rdquo; para
                    asociar uno en esta venta.
                  </p>
                )}
              </div>

              {cart.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border px-3 py-7 text-center text-sm text-muted-foreground">
                  Agregue o escanee productos para comenzar.
                </p>
              ) : (
                <div className="space-y-3">
                  {cart.map((item) => (
                    <div
                      key={item.variantId}
                      className="space-y-2.5 rounded-xl border border-border bg-muted/20 p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium">
                            {item.productName}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            SKU {item.sku} · Disp: {item.available}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Quitar ${item.productName}`}
                          onClick={() => removeItem(item.variantId)}
                        >
                          <Trash2 className="size-4" aria-hidden />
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
                              className="size-9"
                              aria-label="Disminuir cantidad"
                              onClick={() =>
                                updateQuantity(item.variantId, item.quantity - 1)
                              }
                            >
                              <Minus className="size-3.5" aria-hidden />
                            </Button>
                            <Input
                              type="number"
                              min={1}
                              max={item.available}
                              value={item.quantity}
                              onChange={(event) =>
                                updateQuantity(
                                  item.variantId,
                                  Number(event.target.value),
                                )
                              }
                              className="h-9 text-center"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="icon-sm"
                              className="size-9"
                              aria-label="Aumentar cantidad"
                              onClick={() =>
                                updateQuantity(item.variantId, item.quantity + 1)
                              }
                            >
                              <Plus className="size-3.5" aria-hidden />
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
                            onChange={(event) =>
                              updatePrice(item.variantId, event.target.value)
                            }
                            className="h-9"
                          />
                          {item.minSalePrice && (
                            <p className="text-[11px] text-muted-foreground">
                              Mínimo: {formatCurrency(Number(item.minSalePrice))}
                            </p>
                          )}
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs">Descuento %</Label>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            step="0.01"
                            value={item.discountPct}
                            onChange={(event) =>
                              updateDiscount(item.variantId, event.target.value)
                            }
                            className="h-9"
                          />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs">Subtotal</Label>
                          <p className="flex h-9 items-center text-sm font-semibold">
                            {formatCurrency(
                              item.quantity *
                                (Number(item.unitPrice) || 0) *
                                (1 - clampDiscount(Number(item.discountPct)) / 100),
                            )}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5 border-t border-border pt-3 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Subtotal</span>
                  <span>{formatCurrency(totals.subtotal)}</span>
                </div>
                <div className="flex justify-between text-base font-bold">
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
                  className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  placeholder="Observaciones de la venta"
                />
              </div>

              <Button
                type="button"
                className="h-11 w-full font-semibold"
                onClick={() => void submitSale()}
                disabled={
                  isSubmitting ||
                  cart.length === 0 ||
                  !warehouseId ||
                  (adminMode && !sellerId)
                }
              >
                <CheckCircle2 className="size-4" aria-hidden />
                {isSubmitting ? 'Registrando…' : 'Registrar venta'}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>

      {cart.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 p-3 shadow-lg backdrop-blur-md xl:hidden">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">
                {totals.totalUnits} unidad(es) · {cart.length} ítem(s)
              </p>
              <p className="text-base font-bold">{formatCurrency(totals.total)}</p>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => void submitSale()}
              disabled={isSubmitting || !warehouseId || (adminMode && !sellerId)}
            >
              {isSubmitting ? 'Registrando…' : 'Registrar venta'}
            </Button>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">
            {adminMode ? 'Últimas ventas' : 'Mis últimas ventas'}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void loadSales(salesPage)}
            disabled={isLoadingSales}
          >
            <RefreshCw
              className={isLoadingSales ? 'animate-spin' : undefined}
              aria-hidden
            />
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
          <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-xs">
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

      {scannerOpen && (
        <SalesBarcodeScannerModal
          onDetected={(code) => void handleBarcodeDetected(code)}
          onClose={() => setScannerOpen(false)}
        />
      )}

      {lightboxProduct && (
        <ProductImageLightbox
          product={lightboxProduct}
          onClose={() => setLightboxProduct(null)}
        />
      )}

      {availabilityModalData && (
        <BranchAvailabilityModal
          modalData={availabilityModalData}
          onClose={() => setAvailabilityModalData(null)}
        />
      )}
    </div>
  );
}