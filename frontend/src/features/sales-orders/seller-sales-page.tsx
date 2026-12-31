"use client";

import NextImage from 'next/image';
import {
  AlertTriangle,
  Banknote,
  Barcode,
  Building2,
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  ShoppingCart,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IScannerControls } from '@zxing/browser';
import { toast } from 'sonner';

import { EditSaleDialog } from './edit-sale-dialog';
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
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
  SalesOrderContext,
  SalesOrderSeller,
  SalesOrderStatus,
} from '@/types/sales';

const PAGE_SIZE = 10;
const CURRENT_ADMIN_SELLER_VALUE = '__CURRENT_ADMIN__';

type PaymentMethod = 'CASH' | 'QR';

interface PaymentQrAccountOption {
  id: string;
  code?: string | null;
  name?: string | null;
  label?: string | null;
  bankName?: string | null;
  bank?: string | null;
  accountHolder?: string | null;
  holderName?: string | null;
  accountNumber?: string | null;
  currency?: string | null;
  qrImageUrl?: string | null;
  imageUrl?: string | null;
  qrUrl?: string | null;
  isActive?: boolean;
  active?: boolean;
}

function getQrLabel(acc: PaymentQrAccountOption): string {
  const base = (acc.name || acc.label || acc.code || 'Cuenta QR').trim();
  const bank = (acc.bankName || acc.bank || '').trim();
  return bank ? `${base} (${bank})` : base;
}

function getQrImageSrc(acc: PaymentQrAccountOption): string {
  return (acc.qrImageUrl || acc.imageUrl || acc.qrUrl || '').trim();
}

function getQrIsActive(acc: PaymentQrAccountOption): boolean {
  if (typeof acc.isActive === 'boolean') return acc.isActive;
  if (typeof acc.active === 'boolean') return acc.active;
  return true;
}

function getBaseOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  const rawApiUrl = (process.env.NEXT_PUBLIC_API_URL || '').trim();
  if (rawApiUrl.startsWith('http://') || rawApiUrl.startsWith('https://')) {
    return rawApiUrl
      .replace(/\/api\/v1\/?$/, '')
      .replace(/\/api\/?$/, '')
      .replace(/\/+$/, '');
  }
  return 'https://test.eumaquimin.com';
}

function toApiUploadsPath(rawPath: string): string {
  const normalizedPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  if (normalizedPath.startsWith('/api/v1/')) {
    return normalizedPath;
  }
  if (normalizedPath.startsWith('/uploads/')) {
    return `/api/v1${normalizedPath}`;
  }
  return `/api/v1${normalizedPath}`;
}

function resolveQrImageUrl(url?: string | null): string {
  const clean = (url || '').trim();
  if (!clean) return '';
  if (
    clean.startsWith('http://') ||
    clean.startsWith('https://') ||
    clean.startsWith('data:') ||
    clean.startsWith('blob:')
  ) {
    return clean;
  }

  return `${getBaseOrigin()}${toApiUploadsPath(clean)}`;
}

function resolveQrFallbackUrl(url?: string | null): string {
  const clean = (url || '').trim();
  if (!clean) return '';
  if (clean.startsWith('http://') || clean.startsWith('https://')) {
    if (clean.includes('/api/v1/uploads/')) {
      return clean.replace('/api/v1/uploads/', '/uploads/');
    }
    return clean.replace('/uploads/', '/api/v1/uploads/');
  }

  const normalizedPath = clean.startsWith('/') ? clean : `/${clean}`;
  const fallbackPath = normalizedPath.startsWith('/api/v1/uploads/')
    ? normalizedPath.replace('/api/v1/uploads/', '/uploads/')
    : normalizedPath;
  return `${getBaseOrigin()}${fallbackPath}`;
}

interface CurrentSessionUser {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  name?: string | null;
  email?: string | null;
  role?: string | { name?: string | null } | null;
}

interface SellerSaleOrderItem extends SalesOrder {
  paidAmount?: string | number;
  balanceDue?: string | number;
  paymentStatus?: 'UNPAID' | 'PARTIAL' | 'PAID';
  payments?: SaleOrderReceiptData['payments'];
}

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

function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sales-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function getCurrentUserDisplayName(user: CurrentSessionUser | null): string {
  if (!user) return 'Administrador';
  const fullName = `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim();
  if (fullName) return fullName;
  if (user.name?.trim()) return user.name.trim();
  if (user.email?.trim()) return user.email.trim();
  return 'Administrador';
}

function getSaleFinancials(sale: SellerSaleOrderItem) {
  const total = Number(sale.total) || 0;
  const paid =
    sale.paidAmount !== undefined
      ? Number(sale.paidAmount) || 0
      : (sale.payments ?? []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const balance =
    sale.balanceDue !== undefined
      ? Math.max(0, Number(sale.balanceDue) || 0)
      : Math.max(0, Number((total - paid).toFixed(2)));
  const discount = (sale.items ?? []).reduce(
    (sum, item) => sum + (Number(item.discountAmount) || 0),
    0,
  );
  return { total, paid, balance, discount };
}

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
  reservedQuantity?: number | string | null;
  warehouse?: {
    id: string;
    code: string;
    name: string;
    branchId: string | null;
    branch?: { id: string; code: string; name: string } | null;
  } | null;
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

interface AvailabilityLocation {
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  branchId: string | null;
  branchCode: string | null;
  branchName: string;
  available: number;
}

interface CartItem {
  variantId: string;
  productName: string;
  sku: string;
  quantity: number;
  unitPrice: string;
  minSalePrice: string;
  discountAmount: string;
  available: number;
}

function stockEntryAvailable(entry: StockEntry): number {
  if (entry.available !== undefined && entry.available !== null) {
    const parsed = Number(entry.available);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }
  const quantity = Number(entry.quantity ?? 0);
  const reserved = Number(entry.reservedQuantity ?? 0);
  if (!Number.isFinite(quantity)) return 0;
  return Math.max(0, quantity - (Number.isFinite(reserved) ? reserved : 0));
}

function lineSubtotal(item: Pick<CartItem, 'quantity' | 'unitPrice'>): number {
  const quantity = Number(item.quantity) || 0;
  const price = Number(item.unitPrice) || 0;
  return Math.max(0, quantity * price);
}

function clampDiscountAmount(value: number, lineTotal: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), Math.max(lineTotal, 0));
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

export function SellerSalesPage({
  adminMode = false,
}: {
  adminMode?: boolean;
} = {}): React.JSX.Element {
  const { can } = usePermissions();
  const canCreate = can('sales.sale.create');
  const canPay = can('sales.sale.pay') || can('sales.sale.authorize');
  const canReadCustomers = can('customers.customer.read');

  const [context, setContext] = useState<SalesOrderContext | null>(null);
  const [contextError, setContextError] = useState<unknown>(null);
  const [isLoadingContext, setIsLoadingContext] = useState(true);
  const [currentUser, setCurrentUser] = useState<CurrentSessionUser | null>(null);

  const [warehouseId, setWarehouseId] = useState('');
  const [sellerId, setSellerId] = useState('');
  const [sellers, setSellers] = useState<SalesOrderSeller[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [isCreatingCustomer, setIsCreatingCustomer] = useState(false);
  const [newCustomer, setNewCustomer] = useState<NewCustomerFormState>(EMPTY_NEW_CUSTOMER);
  const [isRegisteringCustomer, setIsRegisteringCustomer] = useState(false);
  const [notes, setNotes] = useState('');

  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [productError, setProductError] = useState<unknown>(null);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [isScanningLookup, setIsScanningLookup] = useState(false);
  const [lightboxProduct, setLightboxProduct] = useState<Product | null>(null);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [sales, setSales] = useState<SellerSaleOrderItem[]>([]);
  const [salesMeta, setSalesMeta] = useState({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  const [isLoadingSales, setIsLoadingSales] = useState(true);
  const [salesError, setSalesError] = useState<unknown>(null);
  const [salesPage, setSalesPage] = useState(1);

  const [receiptOrder, setReceiptOrder] = useState<SaleOrderReceiptData | null>(null);
  const [paymentOrderTarget, setPaymentOrderTarget] =
    useState<SellerSaleOrderItem | null>(null);
  const [editOrderTarget, setEditOrderTarget] =
    useState<SellerSaleOrderItem | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<SellerSaleOrderItem | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [amountToPayInput, setAmountToPayInput] = useState('');
  const [amountReceivedInput, setAmountReceivedInput] = useState('');
  const [paymentReference, setPaymentReference] = useState('');

  const [qrAccounts, setQrAccounts] = useState<PaymentQrAccountOption[]>([]);
  const [isLoadingQrAccounts, setIsLoadingQrAccounts] = useState(false);
  const [selectedQrAccountId, setSelectedQrAccountId] = useState('');
  const [qrImgStage, setQrImgStage] = useState<'primary' | 'fallback' | 'broken'>('primary');

  const loadQrAccounts = useCallback(async () => {
    setIsLoadingQrAccounts(true);
    try {
      const raw = await apiFetch<
        PaymentQrAccountOption[] | { data?: PaymentQrAccountOption[] }
      >('/payment-qr-accounts');
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
      const activeList = list.filter(getQrIsActive);
      setQrAccounts(activeList);
      setSelectedQrAccountId((prev) => {
        if (prev && activeList.some((acc) => acc.id === prev)) return prev;
        return activeList[0]?.id ?? '';
      });
    } catch {
      setQrAccounts([]);
    } finally {
      setIsLoadingQrAccounts(false);
    }
  }, []);

  const selectedQrAccount = useMemo(
    () => qrAccounts.find((acc) => acc.id === selectedQrAccountId) ?? null,
    [qrAccounts, selectedQrAccountId],
  );

  useEffect(() => {
    setQrImgStage('primary');
  }, [selectedQrAccountId, selectedQrAccount?.qrImageUrl]);

  const openConfirmModal = useCallback(
    (order: SellerSaleOrderItem) => {
      const totalNum = Number(order.total) || 0;
      const formattedTotal = totalNum > 0 ? totalNum.toFixed(2) : '';
      setConfirmTarget(order);
      setPaymentMethod('CASH');
      setAmountToPayInput(formattedTotal);
      setAmountReceivedInput(formattedTotal);
      setPaymentReference('');
      setQrImgStage('primary');
      void loadQrAccounts();
    },
    [loadQrAccounts],
  );

  const closeConfirmModal = useCallback(() => {
    setConfirmTarget(null);
    setPaymentMethod('CASH');
    setAmountToPayInput('');
    setAmountReceivedInput('');
    setPaymentReference('');
    setQrImgStage('primary');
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
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!adminMode) return;
    let cancelled = false;

    apiFetch<CurrentSessionUser | { user?: CurrentSessionUser }>('/auth/me')
      .then((res) => {
        if (cancelled) return;
        const resolved = 'user' in res && res.user ? res.user : (res as CurrentSessionUser);
        if (resolved && resolved.id) {
          setCurrentUser(resolved);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [adminMode]);

  const loadContext = useCallback(async () => {
    setIsLoadingContext(true);
    setContextError(null);
    try {
      const result = await apiFetch<SalesOrderContext>('/sales-orders/context');
      setContext(result);
      if (adminMode) {
        setSellerId((current) => {
          if (current) return current;
          if (result.seller?.id) return result.seller.id;
          return CURRENT_ADMIN_SELLER_VALUE;
        });
      }
      setWarehouseId((current) => {
        if (current) return current;
        const sellerBranchIds = new Set(
          (result.seller?.branches ?? []).map((branch) => branch.id),
        );
        const preferred = result.warehouses.find((warehouse) =>
          sellerBranchIds.has(warehouse.branch.id),
        );
        return preferred?.id ?? result.warehouses[0]?.id ?? '';
      });
    } catch (loadError) {
      setContextError(loadError);
    } finally {
      setIsLoadingContext(false);
    }
  }, [adminMode]);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  useEffect(() => {
    if (!adminMode) return;
    let cancelled = false;

    apiFetch<{ data: SalesOrderSeller[] }>('/sellers?pageSize=100&isActive=true')
      .then((result) => {
        if (!cancelled) {
          setSellers(result.data);
          setSellerId((current) => {
            if (current === CURRENT_ADMIN_SELLER_VALUE) {
              return current;
            }
            if (current && result.data.some((s) => s.id === current)) {
              return current;
            }
            const matchedByUserId = currentUser?.id
              ? result.data.find((s) => s.user?.id === currentUser.id)
              : undefined;
            if (matchedByUserId?.id) {
              return matchedByUserId.id;
            }
            if (context?.seller?.id && result.data.some((s) => s.id === context.seller?.id)) {
              return context.seller.id;
            }
            return CURRENT_ADMIN_SELLER_VALUE;
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSellers([]);
          setSellerId((current) => current || CURRENT_ADMIN_SELLER_VALUE);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [adminMode, context?.seller?.id, currentUser?.id]);

  const isAdminSessionSelected = adminMode && sellerId === CURRENT_ADMIN_SELLER_VALUE;
  const currentAdminName = useMemo(
    () => getCurrentUserDisplayName(currentUser),
    [currentUser],
  );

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
        includeStock: true,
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

  const selectedWarehouse = useMemo(
    () => warehouseOptions.find((warehouse) => warehouse.id === warehouseId) ?? null,
    [warehouseId, warehouseOptions],
  );
  const selectedBranchName = selectedWarehouse?.branch?.name ?? 'la sucursal seleccionada';

  const locationsByVariant = useMemo(() => {
    const map: Record<string, AvailabilityLocation[]> = {};

    for (const product of products) {
      for (const variant of product.variants ?? []) {
        const locations = (variant.stocks ?? [])
          .map((entry): AvailabilityLocation | null => {
            const entryWarehouseId = entry.warehouseId ?? entry.warehouse?.id;
            const available = stockEntryAvailable(entry);
            if (!entryWarehouseId || available <= 0) return null;
            return {
              warehouseId: entryWarehouseId,
              warehouseCode: entry.warehouse?.code ?? '',
              warehouseName: entry.warehouse?.name ?? '',
              branchId: entry.warehouse?.branchId ?? null,
              branchCode: entry.warehouse?.branch?.code ?? null,
              branchName: entry.warehouse?.branch?.name ?? 'Sucursal',
              available,
            };
          })
          .filter((location): location is AvailabilityLocation => location !== null)
          .sort(
            (a, b) =>
              a.branchName.localeCompare(b.branchName) ||
              a.warehouseName.localeCompare(b.warehouseName),
          );

        if (locations.length > 0) {
          map[variant.id] = locations;
        }
      }
    }

    return map;
  }, [products]);

  const stockByVariant = useMemo(() => {
    const map: Record<string, number> = {};
    for (const [variantId, locations] of Object.entries(locationsByVariant)) {
      map[variantId] =
        locations.find((location) => location.warehouseId === warehouseId)?.available ?? 0;
    }
    return map;
  }, [locationsByVariant, warehouseId]);

  const loadSales = useCallback(async (targetPage: number) => {
    setIsLoadingSales(true);
    setSalesError(null);
    try {
      const query = buildQuery({ page: targetPage, pageSize: PAGE_SIZE });
      const result = await apiFetch<PaginatedSalesOrders>(`/sales-orders${query}`);
      setSales(result.data as SellerSaleOrderItem[]);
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
      const gross = lineSubtotal(item);
      const discount = clampDiscountAmount(Number(item.discountAmount), gross);
      return sum + Math.max(0, gross - discount);
    }, 0);
    const totalUnits = cart.reduce(
      (sum, item) => sum + (Number(item.quantity) || 0),
      0,
    );
    return { subtotal, total: subtotal, totalUnits };
  }, [cart]);

  const addVariant = useCallback(
    (
      product: Product,
      variant: ProductVariant,
      location?: AvailabilityLocation,
    ): boolean => {
      if (!variant.isActive) {
        toast.error('La variante está inactiva.');
        return false;
      }
      const targetWarehouseId = location?.warehouseId ?? warehouseId;
      if (!targetWarehouseId) {
        toast.error('Seleccione primero un almacén.');
        return false;
      }

      const available = location?.available ?? stockByVariant[variant.id] ?? 0;
      if (available <= 0) {
        const alternatives = locationsByVariant[variant.id] ?? [];
        const hint =
          alternatives.length > 0
            ? ` Disponible en ${alternatives
                .map((item) => `${item.branchName} (${item.available})`)
                .join(', ')}.`
            : '';
        toast.error(
          `No hay stock de esta variante en ${selectedBranchName}.${hint}`,
        );
        return false;
      }

      if (targetWarehouseId !== warehouseId) {
        const targetLabel = location?.branchName ?? 'otra sucursal';
        if (
          cart.length > 0 &&
          !window.confirm(
            `El carrito actual pertenece a otra sucursal y se vaciará para vender desde ${targetLabel}. ¿Desea continuar?`,
          )
        ) {
          return false;
        }
        setWarehouseId(targetWarehouseId);
        setCart([]);
        toast.info(`Sucursal seleccionada: ${targetLabel}.`);
      }

      setCart((current) => {
        const base = targetWarehouseId === warehouseId ? current : [];
        const existing = base.find((item) => item.variantId === variant.id);
        if (existing) {
          if (existing.quantity >= available) {
            toast.error('La cantidad supera el stock disponible.');
            return base;
          }
          return base.map((item) =>
            item.variantId === variant.id
              ? { ...item, quantity: item.quantity + 1 }
              : item,
          );
        }
        return [
          ...base,
          {
            variantId: variant.id,
            productName: product.name,
            sku: variant.sku,
            quantity: 1,
            unitPrice: variant.salePrice ?? '0',
            minSalePrice: variant.minSalePrice ?? '',
            discountAmount: '0',
            available,
          },
        ];
      });

      toast.success(
        location
          ? `Agregado desde ${location.branchName}: ${product.name} (${variant.sku})`
          : `Agregado: ${product.name} (${variant.sku})`,
      );
      return true;
    },
    [
      cart.length,
      locationsByVariant,
      selectedBranchName,
      stockByVariant,
      warehouseId,
    ],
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
          includeStock: true,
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

  function updateDiscount(variantId: string, discountAmount: string): void {
    setCart((current) =>
      current.map((item) =>
        item.variantId === variantId ? { ...item, discountAmount } : item,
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

  async function handleRegisterCustomerOnly(): Promise<void> {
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

    setIsRegisteringCustomer(true);
    try {
      const created = await apiFetch<Customer>('/customers', {
        method: 'POST',
        body: {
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
        },
      });

      toast.success(
        `Cliente "${created.tradeName || created.legalName}" registrado correctamente.`,
      );
      await loadCustomers();
      if (created?.id) {
        setCustomerId(created.id);
      }
      setNewCustomer(EMPTY_NEW_CUSTOMER);
      setIsCreatingCustomer(false);
    } catch (err) {
      toast.error('No se pudo registrar el cliente', {
        description: getErrorMessage(err),
      });
    } finally {
      setIsRegisteringCustomer(false);
    }
  }

  async function confirmDraftSale(order: SellerSaleOrderItem): Promise<void> {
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
      const confirmed = await apiFetch<SellerSaleOrderItem>(
        `/sales-orders/${order.id}/confirm`,
        {
          method: 'POST',
          idempotencyKey: newIdempotencyKey(),
          body: {
            paymentMethod,
            amount: confirmCalc.validApplied,
            amountReceived:
              paymentMethod === 'CASH' ? confirmCalc.validReceived : confirmCalc.validApplied,
            ...(paymentMethod === 'QR' && selectedQrAccountId
              ? { qrAccountId: selectedQrAccountId }
              : {}),
            ...(paymentReference.trim()
              ? { paymentReference: paymentReference.trim() }
              : {}),
          },
        },
      );

      toast.success(
        `Venta ${order.code} cobrada y confirmada (${formatCurrency(confirmCalc.validApplied)}).`,
      );
      closeConfirmModal();
      setReceiptOrder(confirmed);
      await Promise.all([
        loadContext(),
        loadProducts(),
        loadSales(salesPage),
      ]);
    } catch (err) {
      toast.error('No se pudo cobrar/confirmar la venta', {
        description: getErrorMessage(err),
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
      const updated = await apiFetch<SellerSaleOrderItem>(
        `/sales-orders/${orderId}/payments`,
        {
          method: 'POST',
          idempotencyKey: newIdempotencyKey(),
          body: payload,
        },
      );

      const fin = getSaleFinancials(updated);
      toast.success(
        fin.balance <= 0.009
          ? `Abono registrado · ${updated.code} quedó saldada.`
          : `Abono registrado · Saldo restante: ${formatCurrency(fin.balance)}.`,
      );
      setPaymentOrderTarget(null);
      setReceiptOrder(updated);
      await Promise.all([loadContext(), loadSales(salesPage)]);
    } catch (err) {
      toast.error('No se pudo registrar el abono', {
        description: getErrorMessage(err),
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function submitSale(): Promise<void> {
    if (adminMode && !sellerId) {
      toast.error('Seleccione el vendedor o administrador.');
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

    const getMaxAllowedDiscount = (item: CartItem): number => {
      return lineSubtotal(item);
    };

    const invalidDiscount = cart.find((item) => {
      if (item.discountAmount.trim() === '') return false;
      const amount = Number(item.discountAmount);
      const maxDiscount = getMaxAllowedDiscount(item);
      return !Number.isFinite(amount) || amount < 0 || amount > maxDiscount + 0.0001;
    });
    if (invalidDiscount) {
      const maxAllowed = getMaxAllowedDiscount(invalidDiscount);
      toast.error(
        `El descuento de "${invalidDiscount.sku}" no puede superar ${formatCurrency(maxAllowed)}.`,
      );
      return;
    }

    const explicitSellerId =
      adminMode && sellerId && sellerId !== CURRENT_ADMIN_SELLER_VALUE
        ? sellerId
        : undefined;

    setIsSubmitting(true);
    try {
      await apiFetch('/sales-orders', {
        method: 'POST',
        body: {
          ...(explicitSellerId ? { sellerId: explicitSellerId } : {}),
          warehouseId,
          ...(newCustomerPayload
            ? { newCustomer: newCustomerPayload }
            : { customerId: customerId || null }),
          notes: notes.trim() || null,
          items: cart.map((item) => {
            const gross = lineSubtotal(item);
            return {
              variantId: item.variantId,
              quantity: Number(item.quantity),
              unitPrice: Number(item.unitPrice),
              discountAmount: clampDiscountAmount(
                Number(item.discountAmount),
                gross,
              ),
            };
          }),
        },
      });
      toast.success(
        newCustomerPayload
          ? 'Cliente registrado y venta guardada. Ya puede cobrarla e imprimir el recibo.'
          : 'Venta registrada. Ya puede cobrarla e imprimir su recibo.',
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
        loadProducts(),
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

  const rawQrUrl = selectedQrAccount ? getQrImageSrc(selectedQrAccount) : '';
  const qrImageUrl =
    qrImgStage === 'primary'
      ? resolveQrImageUrl(rawQrUrl)
      : qrImgStage === 'fallback'
        ? resolveQrFallbackUrl(rawQrUrl)
        : '';
  const qrHolder = selectedQrAccount
    ? (selectedQrAccount.accountHolder || selectedQrAccount.holderName || '').trim()
    : '';
  const qrBank = selectedQrAccount
    ? (selectedQrAccount.bankName || selectedQrAccount.bank || '').trim()
    : '';

  return (
    <div className="space-y-6 pb-24 xl:pb-8">
      <PageHeader
        title={adminMode ? 'Registrar venta' : 'Punto de venta'}
        description={
          adminMode
            ? 'Registre una venta a nombre del administrador o de un vendedor, cóbrela y emita su recibo.'
            : 'Busque o escanee códigos de barras, cobre la venta e imprima el recibo directamente.'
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
                : isAdminSessionSelected
                  ? currentAdminName
                  : context?.seller?.code ?? '—'}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {selectedSeller
                ? selectedSeller.code
                : isAdminSessionSelected
                  ? 'Administrador en sesión'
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
        <AlertTitle>Cobro y recibo directo</AlertTitle>
        <AlertDescription>
          Registre la venta y luego use <strong>Cobrar</strong> en la tabla de ventas para
          confirmar el cobro e <strong>imprimir el recibo.</strong>
        </AlertDescription>
      </Alert>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_24rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="space-y-4">
          <div className="space-y-2 rounded-xl border-2 border-blue-500 bg-blue-50/80 p-3.5 shadow-xs dark:border-blue-500/70 dark:bg-blue-950/35 sm:p-4">
            <div className="flex items-center justify-between gap-2">
              <Label
                htmlFor="pos-product-search"
                className="flex items-center gap-1.5 text-sm font-bold text-blue-900 dark:text-blue-200"
              >
                <Search className="size-4 text-blue-700 dark:text-blue-300" aria-hidden />
                Buscar Producto
              </Label>
              <span className="rounded-full bg-blue-600 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                Catálogo
              </span>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-blue-700 dark:text-blue-300"
                  aria-hidden
                />
                <Input
                  id="pos-product-search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && search.trim()) {
                      event.preventDefault();
                      void handleBarcodeDetected(search.trim());
                    }
                  }}
                  placeholder="Buscar por nombre, código, SKU o código de barras..."
                  className="h-11 border-blue-400 bg-white pl-9 text-foreground focus-visible:border-blue-600 focus-visible:ring-blue-500 dark:border-blue-600 dark:bg-slate-950"
                />
              </div>
              <Button
                type="button"
                className="h-11 shrink-0 bg-blue-600 text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500"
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
            <div className="max-h-[29rem] divide-y divide-border overflow-y-auto rounded-xl border border-border bg-card shadow-xs">
              {products.map((product) => (
                <div
                  key={product.id}
                  className="flex flex-col gap-2 px-3.5 py-2.5 transition hover:bg-muted/20"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                      <h3 className="truncate text-sm font-semibold leading-tight text-foreground">
                        {product.name}
                      </h3>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {product.code}
                      </span>
                      {product.description ? (
                        <span className="hidden truncate text-xs text-muted-foreground sm:inline">
                          · {product.description}
                        </span>
                      ) : null}
                    </div>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 shrink-0 gap-1 px-2 text-[11px]"
                      onClick={() => setLightboxProduct(product)}
                      aria-label={`Ver imagen de ${product.name}`}
                    >
                      <ImageIcon className="size-3" aria-hidden />
                      {product.imageUrl ? 'Imagen' : 'Sin img'}
                    </Button>
                  </div>

                  {product.variants.length === 0 ? (
                    <p className="rounded-md bg-muted/50 px-2.5 py-1.5 text-xs text-muted-foreground">
                      El producto no tiene variantes disponibles.
                    </p>
                  ) : (
                    <div className="divide-y divide-border/60 rounded-lg border border-border/80 bg-background">
                      {product.variants.map((variant) => {
                        const available = stockByVariant[variant.id] ?? 0;
                        const priceNum = Number(variant.salePrice ?? 0);
                        const allLocations = locationsByVariant[variant.id] ?? [];
                        const otherLocations = allLocations.filter(
                          (location) => location.warehouseId !== warehouseId,
                        );
                        const unitSymbol = variant.unitOfMeasure?.symbol ?? '';

                        return (
                          <div
                            key={variant.id}
                            className="flex flex-col gap-1.5 px-2.5 py-1.5 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm">
                                <span className="font-medium">{variant.name}</span>
                                <span className="text-xs text-muted-foreground">
                                  · {variant.sku}
                                </span>
                                <span
                                  className={`text-xs ${
                                    available > 0
                                      ? 'font-medium text-emerald-700 dark:text-emerald-400'
                                      : 'text-destructive'
                                  }`}
                                >
                                  · {selectedBranchName}: {available}
                                  {unitSymbol ? ` ${unitSymbol}` : ''}
                                </span>
                                {variant.salePrice != null &&
                                  variant.salePrice !== '' && (
                                    <span className="text-xs font-semibold text-foreground">
                                      · {formatCurrency(priceNum)}
                                    </span>
                                  )}
                              </div>

                              {otherLocations.length > 0 ? (
                                <div className="flex flex-wrap items-center gap-1">
                                  <span className="text-[11px] text-muted-foreground">
                                    Otras sucursales:
                                  </span>
                                  {otherLocations.map((location) => (
                                    <button
                                      key={location.warehouseId}
                                      type="button"
                                      onClick={() =>
                                        addVariant(product, variant, location)
                                      }
                                      title={`Agregar desde ${location.branchName}`}
                                      className="inline-flex max-w-full items-center gap-1 rounded-md border border-primary/30 bg-primary/5 px-1.5 py-0.5 text-left text-[11px] font-medium text-primary transition hover:bg-primary/10"
                                    >
                                      <Building2
                                        className="size-3 shrink-0"
                                        aria-hidden
                                      />
                                      <span className="truncate">
                                        {location.branchName}: {location.available}
                                        {unitSymbol ? ` ${unitSymbol}` : ''}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              ) : null}
                            </div>

                            {available > 0 ? (
                              <Button
                                type="button"
                                size="sm"
                                className="h-7 shrink-0 self-end px-2.5 text-xs sm:self-center"
                                disabled={!variant.isActive}
                                onClick={() => addVariant(product, variant)}
                              >
                                <Plus className="size-3.5" aria-hidden />
                                Agregar
                              </Button>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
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
                    <option value={CURRENT_ADMIN_SELLER_VALUE}>
                      ADMIN · {currentAdminName}
                    </option>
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
                <Label htmlFor="sale-warehouse">Sucursal / almacén</Label>
                <select
                  id="sale-warehouse"
                  value={warehouseId}
                  onChange={(event) => {
                    const nextWarehouseId = event.target.value;
                    if (nextWarehouseId === warehouseId) return;
                    if (
                      cart.length > 0 &&
                      !window.confirm(
                        'Cambiar de sucursal vaciará el carrito actual. ¿Desea continuar?',
                      )
                    ) {
                      return;
                    }
                    setWarehouseId(nextWarehouseId);
                    setCart([]);
                  }}
                  className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Seleccionar almacén</option>
                  {warehouseOptions.map((warehouse) => (
                    <option key={warehouse.id} value={warehouse.id}>
                      {warehouse.branch?.name ?? 'Sucursal'} · {warehouse.name}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  Puede vender desde cualquier sucursal. El stock se descuenta del
                  almacén seleccionado.
                </p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor={
                      isCreatingCustomer ? 'new-customer-legal-name' : 'sale-customer'
                    }
                  >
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

                    <Button
                      type="button"
                      size="sm"
                      className="h-9 w-full font-semibold"
                      onClick={() => void handleRegisterCustomerOnly()}
                      disabled={isRegisteringCustomer || !newCustomer.legalName.trim()}
                    >
                      {isRegisteringCustomer ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden />
                      ) : (
                        <UserPlus className="size-3.5" aria-hidden />
                      )}
                      {isRegisteringCustomer ? 'Registrando cliente…' : 'Registrar'}
                    </Button>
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
                <p className="rounded-xl border border-dashed border-border px-3 py-5 text-center text-sm text-muted-foreground">
                  Agregue o escanee productos para comenzar.
                </p>
              ) : (
                <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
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
                          <Label className="text-xs">Descuento (Bs)</Label>
                          <Input
                            type="number"
                            min={0}
                            max={lineSubtotal(item)}
                            step="0.01"
                            value={item.discountAmount}
                            onChange={(event) =>
                              updateDiscount(item.variantId, event.target.value)
                            }
                            className="h-9"
                          />
                          <p className="text-[11px] text-muted-foreground">
                            Máx. desc.:{' '}
                            {formatCurrency(
                              item.minSalePrice &&
                                Number(item.minSalePrice) > 0 &&
                                Number(item.minSalePrice) < (Number(item.unitPrice) || 0)
                                ? Math.max(
                                    0,
                                    ((Number(item.unitPrice) || 0) -
                                      Number(item.minSalePrice)) *
                                      Math.max(1, Number(item.quantity) || 1),
                                  )
                                : lineSubtotal(item),
                            )}
                          </p>
                        </div>

                        <div className="space-y-1">
                          <Label className="text-xs">Subtotal</Label>
                          <p className="flex h-9 items-center text-sm font-semibold">
                            {formatCurrency(
                              Math.max(
                                0,
                                lineSubtotal(item) -
                                  clampDiscountAmount(
                                    Number(item.discountAmount),
                                    lineSubtotal(item),
                                  ),
                              ),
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
          <div className="flex items-center gap-2">
            <ExportExcelButton
              path="/sales-orders/export"
              fallbackFilename="ventas.xlsx"
              size="sm"
            />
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
                  <TableHead className="text-right">Saldo</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sales.map((sale) => {
                  const fin = getSaleFinancials(sale);
                  return (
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
                        <span className="block">{formatCurrency(fin.total)}</span>
                        {fin.discount > 0.009 ? (
                          <span className="block text-xs font-normal text-amber-700 dark:text-amber-400">
                            Descuento: {formatCurrency(fin.discount)}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right">
                        {sale.status === 'CONFIRMED' ? (
                          <span
                            className={
                              fin.balance > 0.009
                                ? 'font-semibold text-amber-700 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }
                          >
                            {formatCurrency(fin.balance)}
                          </span>
                        ) : (
                          '—'
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1.5">
                          {sale.status === 'DRAFT' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setEditOrderTarget(sale)}
                            >
                              <Pencil className="size-3.5" aria-hidden />
                              Editar
                            </Button>
                          ) : null}
                          {sale.status === 'DRAFT' && canPay ? (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => openConfirmModal(sale)}
                            >
                              <CheckCircle2 className="size-3.5" aria-hidden />
                              Cobrar
                            </Button>
                          ) : null}
                          {sale.status === 'CONFIRMED' &&
                          fin.balance > 0.009 &&
                          canPay ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => setPaymentOrderTarget(sale)}
                            >
                              <Wallet className="size-3.5" aria-hidden />
                              Abonar
                            </Button>
                          ) : null}
                          {sale.status === 'CONFIRMED' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setReceiptOrder(sale)}
                            >
                              <Printer className="size-3.5" aria-hidden />
                              Recibo
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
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

      <Dialog
        open={confirmTarget !== null}
        onOpenChange={(open) => !open && closeConfirmModal()}
      >
        <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Cobrar y confirmar venta</DialogTitle>
            <DialogDescription>
              Registre el cobro total o a cuenta de {confirmTarget?.code ?? 'la venta'} y
              emita el recibo para el cliente.
            </DialogDescription>
          </DialogHeader>

          {confirmTarget ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-xl border border-border bg-muted/30 px-4 py-3">
                <div className="text-xs text-muted-foreground">
                  <p className="font-medium text-foreground">{confirmTarget.code}</p>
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
                      if (qrAccounts.length === 0 && !isLoadingQrAccounts) {
                        void loadQrAccounts();
                      }
                    }}
                  >
                    <QrCode className="size-4" aria-hidden />
                    QR
                  </Button>
                </div>
              </div>

              {paymentMethod === 'CASH' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="seller-amount-to-pay">Monto a cobrar</Label>
                      <button
                        type="button"
                        className="text-[11px] font-medium text-primary hover:underline"
                        onClick={() => {
                          const full = confirmCalc.orderTotal.toFixed(2);
                          setAmountToPayInput(full);
                          setAmountReceivedInput(full);
                        }}
                      >
                        Total
                      </button>
                    </div>
                    <Input
                      id="seller-amount-to-pay"
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={confirmCalc.orderTotal}
                      value={amountToPayInput}
                      onChange={(event) => {
                        setAmountToPayInput(event.target.value);
                        setAmountReceivedInput(event.target.value);
                      }}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="seller-payment-received">Efectivo recibido</Label>
                    <Input
                      id="seller-payment-received"
                      type="number"
                      step="0.01"
                      min={0}
                      value={amountReceivedInput}
                      onChange={(event) => setAmountReceivedInput(event.target.value)}
                    />
                  </div>
                </div>
              ) : (
                <div className="space-y-3.5">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="seller-qr-amount-to-pay">Monto a cobrar</Label>
                        <button
                          type="button"
                          className="text-[11px] font-medium text-primary hover:underline"
                          onClick={() =>
                            setAmountToPayInput(confirmCalc.orderTotal.toFixed(2))
                          }
                        >
                          Total
                        </button>
                      </div>
                      <Input
                        id="seller-qr-amount-to-pay"
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={confirmCalc.orderTotal}
                        value={amountToPayInput}
                        onChange={(event) => setAmountToPayInput(event.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="seller-payment-ref">Referencia QR (opcional)</Label>
                      <Input
                        id="seller-payment-ref"
                        value={paymentReference}
                        onChange={(event) => setPaymentReference(event.target.value)}
                        placeholder="Ej. QR-1024"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="seller-qr-account-select">Cuenta QR</Label>
                    {isLoadingQrAccounts ? (
                      <div className="h-10 animate-pulse rounded-md border border-border bg-muted/40" />
                    ) : qrAccounts.length > 0 ? (
                      <select
                        id="seller-qr-account-select"
                        value={selectedQrAccountId}
                        onChange={(event) => setSelectedQrAccountId(event.target.value)}
                        className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {qrAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {getQrLabel(acc)}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <p className="rounded-lg border border-amber-300/70 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/30 dark:text-amber-200">
                        No hay cuentas QR activas configuradas. Cárguelas en la gestión de
                        Cuentas QR.
                      </p>
                    )}
                  </div>

                  {selectedQrAccount ? (
                    <div className="flex flex-col items-center rounded-xl border border-border bg-muted/25 p-4 text-center">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        Escanear para cobrar {formatCurrency(confirmCalc.validApplied)}
                      </p>

                      {qrImageUrl && qrImgStage !== 'broken' ? (
                        <img
                          key={`${selectedQrAccount.id}-${qrImgStage}`}
                          src={qrImageUrl}
                          alt={`QR ${getQrLabel(selectedQrAccount)}`}
                          onError={() =>
                            setQrImgStage((prev) =>
                              prev === 'primary' ? 'fallback' : 'broken',
                            )
                          }
                          className="mt-2.5 h-44 w-44 rounded-xl border border-border bg-white object-contain p-2 shadow-2xs"
                        />
                      ) : (
                        <div className="mt-2.5 flex h-44 w-44 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-background text-muted-foreground">
                          <QrCode className="size-9" aria-hidden />
                          <span className="mt-1.5 px-2 text-xs">
                            {rawQrUrl
                              ? 'No se pudo cargar la imagen del QR'
                              : 'Esta cuenta QR no tiene imagen cargada'}
                          </span>
                        </div>
                      )}

                      <p className="mt-2.5 text-sm font-semibold text-foreground">
                        {getQrLabel(selectedQrAccount)}
                      </p>
                      {(qrHolder || qrBank || selectedQrAccount.accountNumber) && (
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {[
                            qrHolder && `Titular: ${qrHolder}`,
                            qrBank,
                            selectedQrAccount.accountNumber &&
                              `Cta: ${selectedQrAccount.accountNumber}`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}
                    </div>
                  ) : null}
                </div>
              )}

              <div className="space-y-1.5 rounded-xl border border-border bg-muted/20 p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Saldo pendiente tras cobro</span>
                  <span className="font-bold">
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

              {confirmCalc.missingCustomerForCredit ? (
                <p className="text-xs font-medium text-destructive">
                  Asigne un cliente a la venta para poder dejar saldo a cuenta.
                </p>
              ) : null}
              {confirmCalc.isInsufficientCash ? (
                <p className="text-xs font-medium text-destructive">
                  El efectivo recibido debe ser igual o mayor al monto a cobrar.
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
              onClick={() => confirmTarget && void confirmDraftSale(confirmTarget)}
              disabled={isSubmitting || !confirmTarget || !confirmCalc.canConfirm}
            >
              {isSubmitting ? 'Procesando…' : 'Cobrar y emitir recibo'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <EditSaleDialog
        order={editOrderTarget}
        onClose={() => setEditOrderTarget(null)}
        onSaved={async () => {
          setEditOrderTarget(null);
          await Promise.all([
            loadContext(),
            loadProducts(),
            loadSales(salesPage),
          ]);
        }}
      />

      <RegisterPaymentDialog
        order={paymentOrderTarget}
        submitting={isSubmitting}
        onClose={() => setPaymentOrderTarget(null)}
        onSubmit={handleRegisterPayment}
      />

      <SaleReceiptDialog
        order={receiptOrder}
        onClose={() => setReceiptOrder(null)}
      />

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
    </div>
  );
}
