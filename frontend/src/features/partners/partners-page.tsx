'use client';
import {
  AlertTriangle,
  ArrowDownLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  HandCoins,
  Loader2,
  Package,
  Pencil,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  TrendingUp,
  UserRound,
  UsersRound,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
  type JSX,
} from 'react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { ExportExcelButton } from '@/components/shared/export-excel-button';
import { ForbiddenState } from '@/components/shared/forbidden-state';
import { PageSkeleton, TableSkeleton } from '@/components/shared/loading-state';
import { PageHeader } from '@/components/shared/page-header';
import { StatusBadge } from '@/components/shared/status-badge';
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
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import type {
  CreatePartnerSettlementPayload,
  CreatePartnerWithdrawalPayload,
  Partner,
  PartnerGlobalSummary,
  PartnerList,
  PartnerPaymentMethod,
  PartnerPeriodSalesReport,
  PartnerPeriodType,
  PartnerProductPurchase,
  PartnerProductPurchaseList,
  PartnerPurchaseProduct,
  PartnerPurchaseProductVariant,
  PartnerPurchaseSummary,
  PartnerSettlementList,
  PartnerSettlementView,
  PartnerStatus,
  PartnerWithdrawalList,
  PartnerWithdrawalView,
  PurchaseForm,
  SupplierOption,
} from '@/types/partners';

const PAGE_SIZE = 15;
const PURCHASE_PAGE_SIZE = 8;
const OPERATIONS_PAGE_SIZE = 8;

const selectClass =
  'h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

type PartnerFormState = {
  fullName: string;
  documentType: string;
  documentNumber: string;
  email: string;
  phone: string;
  joinedAt: string;
  committedCapital: string;
  notes: string;
};

const EMPTY_PARTNER_FORM: PartnerFormState = {
  fullName: '',
  documentType: '',
  documentNumber: '',
  email: '',
  phone: '',
  joinedAt: '',
  committedCapital: '',
  notes: '',
};

type OperationsTab = 'sales' | 'settlements' | 'withdrawals';

type PeriodFormState = {
  periodType: PartnerPeriodType;
  anchorDate: string;
  from: string;
  to: string;
  sharePct: string;
};

type SettlementFormState = {
  paymentMethod: PartnerPaymentMethod;
  reference: string;
  notes: string;
};

type WithdrawalFormState = {
  amount: string;
  reason: string;
  withdrawalDate: string;
  paymentMethod: PartnerPaymentMethod;
  reference: string;
  notes: string;
};

function todayInputValue(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}

function emptyPurchaseForm(): PurchaseForm {
  return {
    productId: '',
    variantId: '',
    supplierId: '',
    quantity: '1',
    unitCost: '',
    expectedSalePrice: '',
    purchaseDate: todayInputValue(),
    reference: '',
    notes: '',
  };
}

function emptyPeriodForm(): PeriodFormState {
  const today = todayInputValue();
  return {
    periodType: 'DAY',
    anchorDate: today,
    from: today,
    to: today,
    sharePct: '100',
  };
}

function emptySettlementForm(): SettlementFormState {
  return {
    paymentMethod: 'CASH',
    reference: '',
    notes: '',
  };
}

function emptyWithdrawalForm(): WithdrawalFormState {
  return {
    amount: '',
    reason: '',
    withdrawalDate: todayInputValue(),
    paymentMethod: 'CASH',
    reference: '',
    notes: '',
  };
}

function toNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatMoney(value: number | string | null | undefined): string {
  const parsed = toNumber(value);
  if (parsed === null) {
    return typeof value === 'string' && value.trim() ? value : '—';
  }
  return formatCurrency(parsed);
}

function formatPercent(value: number | string | null | undefined): string {
  const parsed = toNumber(value);
  if (parsed === null) {
    return typeof value === 'string' && value.trim() ? value : '—';
  }
  return `${formatNumber(Math.round(parsed * 100) / 100)} %`;
}

function formatPeriodLabel(periodType: string): string {
  switch (periodType) {
    case 'DAY':
      return 'Día';
    case 'WEEK':
      return 'Semana';
    case 'MONTH':
      return 'Mes';
    case 'CUSTOM':
      return 'Personalizado';
    default:
      return periodType;
  }
}

function formatPaymentMethodLabel(method: string): string {
  switch (method) {
    case 'CASH':
      return 'Efectivo';
    case 'QR':
      return 'QR';
    case 'TRANSFER':
      return 'Transferencia';
    default:
      return method;
  }
}

function listFromPayload<T>(payload: unknown): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (!payload || typeof payload !== 'object') return [];
  const record = payload as { data?: T[]; rows?: T[]; items?: T[] };
  return record.data ?? record.rows ?? record.items ?? [];
}

function productVariantOf(
  product: PartnerPurchaseProduct | undefined,
  variantId: string,
): PartnerPurchaseProductVariant | undefined {
  return product?.variants?.find((variant) => variant.id === variantId);
}

function purchasePriceContext(
  product: PartnerPurchaseProduct | undefined,
  variant: PartnerPurchaseProductVariant | undefined,
): { unitCost: string; salePrice: string } {
  const unitCost = variant?.purchasePrice ?? product?.purchasePrice ?? '';
  const salePrice = variant?.salePrice ?? product?.salePrice ?? '';
  return {
    unitCost: unitCost === null ? '' : String(unitCost),
    salePrice: salePrice === null ? '' : String(salePrice),
  };
}

function buildPurchasePayload(form: PurchaseForm, editing: boolean) {
  return {
    productId: form.productId,
    variantId: form.variantId || (editing ? null : undefined),
    supplierId: form.supplierId || (editing ? null : undefined),
    quantity: Number(form.quantity),
    unitCost: Number(form.unitCost),
    expectedSalePrice:
      form.expectedSalePrice.trim() === ''
        ? undefined
        : Number(form.expectedSalePrice),
    purchaseDate: form.purchaseDate,
    reference: form.reference.trim() || (editing ? null : undefined),
    notes: form.notes.trim() || (editing ? null : undefined),
  };
}

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
}): JSX.Element {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {label}
          </p>
          <p className="mt-2 truncate text-2xl font-bold tracking-tight text-foreground">
            {value}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
        </div>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-5" aria-hidden />
        </span>
      </div>
    </div>
  );
}

export function PartnersPage(): JSX.Element {
  const { can, canViewFinancial } = usePermissions();

  const canRead = can('partners.partner.read');
  const canCreate = can('partners.partner.create');
  const canUpdate = can('partners.partner.update');
  const canDelete = can('partners.partner.delete');
  const canAuthorize = can('partners.partner.authorize');
  const canReadProducts = can('products.product.read');
  const canReadSuppliers = can('suppliers.supplier.read');

  const [partners, setPartners] = useState<Partner[]>([]);
  const [meta, setMeta] = useState({
    page: 1,
    pageSize: PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  const [globalSummary, setGlobalSummary] = useState<PartnerGlobalSummary | null>(
    null,
  );

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | PartnerStatus>('all');

  const [loading, setLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const [partnerDialogOpen, setPartnerDialogOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState<Partner | null>(null);
  const [partnerForm, setPartnerForm] =
    useState<PartnerFormState>(EMPTY_PARTNER_FORM);
  const [partnerSaving, setPartnerSaving] = useState(false);
  const [partnerFormError, setPartnerFormError] = useState('');

  const [selectedPartner, setSelectedPartner] = useState<Partner | null>(null);
  const [purchasesOpen, setPurchasesOpen] = useState(false);
  const [purchases, setPurchases] = useState<PartnerProductPurchase[]>([]);
  const [purchaseMeta, setPurchaseMeta] = useState({
    page: 1,
    pageSize: PURCHASE_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  const [purchaseSummary, setPurchaseSummary] =
    useState<PartnerPurchaseSummary | null>(null);
  const [purchasePage, setPurchasePage] = useState(1);
  const [purchaseSearch, setPurchaseSearch] = useState('');
  const [debouncedPurchaseSearch, setDebouncedPurchaseSearch] = useState('');
  const [purchasesLoading, setPurchasesLoading] = useState(false);
  const [purchasesError, setPurchasesError] = useState<unknown>(null);

  const [purchaseFormOpen, setPurchaseFormOpen] = useState(false);
  const [editingPurchase, setEditingPurchase] =
    useState<PartnerProductPurchase | null>(null);
  const [purchaseForm, setPurchaseForm] =
    useState<PurchaseForm>(emptyPurchaseForm);
  const [purchaseSaving, setPurchaseSaving] = useState(false);
  const [purchaseFormError, setPurchaseFormError] = useState('');

  const [catalogProducts, setCatalogProducts] = useState<PartnerPurchaseProduct[]>(
    [],
  );
  const [catalogSuppliers, setCatalogSuppliers] = useState<SupplierOption[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);

  // Modal de Ventas del período, Liquidaciones y Retiros
  const [operationsPartner, setOperationsPartner] = useState<Partner | null>(
    null,
  );
  const [operationsOpen, setOperationsOpen] = useState(false);
  const [operationsTab, setOperationsTab] = useState<OperationsTab>('sales');
  const [periodForm, setPeriodForm] = useState<PeriodFormState>(emptyPeriodForm);
  const [periodReport, setPeriodReport] =
    useState<PartnerPeriodSalesReport | null>(null);
  const [periodLoading, setPeriodLoading] = useState(false);
  const [periodError, setPeriodError] = useState<unknown>(null);

  const [settlementForm, setSettlementForm] = useState<SettlementFormState>(
    emptySettlementForm,
  );
  const [settlementSaving, setSettlementSaving] = useState(false);
  const [settlementFormError, setSettlementFormError] = useState('');
  const [settlements, setSettlements] = useState<PartnerSettlementView[]>([]);
  const [settlementsMeta, setSettlementsMeta] = useState({
    page: 1,
    pageSize: OPERATIONS_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  const [settlementsPage, setSettlementsPage] = useState(1);
  const [settlementsLoading, setSettlementsLoading] = useState(false);
  const [settlementsError, setSettlementsError] = useState<unknown>(null);

  const [withdrawalForm, setWithdrawalForm] = useState<WithdrawalFormState>(
    emptyWithdrawalForm,
  );
  const [withdrawalSaving, setWithdrawalSaving] = useState(false);
  const [withdrawalFormError, setWithdrawalFormError] = useState('');
  const [withdrawals, setWithdrawals] = useState<PartnerWithdrawalView[]>([]);
  const [withdrawalsMeta, setWithdrawalsMeta] = useState({
    page: 1,
    pageSize: OPERATIONS_PAGE_SIZE,
    total: 0,
    totalPages: 0,
  });
  const [withdrawalsPage, setWithdrawalsPage] = useState(1);
  const [withdrawalsLoading, setWithdrawalsLoading] = useState(false);
  const [withdrawalsError, setWithdrawalsError] = useState<unknown>(null);

  const loadPartners = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = buildQuery({
        page,
        pageSize: PAGE_SIZE,
        search: debouncedSearch || undefined,
        status: statusFilter === 'all' ? undefined : statusFilter,
      });
      const result = await apiFetch<PartnerList>(`/partners${query}`);
      setPartners(result.data);
      setMeta(result.meta);
    } catch (loadError) {
      setError(loadError);
      setPartners([]);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, statusFilter]);

  const loadSummary = useCallback(async () => {
    setSummaryLoading(true);
    try {
      const result = await apiFetch<PartnerGlobalSummary>('/partners/summary');
      setGlobalSummary(result);
    } catch {
      setGlobalSummary(null);
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPartners();
  }, [loadPartners]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedPurchaseSearch(purchaseSearch.trim());
      setPurchasePage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [purchaseSearch]);

  const loadCatalog = useCallback(async () => {
    if (!canReadProducts) return;
    setCatalogLoading(true);
    try {
      const [productResponse, supplierResponse] = await Promise.all([
        apiFetch<unknown>('/products?page=1&pageSize=100'),
        canReadSuppliers
          ? apiFetch<unknown>('/suppliers?page=1&pageSize=100&status=ACTIVE')
          : Promise.resolve({ data: [] }),
      ]);
      setCatalogProducts(listFromPayload<PartnerPurchaseProduct>(productResponse));
      setCatalogSuppliers(listFromPayload<SupplierOption>(supplierResponse));
    } catch (catalogError) {
      toast.error('No se pudo cargar el catálogo de productos', {
        description: getErrorMessage(catalogError),
      });
      setCatalogProducts([]);
      setCatalogSuppliers([]);
    } finally {
      setCatalogLoading(false);
    }
  }, [canReadProducts, canReadSuppliers]);

  const loadPurchases = useCallback(
    async (partnerId: string, targetPage: number, term: string) => {
      setPurchasesLoading(true);
      setPurchasesError(null);
      try {
        const query = buildQuery({
          page: targetPage,
          pageSize: PURCHASE_PAGE_SIZE,
          search: term || undefined,
        });
        const result = await apiFetch<PartnerProductPurchaseList>(
          `/partners/${partnerId}/product-purchases${query}`,
        );
        setPurchases(result.data);
        setPurchaseMeta(result.meta);
        setPurchaseSummary(result.summary);
      } catch (loadError) {
        setPurchasesError(loadError);
        setPurchases([]);
        setPurchaseSummary(null);
      } finally {
        setPurchasesLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!purchasesOpen || !selectedPartner) return;
    const timer = window.setTimeout(() => {
      void loadPurchases(
        selectedPartner.id,
        purchasePage,
        debouncedPurchaseSearch,
      );
    }, 250);
    return () => window.clearTimeout(timer);
  }, [
    purchasesOpen,
    selectedPartner,
    purchasePage,
    debouncedPurchaseSearch,
    loadPurchases,
  ]);

  const buildPeriodQueryString = useCallback((state: PeriodFormState): string => {
    const sharePct = toNumber(state.sharePct);
    return buildQuery({
      periodType: state.periodType,
      anchorDate:
        state.periodType !== 'CUSTOM' ? state.anchorDate || undefined : undefined,
      from: state.periodType === 'CUSTOM' ? state.from || undefined : undefined,
      to: state.periodType === 'CUSTOM' ? state.to || undefined : undefined,
      sharePct: sharePct !== null ? sharePct : undefined,
    });
  }, []);

  const loadPeriodSales = useCallback(
    async (partnerId: string, state: PeriodFormState) => {
      setPeriodLoading(true);
      setPeriodError(null);
      try {
        const query = buildPeriodQueryString(state);
        const result = await apiFetch<PartnerPeriodSalesReport>(
          `/partners/${partnerId}/product-sales${query}`,
        );
        setPeriodReport(result);
      } catch (loadError) {
        setPeriodError(loadError);
        setPeriodReport(null);
      } finally {
        setPeriodLoading(false);
      }
    },
    [buildPeriodQueryString],
  );

  const loadSettlements = useCallback(
    async (partnerId: string, targetPage: number) => {
      setSettlementsLoading(true);
      setSettlementsError(null);
      try {
        const query = buildQuery({
          page: targetPage,
          pageSize: OPERATIONS_PAGE_SIZE,
        });
        const result = await apiFetch<PartnerSettlementList>(
          `/partners/${partnerId}/settlements${query}`,
        );
        setSettlements(result.data);
        setSettlementsMeta(result.meta);
      } catch (loadError) {
        setSettlementsError(loadError);
        setSettlements([]);
      } finally {
        setSettlementsLoading(false);
      }
    },
    [],
  );

  const loadWithdrawals = useCallback(
    async (partnerId: string, targetPage: number) => {
      setWithdrawalsLoading(true);
      setWithdrawalsError(null);
      try {
        const query = buildQuery({
          page: targetPage,
          pageSize: OPERATIONS_PAGE_SIZE,
        });
        const result = await apiFetch<PartnerWithdrawalList>(
          `/partners/${partnerId}/withdrawals${query}`,
        );
        setWithdrawals(result.data);
        setWithdrawalsMeta(result.meta);
      } catch (loadError) {
        setWithdrawalsError(loadError);
        setWithdrawals([]);
      } finally {
        setWithdrawalsLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!operationsOpen || !operationsPartner) return;
    void loadPeriodSales(operationsPartner.id, periodForm);
    void loadSettlements(operationsPartner.id, settlementsPage);
    void loadWithdrawals(operationsPartner.id, withdrawalsPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [operationsOpen, operationsPartner?.id]);

  useEffect(() => {
    if (!operationsOpen || !operationsPartner) return;
    void loadSettlements(operationsPartner.id, settlementsPage);
  }, [operationsOpen, operationsPartner, settlementsPage, loadSettlements]);

  useEffect(() => {
    if (!operationsOpen || !operationsPartner) return;
    void loadWithdrawals(operationsPartner.id, withdrawalsPage);
  }, [operationsOpen, operationsPartner, withdrawalsPage, loadWithdrawals]);

  const selectedCatalogProduct = useMemo(
    () => catalogProducts.find((product) => product.id === purchaseForm.productId),
    [catalogProducts, purchaseForm.productId],
  );
  const purchaseTotalPreview = useMemo(() => {
    const quantity = toNumber(purchaseForm.quantity) ?? 0;
    const unitCost = toNumber(purchaseForm.unitCost) ?? 0;
    return quantity * unitCost;
  }, [purchaseForm.quantity, purchaseForm.unitCost]);
  const purchaseProfitPreview = useMemo(() => {
    const quantity = toNumber(purchaseForm.quantity) ?? 0;
    const salePrice = toNumber(purchaseForm.expectedSalePrice) ?? 0;
    return salePrice * quantity - purchaseTotalPreview;
  }, [
    purchaseForm.quantity,
    purchaseForm.expectedSalePrice,
    purchaseTotalPreview,
  ]);

  if (!canRead) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Socios"
          description="Capital, productos adquiridos y ganancias estimadas por socio."
          icon={UsersRound}
        />
        <ForbiddenState />
      </div>
    );
  }

  function openCreatePartner(): void {
    setEditingPartner(null);
    setPartnerForm(EMPTY_PARTNER_FORM);
    setPartnerFormError('');
    setPartnerDialogOpen(true);
  }

  function openEditPartner(partner: Partner): void {
    setEditingPartner(partner);
    setPartnerForm({
      fullName: partner.fullName,
      documentType: partner.documentType ?? '',
      documentNumber: partner.documentNumber ?? '',
      email: partner.email ?? '',
      phone: partner.phone ?? '',
      joinedAt: partner.joinedAt ? partner.joinedAt.slice(0, 10) : '',
      committedCapital:
        partner.committedCapital === null
          ? ''
          : String(partner.committedCapital),
      notes: partner.notes ?? '',
    });
    setPartnerFormError('');
    setPartnerDialogOpen(true);
  }

  async function savePartner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fullName = partnerForm.fullName.trim();
    if (fullName.length < 2) {
      setPartnerFormError('Escribe el nombre completo del socio.');
      return;
    }

    const capital = toNumber(partnerForm.committedCapital);
    if (
      partnerForm.committedCapital.trim() !== '' &&
      (capital === null || capital < 0)
    ) {
      setPartnerFormError('El capital comprometido debe ser un número mayor o igual a cero.');
      return;
    }

    const editing = Boolean(editingPartner);
    const cleaned = {
      documentType: partnerForm.documentType.trim() || (editing ? null : undefined),
      documentNumber:
        partnerForm.documentNumber.trim() || (editing ? null : undefined),
      email: partnerForm.email.trim() || (editing ? null : undefined),
      phone: partnerForm.phone.trim() || (editing ? null : undefined),
      joinedAt: partnerForm.joinedAt || (editing ? null : undefined),
      notes: partnerForm.notes.trim() || (editing ? null : undefined),
    };

    setPartnerSaving(true);
    setPartnerFormError('');
    try {
      if (editingPartner) {
        await apiFetch(`/partners/${editingPartner.id}`, {
          method: 'PATCH',
          body: {
            fullName,
            committedCapital: capital ?? 0,
            ...cleaned,
          },
        });
        toast.success('Socio actualizado correctamente.');
      } else {
        await apiFetch('/partners', {
          method: 'POST',
          body: {
            fullName,
            committedCapital: capital ?? 0,
            ...cleaned,
          },
        });
        toast.success('Socio registrado correctamente.');
      }
      setPartnerDialogOpen(false);
      setEditingPartner(null);
      await Promise.all([loadPartners(), loadSummary()]);
    } catch (saveError) {
      setPartnerFormError(getErrorMessage(saveError));
    } finally {
      setPartnerSaving(false);
    }
  }

  async function togglePartnerStatus(partner: Partner): Promise<void> {
    const nextStatus: PartnerStatus =
      partner.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    if (
      !window.confirm(
        `¿${nextStatus === 'ACTIVE' ? 'Activar' : 'Desactivar'} al socio "${partner.fullName}"?`,
      )
    ) {
      return;
    }

    try {
      await apiFetch(`/partners/${partner.id}/status`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      toast.success(
        nextStatus === 'ACTIVE'
          ? 'Socio activado correctamente.'
          : 'Socio desactivado correctamente.',
      );
      await Promise.all([loadPartners(), loadSummary()]);
    } catch (statusError) {
      toast.error('No se pudo cambiar el estado del socio', {
        description: getErrorMessage(statusError),
      });
    }
  }

  async function deletePartner(partner: Partner): Promise<void> {
    if (
      !window.confirm(
        `¿Eliminar al socio "${partner.fullName}"? Sus compras quedarán registradas en el historial.`,
      )
    ) {
      return;
    }

    try {
      await apiFetch(`/partners/${partner.id}`, { method: 'DELETE' });
      toast.success('Socio eliminado correctamente.');
      await Promise.all([loadPartners(), loadSummary()]);
    } catch (deleteError) {
      toast.error('No se pudo eliminar el socio', {
        description: getErrorMessage(deleteError),
      });
    }
  }

  async function openPurchases(partner: Partner): Promise<void> {
    setSelectedPartner(partner);
    setPurchasesOpen(true);
    setPurchasePage(1);
    setPurchaseSearch('');
    setDebouncedPurchaseSearch('');
    setPurchaseFormOpen(false);
    setEditingPurchase(null);
    setPurchaseForm(emptyPurchaseForm());
    setPurchaseFormError('');
    await loadCatalog();
  }

  function closePurchases(): void {
    setPurchasesOpen(false);
    setSelectedPartner(null);
    setPurchases([]);
    setPurchaseSummary(null);
    setPurchaseFormOpen(false);
    setEditingPurchase(null);
  }

  function openCreatePurchase(): void {
    setEditingPurchase(null);
    setPurchaseForm(emptyPurchaseForm());
    setPurchaseFormError('');
    setPurchaseFormOpen(true);
  }

  function openEditPurchase(purchase: PartnerProductPurchase): void {
    setEditingPurchase(purchase);
    setPurchaseForm({
      productId: purchase.productId,
      variantId: purchase.variantId ?? '',
      supplierId: purchase.supplierId ?? '',
      quantity: String(purchase.quantity),
      unitCost:
        purchase.unitCost === null ? '' : String(purchase.unitCost),
      expectedSalePrice:
        purchase.expectedSalePrice === null
          ? ''
          : String(purchase.expectedSalePrice),
      purchaseDate: purchase.purchaseDate.slice(0, 10),
      reference: purchase.reference ?? '',
      notes: purchase.notes ?? '',
    });
    setPurchaseFormError('');
    setPurchaseFormOpen(true);
  }

  function closePurchaseForm(): void {
    if (purchaseSaving) return;
    setPurchaseFormOpen(false);
    setEditingPurchase(null);
    setPurchaseForm(emptyPurchaseForm());
    setPurchaseFormError('');
  }

  function handlePurchaseProductChange(productId: string): void {
    const product = catalogProducts.find((item) => item.id === productId);
    const variant =
      product?.variants?.find((item) => item.isDefault && item.isActive) ??
      product?.variants?.find((item) => item.isActive) ??
      product?.variants?.[0];
    const prices = purchasePriceContext(product, variant);

    setPurchaseForm((form) => ({
      ...form,
      productId,
      variantId: variant?.id ?? '',
      supplierId: product?.supplierId ?? '',
      unitCost: prices.unitCost,
      expectedSalePrice: prices.salePrice,
    }));
  }

  function handlePurchaseVariantChange(variantId: string): void {
    const variant = productVariantOf(selectedCatalogProduct, variantId);
    const prices = purchasePriceContext(selectedCatalogProduct, variant);
    setPurchaseForm((form) => ({
      ...form,
      variantId,
      unitCost: prices.unitCost || form.unitCost,
      expectedSalePrice: prices.salePrice || form.expectedSalePrice,
    }));
  }

  async function savePurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedPartner) return;

    if (!purchaseForm.productId) {
      setPurchaseFormError('Selecciona el producto adquirido.');
      return;
    }
    const quantity = toNumber(purchaseForm.quantity);
    if (quantity === null || quantity <= 0) {
      setPurchaseFormError('La cantidad debe ser mayor que cero.');
      return;
    }
    const unitCost = toNumber(purchaseForm.unitCost);
    if (unitCost === null || unitCost < 0) {
      setPurchaseFormError('El costo unitario debe ser un número mayor o igual a cero.');
      return;
    }
    const salePrice = toNumber(purchaseForm.expectedSalePrice);
    if (salePrice === null || salePrice < 0) {
      setPurchaseFormError(
        'Ingresa un precio de venta estimado para poder calcular la ganancia del socio.',
      );
      return;
    }

    const editing = Boolean(editingPurchase);
    setPurchaseSaving(true);
    setPurchaseFormError('');

    try {
      const path = editing
        ? `/partners/${selectedPartner.id}/product-purchases/${editingPurchase?.id}`
        : `/partners/${selectedPartner.id}/product-purchases`;

      await apiFetch(path, {
        method: editing ? 'PATCH' : 'POST',
        body: buildPurchasePayload(purchaseForm, editing),
      });

      toast.success(
        editing
          ? 'Compra del socio actualizada correctamente.'
          : 'Producto registrado en el capital del socio.',
      );
      setPurchaseFormOpen(false);
      setEditingPurchase(null);
      setPurchaseForm(emptyPurchaseForm());

      if (!editing) {
        setPurchasePage(1);
      }
      await Promise.all([
        loadPurchases(
          selectedPartner.id,
          editing ? purchasePage : 1,
          debouncedPurchaseSearch,
        ),
        loadPartners(),
        loadSummary(),
      ]);
    } catch (saveError) {
      setPurchaseFormError(getErrorMessage(saveError));
    } finally {
      setPurchaseSaving(false);
    }
  }

  async function deletePurchase(purchase: PartnerProductPurchase): Promise<void> {
    if (!selectedPartner) return;
    if (
      !window.confirm(
        `¿Eliminar el registro de "${purchase.product.name}" del capital del socio?`,
      )
    ) {
      return;
    }

    try {
      await apiFetch(
        `/partners/${selectedPartner.id}/product-purchases/${purchase.id}`,
        { method: 'DELETE' },
      );
      toast.success('Registro de compra eliminado correctamente.');
      await Promise.all([
        loadPurchases(selectedPartner.id, purchasePage, debouncedPurchaseSearch),
        loadPartners(),
        loadSummary(),
      ]);
    } catch (deleteError) {
      toast.error('No se pudo eliminar la compra del socio', {
        description: getErrorMessage(deleteError),
      });
    }
  }

  function openOperations(partner: Partner, tab: OperationsTab = 'sales'): void {
    setOperationsPartner(partner);
    setOperationsTab(tab);
    setPeriodForm(emptyPeriodForm());
    setSettlementForm(emptySettlementForm());
    setSettlementFormError('');
    setWithdrawalForm(emptyWithdrawalForm());
    setWithdrawalFormError('');
    setSettlementsPage(1);
    setWithdrawalsPage(1);
    setPeriodError(null);
    setOperationsOpen(true);
  }

  function closeOperations(): void {
    if (settlementSaving || withdrawalSaving) return;
    setOperationsOpen(false);
    setOperationsPartner(null);
    setPeriodReport(null);
    setSettlements([]);
    setWithdrawals([]);
  }

  async function handlePeriodSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!operationsPartner) return;

    if (periodForm.periodType === 'CUSTOM' && (!periodForm.from || !periodForm.to)) {
      setPeriodError(
        new Error('Selecciona las fechas "Desde" y "Hasta" para el período personalizado.'),
      );
      return;
    }

    await loadPeriodSales(operationsPartner.id, periodForm);
  }

  async function handleSettlementSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!operationsPartner) return;

    if (periodForm.periodType === 'CUSTOM' && (!periodForm.from || !periodForm.to)) {
      setSettlementFormError(
        'Define las fechas "Desde" y "Hasta" del período personalizado antes de liquidar.',
      );
      return;
    }

    const sharePct = toNumber(periodForm.sharePct);
    const payload: CreatePartnerSettlementPayload = {
      periodType: periodForm.periodType,
      anchorDate:
        periodForm.periodType !== 'CUSTOM'
          ? periodForm.anchorDate || undefined
          : undefined,
      from: periodForm.periodType === 'CUSTOM' ? periodForm.from : undefined,
      to: periodForm.periodType === 'CUSTOM' ? periodForm.to : undefined,
      sharePct: sharePct !== null ? sharePct : undefined,
      paymentMethod: settlementForm.paymentMethod,
      reference: settlementForm.reference.trim() || undefined,
      notes: settlementForm.notes.trim() || undefined,
    };

    setSettlementSaving(true);
    setSettlementFormError('');
    try {
      const created = await apiFetch<PartnerSettlementView>(
        `/partners/${operationsPartner.id}/settlements`,
        {
          method: 'POST',
          body: payload,
        },
      );
      toast.success(`Liquidación ${created.code} registrada correctamente.`);
      setSettlementForm(emptySettlementForm());
      setSettlementsPage(1);
      await Promise.all([
        loadSettlements(operationsPartner.id, 1),
        loadPeriodSales(operationsPartner.id, periodForm),
      ]);
    } catch (saveError) {
      setSettlementFormError(getErrorMessage(saveError));
    } finally {
      setSettlementSaving(false);
    }
  }

  async function handleWithdrawalSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!operationsPartner) return;

    const amount = toNumber(withdrawalForm.amount);
    if (amount === null || amount <= 0) {
      setWithdrawalFormError('Ingresa un monto mayor que cero.');
      return;
    }
    const reason = withdrawalForm.reason.trim();
    if (!reason) {
      setWithdrawalFormError('Indica el motivo del retiro.');
      return;
    }

    const payload: CreatePartnerWithdrawalPayload = {
      amount,
      reason,
      withdrawalDate: withdrawalForm.withdrawalDate || undefined,
      paymentMethod: withdrawalForm.paymentMethod,
      reference: withdrawalForm.reference.trim() || undefined,
      notes: withdrawalForm.notes.trim() || undefined,
    };

    setWithdrawalSaving(true);
    setWithdrawalFormError('');
    try {
      await apiFetch(`/partners/${operationsPartner.id}/withdrawals`, {
        method: 'POST',
        body: payload,
      });
      toast.success('Retiro del socio registrado correctamente.');
      setWithdrawalForm(emptyWithdrawalForm());
      setWithdrawalsPage(1);
      await Promise.all([
        loadWithdrawals(operationsPartner.id, 1),
        loadPeriodSales(operationsPartner.id, periodForm),
      ]);
    } catch (saveError) {
      setWithdrawalFormError(getErrorMessage(saveError));
    } finally {
      setWithdrawalSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Socios"
        description="Registra el capital de cada socio, los productos adquiridos, ventas del período y liquidaciones."
        icon={UsersRound}
        actions={
          <div className="flex flex-wrap gap-2">
            <ExportExcelButton
              path="/partners/export"
              params={{
                search: debouncedSearch || undefined,
                status: statusFilter === 'all' ? undefined : statusFilter,
              }}
              fallbackFilename="socios.xlsx"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                void loadPartners();
                void loadSummary();
              }}
              disabled={loading || summaryLoading}
            >
              <RefreshCw
                className={loading || summaryLoading ? 'animate-spin' : undefined}
                aria-hidden
              />
              Actualizar
            </Button>
            {canCreate ? (
              <Button type="button" onClick={openCreatePartner}>
                <Plus aria-hidden />
                Nuevo socio
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Socios"
          value={globalSummary ? formatNumber(globalSummary.totalPartners) : '—'}
          hint={
            globalSummary
              ? `${globalSummary.activePartners} activo(s)`
              : 'Cargando resumen…'
          }
          icon={UsersRound}
        />
        <StatCard
          label="Capital comprometido"
          value={formatMoney(globalSummary?.totalCommittedCapital)}
          hint="Aporte declarado por los socios"
          icon={Wallet}
        />
        <StatCard
          label="Invertido en productos"
          value={formatMoney(globalSummary?.totalInvested)}
          hint="Costo de productos asignados a socios"
          icon={ShoppingBag}
        />
        <StatCard
          label="Ganancia estimada"
          value={formatMoney(globalSummary?.estimatedProfit)}
          hint={`Venta estimada: ${formatMoney(globalSummary?.estimatedRevenue)}`}
          icon={TrendingUp}
        />
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <Label htmlFor="partner-search">Buscar socio</Label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              id="partner-search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Nombre, documento o correo"
              className="pl-9"
            />
          </div>
        </div>
        <div className="w-full space-y-1.5 sm:w-48">
          <Label htmlFor="partner-status">Estado</Label>
          <select
            id="partner-status"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as 'all' | PartnerStatus);
              setPage(1);
            }}
            className={selectClass}
          >
            <option value="all">Todos</option>
            <option value="ACTIVE">Activos</option>
            <option value="INACTIVE">Inactivos</option>
          </select>
        </div>
        <p className="text-sm text-muted-foreground sm:pb-2">
          {meta.total} {meta.total === 1 ? 'socio' : 'socios'}
        </p>
      </div>

      {error ? (
        <ErrorState error={error} onRetry={() => void loadPartners()} />
      ) : loading && partners.length === 0 ? (
        <PageSkeleton />
      ) : partners.length === 0 ? (
        <EmptyState
          icon={UserRound}
          title={debouncedSearch ? 'No encontramos socios' : 'Aún no hay socios registrados'}
          description={
            debouncedSearch
              ? 'Prueba con otro nombre, documento o correo.'
              : 'Registra al primer socio para comenzar a vincular su capital y las compras de productos.'
          }
          action={
            canCreate && !debouncedSearch ? (
              <Button type="button" onClick={openCreatePartner}>
                <Plus aria-hidden />
                Registrar socio
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="overflow-x-auto">
              <Table className="min-w-[1160px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Socio</TableHead>
                    <TableHead className="text-right">Participación</TableHead>
                    <TableHead className="text-right">Capital comprometido</TableHead>
                    <TableHead className="text-right">Invertido en productos</TableHead>
                    <TableHead className="text-right">Ganancia estimada</TableHead>
                    <TableHead className="text-center">Productos</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead className="text-right">Acciones</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {partners.map((partner) => {
                    const summary = partner.purchaseSummary;
                    return (
                      <TableRow key={partner.id}>
                        <TableCell>
                          <div className="font-medium text-foreground">
                            {partner.fullName}
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            {partner.documentNumber
                              ? `${partner.documentType ?? 'Documento'} ${partner.documentNumber}`
                              : partner.email || 'Sin documento registrado'}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          {formatPercent(partner.currentParticipationPct)}
                        </TableCell>
                        <TableCell className="text-right font-medium">
                          {formatMoney(partner.committedCapital)}
                        </TableCell>
                        <TableCell className="text-right">
                          {formatMoney(summary?.totalInvested)}
                        </TableCell>
                        <TableCell className="text-right">
                          <span
                            className={
                              (toNumber(summary?.estimatedProfit) ?? 0) < 0
                                ? 'font-medium text-destructive'
                                : 'font-medium text-success'
                            }
                          >
                            {formatMoney(summary?.estimatedProfit)}
                          </span>
                        </TableCell>
                        <TableCell className="text-center">
                          <Badge variant="secondary">
                            <Package className="size-3" aria-hidden />
                            {summary?.productCount ?? 0}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={partner.status} />
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => openOperations(partner, 'sales')}
                              title="Ver ventas del período, liquidaciones y retiros"
                            >
                              <Receipt className="size-3.5" aria-hidden />
                              Ventas / Liquidar
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => void openPurchases(partner)}
                              title="Ver productos adquiridos con el capital del socio"
                            >
                              <ShoppingBag className="size-3.5" aria-hidden />
                              Productos
                            </Button>
                            {canUpdate ? (
                              <>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() => openEditPartner(partner)}
                                  title="Editar socio"
                                >
                                  <Pencil className="size-3.5" aria-hidden />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() => void togglePartnerStatus(partner)}
                                  title={
                                    partner.status === 'ACTIVE'
                                      ? 'Desactivar socio'
                                      : 'Activar socio'
                                  }
                                >
                                  {partner.status === 'ACTIVE' ? (
                                    <X className="size-3.5" aria-hidden />
                                  ) : (
                                    <CheckCircle2 className="size-3.5" aria-hidden />
                                  )}
                                </Button>
                              </>
                            ) : null}
                            {canDelete ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => void deletePartner(partner)}
                                title="Eliminar socio"
                              >
                                <Trash2
                                  className="size-3.5 text-destructive"
                                  aria-hidden
                                />
                              </Button>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            {loading ? (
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
                disabled={meta.page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(current - 1, 1))}
              >
                <ChevronLeft className="size-4" aria-hidden />
                Anterior
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={meta.page >= meta.totalPages || loading}
                onClick={() => setPage((current) => current + 1)}
              >
                Siguiente
                <ChevronRight className="size-4" aria-hidden />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Crear/Editar Socio */}
      <Dialog
        open={partnerDialogOpen}
        onOpenChange={(open) => {
          if (!open && partnerSaving) return;
          setPartnerDialogOpen(open);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingPartner ? 'Editar socio' : 'Nuevo socio'}
            </DialogTitle>
            <DialogDescription>
              Registra los datos del socio y el capital que compromete para la
              compra de productos.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={savePartner} className="space-y-4">
            {partnerFormError ? (
              <Alert variant="destructive">
                <AlertTriangle aria-hidden />
                <AlertTitle>No se pudo guardar</AlertTitle>
                <AlertDescription>{partnerFormError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="partner-full-name">Nombre completo</Label>
              <Input
                id="partner-full-name"
                value={partnerForm.fullName}
                onChange={(event) =>
                  setPartnerForm((form) => ({
                    ...form,
                    fullName: event.target.value,
                  }))
                }
                maxLength={200}
                required
                autoFocus
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="partner-document-type">Tipo de documento</Label>
                <Input
                  id="partner-document-type"
                  value={partnerForm.documentType}
                  onChange={(event) =>
                    setPartnerForm((form) => ({
                      ...form,
                      documentType: event.target.value,
                    }))
                  }
                  placeholder="Ej. CI, NIT, Pasaporte"
                  maxLength={30}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="partner-document-number">Número de documento</Label>
                <Input
                  id="partner-document-number"
                  value={partnerForm.documentNumber}
                  onChange={(event) =>
                    setPartnerForm((form) => ({
                      ...form,
                      documentNumber: event.target.value,
                    }))
                  }
                  maxLength={60}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="partner-email">Correo</Label>
                <Input
                  id="partner-email"
                  type="email"
                  value={partnerForm.email}
                  onChange={(event) =>
                    setPartnerForm((form) => ({
                      ...form,
                      email: event.target.value,
                    }))
                  }
                  maxLength={320}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="partner-phone">Teléfono</Label>
                <Input
                  id="partner-phone"
                  value={partnerForm.phone}
                  onChange={(event) =>
                    setPartnerForm((form) => ({
                      ...form,
                      phone: event.target.value,
                    }))
                  }
                  maxLength={40}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="partner-joined-at">Fecha de ingreso</Label>
                <Input
                  id="partner-joined-at"
                  type="date"
                  value={partnerForm.joinedAt}
                  onChange={(event) =>
                    setPartnerForm((form) => ({
                      ...form,
                      joinedAt: event.target.value,
                    }))
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="partner-capital">Capital comprometido (Bs)</Label>
                <Input
                  id="partner-capital"
                  type="number"
                  min={0}
                  step="0.01"
                  value={partnerForm.committedCapital}
                  onChange={(event) =>
                    setPartnerForm((form) => ({
                      ...form,
                      committedCapital: event.target.value,
                    }))
                  }
                  placeholder="0.00"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="partner-notes">Notas</Label>
              <textarea
                id="partner-notes"
                value={partnerForm.notes}
                onChange={(event) =>
                  setPartnerForm((form) => ({
                    ...form,
                    notes: event.target.value,
                  }))
                }
                maxLength={2000}
                rows={3}
                className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPartnerDialogOpen(false)}
                disabled={partnerSaving}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={partnerSaving}>
                {partnerSaving ? (
                  <Loader2 className="animate-spin" aria-hidden />
                ) : null}
                {partnerSaving
                  ? 'Guardando…'
                  : editingPartner
                    ? 'Guardar cambios'
                    : 'Registrar socio'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal Compras de Productos del Socio */}
      <Dialog
        open={purchasesOpen}
        onOpenChange={(open) => {
          if (!open) closePurchases();
        }}
      >
        <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Productos del socio · {selectedPartner?.fullName ?? ''}
            </DialogTitle>
            <DialogDescription>
              Compras realizadas con el capital del socio y ganancia estimada
              según el precio de venta registrado. Este registro no modifica el
              inventario.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Invertido</p>
              <p className="mt-1 text-lg font-semibold">
                {formatMoney(purchaseSummary?.totalInvested)}
              </p>
              <p className="text-xs text-muted-foreground">
                {purchaseSummary?.linesCount ?? 0} línea(s) ·{' '}
                {purchaseSummary?.productCount ?? 0} producto(s)
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Venta estimada</p>
              <p className="mt-1 text-lg font-semibold">
                {formatMoney(purchaseSummary?.estimatedRevenue)}
              </p>
              <p className="text-xs text-muted-foreground">
                Cantidad total: {formatNumber(purchaseSummary?.quantity ?? 0)}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">Ganancia estimada</p>
              <p
                className={
                  (toNumber(purchaseSummary?.estimatedProfit) ?? 0) < 0
                    ? 'mt-1 text-lg font-semibold text-destructive'
                    : 'mt-1 text-lg font-semibold text-success'
                }
              >
                {formatMoney(purchaseSummary?.estimatedProfit)}
              </p>
              <p className="text-xs text-muted-foreground">
                Venta estimada menos costo de compra
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={purchaseSearch}
                onChange={(event) => setPurchaseSearch(event.target.value)}
                placeholder="Buscar producto, SKU o referencia"
                className="pl-9"
              />
            </div>
            {canCreate && canReadProducts && !purchaseFormOpen ? (
              <Button type="button" onClick={openCreatePurchase}>
                <Plus aria-hidden />
                Registrar producto
              </Button>
            ) : null}
          </div>

          {purchaseFormOpen ? (
            <form
              onSubmit={savePurchase}
              className="space-y-4 rounded-xl border border-primary/30 bg-primary/5 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-foreground">
                    {editingPurchase ? 'Editar producto del socio' : 'Registrar producto'}
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    El costo total y la ganancia se calculan automáticamente.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={closePurchaseForm}
                  disabled={purchaseSaving}
                  title="Cerrar formulario"
                >
                  <X className="size-4" aria-hidden />
                </Button>
              </div>

              {purchaseFormError ? (
                <Alert variant="destructive">
                  <AlertTriangle aria-hidden />
                  <AlertTitle>No se pudo guardar</AlertTitle>
                  <AlertDescription>{purchaseFormError}</AlertDescription>
                </Alert>
              ) : null}

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1.5 lg:col-span-2">
                  <Label htmlFor="purchase-product">Producto</Label>
                  <select
                    id="purchase-product"
                    value={purchaseForm.productId}
                    onChange={(event) =>
                      handlePurchaseProductChange(event.target.value)
                    }
                    className={selectClass}
                    required
                    disabled={catalogLoading}
                  >
                    <option value="">Seleccionar producto</option>
                    {catalogProducts.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.code} · {product.name}
                        {product.isActive ? '' : ' (inactivo)'}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="purchase-variant">Variante / SKU</Label>
                  <select
                    id="purchase-variant"
                    value={purchaseForm.variantId}
                    onChange={(event) =>
                      handlePurchaseVariantChange(event.target.value)
                    }
                    className={selectClass}
                    disabled={
                      catalogLoading ||
                      !selectedCatalogProduct ||
                      (selectedCatalogProduct.variants?.length ?? 0) === 0
                    }
                  >
                    <option value="">Sin variante específica</option>
                    {(selectedCatalogProduct?.variants ?? []).map((variant) => (
                      <option key={variant.id} value={variant.id}>
                        {variant.sku} · {variant.name}
                        {variant.isActive ? '' : ' (inactiva)'}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="purchase-supplier">Proveedor</Label>
                  <select
                    id="purchase-supplier"
                    value={purchaseForm.supplierId}
                    onChange={(event) =>
                      setPurchaseForm((form) => ({
                        ...form,
                        supplierId: event.target.value,
                      }))
                    }
                    className={selectClass}
                    disabled={catalogLoading || !canReadSuppliers}
                  >
                    <option value="">Sin proveedor</option>
                    {catalogSuppliers.map((supplier) => (
                      <option key={supplier.id} value={supplier.id}>
                        {supplier.legalName}
                      </option>
                    ))}
                    {editSupplierFallback(editingPurchase, catalogSuppliers)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="purchase-quantity">Cantidad</Label>
                  <Input
                    id="purchase-quantity"
                    type="number"
                    min={0.0001}
                    step="0.0001"
                    value={purchaseForm.quantity}
                    onChange={(event) =>
                      setPurchaseForm((form) => ({
                        ...form,
                        quantity: event.target.value,
                      }))
                    }
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="purchase-unit-cost">Costo unitario (Bs)</Label>
                  <Input
                    id="purchase-unit-cost"
                    type="number"
                    min={0}
                    step="0.01"
                    value={purchaseForm.unitCost}
                    onChange={(event) =>
                      setPurchaseForm((form) => ({
                        ...form,
                        unitCost: event.target.value,
                      }))
                    }
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="purchase-sale-price">Precio de venta estimado (Bs)</Label>
                  <Input
                    id="purchase-sale-price"
                    type="number"
                    min={0}
                    step="0.01"
                    value={purchaseForm.expectedSalePrice}
                    onChange={(event) =>
                      setPurchaseForm((form) => ({
                        ...form,
                        expectedSalePrice: event.target.value,
                      }))
                    }
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="purchase-date">Fecha de compra</Label>
                  <Input
                    id="purchase-date"
                    type="date"
                    value={purchaseForm.purchaseDate}
                    onChange={(event) =>
                      setPurchaseForm((form) => ({
                        ...form,
                        purchaseDate: event.target.value,
                      }))
                    }
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="purchase-reference">Referencia</Label>
                  <Input
                    id="purchase-reference"
                    value={purchaseForm.reference}
                    onChange={(event) =>
                      setPurchaseForm((form) => ({
                        ...form,
                        reference: event.target.value,
                      }))
                    }
                    placeholder="Factura, recibo o acta"
                    maxLength={120}
                  />
                </div>
                <div className="rounded-lg border border-border bg-card p-3">
                  <p className="text-xs text-muted-foreground">Costo total</p>
                  <p className="text-lg font-semibold">
                    {formatCurrency(purchaseTotalPreview)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Ganancia: {formatCurrency(purchaseProfitPreview)}
                  </p>
                </div>
                <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                  <Label htmlFor="purchase-notes">Notas</Label>
                  <textarea
                    id="purchase-notes"
                    value={purchaseForm.notes}
                    onChange={(event) =>
                      setPurchaseForm((form) => ({
                        ...form,
                        notes: event.target.value,
                      }))
                    }
                    rows={2}
                    maxLength={2000}
                    className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm text-foreground shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={closePurchaseForm}
                  disabled={purchaseSaving}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={purchaseSaving || catalogLoading}>
                  {purchaseSaving ? (
                    <Loader2 className="animate-spin" aria-hidden />
                  ) : (
                    <HandCoins aria-hidden />
                  )}
                  {purchaseSaving
                    ? 'Guardando…'
                    : editingPurchase
                      ? 'Guardar cambios'
                      : 'Registrar producto'}
                </Button>
              </div>
            </form>
          ) : null}

          {purchasesError ? (
            <ErrorState
              error={purchasesError}
              onRetry={() => {
                if (selectedPartner) {
                  void loadPurchases(
                    selectedPartner.id,
                    purchasePage,
                    debouncedPurchaseSearch,
                  );
                }
              }}
            />
          ) : purchasesLoading && purchases.length === 0 ? (
            <TableSkeleton rows={4} />
          ) : purchases.length === 0 ? (
            <EmptyState
              icon={ShoppingBag}
              title="El socio aún no tiene productos registrados"
              description="Registra una compra para vincularla al capital del socio y calcular su ganancia estimada."
              action={
                canCreate && canReadProducts && !purchaseFormOpen ? (
                  <Button type="button" onClick={openCreatePurchase}>
                    <Plus aria-hidden />
                    Registrar producto
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-xl border border-border">
                <div className="overflow-x-auto">
                  <Table className="min-w-[940px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Producto</TableHead>
                        <TableHead>Proveedor</TableHead>
                        <TableHead className="text-right">Cantidad</TableHead>
                        <TableHead className="text-right">Costo total</TableHead>
                        <TableHead className="text-right">Venta estimada</TableHead>
                        <TableHead className="text-right">Ganancia</TableHead>
                        <TableHead>Fecha</TableHead>
                        <TableHead className="text-right">Acciones</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {purchases.map((purchase) => (
                        <TableRow key={purchase.id}>
                          <TableCell>
                            <div className="font-medium">
                              {purchase.product.name}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {purchase.variant
                                ? `${purchase.variant.sku} · ${purchase.variant.name}`
                                : purchase.product.code}
                            </div>
                            {purchase.reference ? (
                              <div className="text-xs text-muted-foreground">
                                Ref.: {purchase.reference}
                              </div>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            {purchase.supplier?.legalName ?? '—'}
                          </TableCell>
                          <TableCell className="text-right">
                            {formatNumber(purchase.quantity)}
                            {purchase.product.unitOfMeasure?.symbol
                              ? ` ${purchase.product.unitOfMeasure.symbol}`
                              : ''}
                          </TableCell>
                          <TableCell className="text-right">
                            {formatMoney(purchase.totalCost)}
                          </TableCell>
                          <TableCell className="text-right">
                            {formatMoney(purchase.estimatedRevenue)}
                          </TableCell>
                          <TableCell className="text-right">
                            <span
                              className={
                                (toNumber(purchase.estimatedProfit) ?? 0) < 0
                                  ? 'font-medium text-destructive'
                                  : 'font-medium text-success'
                              }
                            >
                              {formatMoney(purchase.estimatedProfit)}
                            </span>
                          </TableCell>
                          <TableCell>{formatDate(purchase.purchaseDate)}</TableCell>
                          <TableCell>
                            <div className="flex items-center justify-end gap-1">
                              {canUpdate ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() => openEditPurchase(purchase)}
                                  title="Editar compra"
                                >
                                  <Pencil className="size-3.5" aria-hidden />
                                </Button>
                              ) : null}
                              {canDelete ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  onClick={() => void deletePurchase(purchase)}
                                  title="Eliminar compra"
                                >
                                  <Trash2
                                    className="size-3.5 text-destructive"
                                    aria-hidden
                                  />
                                </Button>
                              ) : null}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-sm">
                <p className="text-muted-foreground">
                  Página {purchaseMeta.page} de{' '}
                  {Math.max(purchaseMeta.totalPages, 1)} ·{' '}
                  {purchaseMeta.total} registro(s)
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={purchaseMeta.page <= 1 || purchasesLoading}
                    onClick={() =>
                      setPurchasePage((current) => Math.max(current - 1, 1))
                    }
                  >
                    <ChevronLeft className="size-4" aria-hidden />
                    Anterior
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={
                      purchaseMeta.page >= purchaseMeta.totalPages ||
                      purchasesLoading
                    }
                    onClick={() => setPurchasePage((current) => current + 1)}
                  >
                    Siguiente
                    <ChevronRight className="size-4" aria-hidden />
                  </Button>
                </div>
              </div>
            </div>
          )}

          {!canViewFinancial ? (
            <p className="text-xs text-muted-foreground">
              Los importes financieros se muestran restringidos según los permisos
              de tu usuario.
            </p>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Modal Ventas del Período, Liquidaciones y Retiros */}
      <Dialog
        open={operationsOpen}
        onOpenChange={(open) => {
          if (!open) closeOperations();
        }}
      >
        <DialogContent className="max-h-[92vh] max-w-6xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Ventas y liquidaciones · {operationsPartner?.fullName ?? ''}
            </DialogTitle>
            <DialogDescription>
              Consulta las ventas confirmadas de productos asignados al socio
              (netas de descuento por producto), registra liquidaciones y controla
              retiros.
            </DialogDescription>
          </DialogHeader>

          {/* Selector de Período compartido para Ventas y Liquidación */}
          <form
            onSubmit={handlePeriodSubmit}
            className="grid gap-3 rounded-xl border border-border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-6 lg:items-end"
          >
            <div className="space-y-1.5">
              <Label htmlFor="op-period-type">Período</Label>
              <select
                id="op-period-type"
                value={periodForm.periodType}
                onChange={(event) => {
                  const nextType = event.target.value as PartnerPeriodType;
                  setPeriodForm((prev) => ({
                    ...prev,
                    periodType: nextType,
                  }));
                  if (operationsPartner) {
                    void loadPeriodSales(operationsPartner.id, {
                      ...periodForm,
                      periodType: nextType,
                    });
                  }
                }}
                className={selectClass}
              >
                <option value="DAY">Día</option>
                <option value="WEEK">Semana</option>
                <option value="MONTH">Mes</option>
                <option value="CUSTOM">Personalizado</option>
              </select>
            </div>

            {periodForm.periodType === 'CUSTOM' ? (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="op-from">Desde</Label>
                  <Input
                    id="op-from"
                    type="date"
                    value={periodForm.from}
                    onChange={(event) =>
                      setPeriodForm((prev) => ({
                        ...prev,
                        from: event.target.value,
                      }))
                    }
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="op-to">Hasta</Label>
                  <Input
                    id="op-to"
                    type="date"
                    value={periodForm.to}
                    onChange={(event) =>
                      setPeriodForm((prev) => ({
                        ...prev,
                        to: event.target.value,
                      }))
                    }
                    required
                  />
                </div>
              </>
            ) : (
              <div className="space-y-1.5 lg:col-span-2">
                <Label htmlFor="op-anchor-date">Fecha de referencia</Label>
                <Input
                  id="op-anchor-date"
                  type="date"
                  value={periodForm.anchorDate}
                  onChange={(event) =>
                    setPeriodForm((prev) => ({
                      ...prev,
                      anchorDate: event.target.value,
                    }))
                  }
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="op-share-pct">% sobre venta</Label>
              <Input
                id="op-share-pct"
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={periodForm.sharePct}
                onChange={(event) =>
                  setPeriodForm((prev) => ({
                    ...prev,
                    sharePct: event.target.value,
                  }))
                }
              />
            </div>

            <Button type="submit" disabled={periodLoading}>
              {periodLoading ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <RefreshCw aria-hidden />
              )}
              Consultar
            </Button>
          </form>

          {/* Resumen del período */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">
                Ventas netas del período
              </p>
              <p className="mt-1 text-lg font-semibold">
                {formatMoney(periodReport?.summary.grossSalesTotal)}
              </p>
              <p className="text-xs text-muted-foreground">
                {formatNumber(periodReport?.summary.unitsSold ?? 0)} ud(s) ·{' '}
                {periodReport?.assignedProductsCount ?? 0} prod. asignado(s)
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">
                Monto a pagar ({formatPercent(periodReport?.sharePct ?? 100)})
              </p>
              <p className="mt-1 text-lg font-semibold text-success">
                {formatMoney(periodReport?.summary.payoutAmount)}
              </p>
              <p className="text-xs text-muted-foreground">
                Calculado sobre total neto de ítems
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">
                Retiros en el período
              </p>
              <p className="mt-1 text-lg font-semibold">
                {formatMoney(periodReport?.summary.withdrawalsTotal)}
              </p>
              <p className="text-xs text-muted-foreground">
                {periodReport?.withdrawals.length ?? 0} retiro(s)
              </p>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <p className="text-xs text-muted-foreground">
                Neto tras retiros
              </p>
              <p
                className={
                  (toNumber(periodReport?.summary.netAfterWithdrawals) ?? 0) < 0
                    ? 'mt-1 text-lg font-semibold text-destructive'
                    : 'mt-1 text-lg font-semibold'
                }
              >
                {formatMoney(periodReport?.summary.netAfterWithdrawals)}
              </p>
              <p className="text-xs text-muted-foreground">
                {periodReport
                  ? `${formatDate(periodReport.periodStart)} – ${formatDate(periodReport.periodEnd)}`
                  : 'Sin rango'}
              </p>
            </div>
          </div>

          {/* Pestañas */}
          <div className="flex flex-wrap gap-2 border-b border-border pb-2">
            <Button
              type="button"
              variant={operationsTab === 'sales' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setOperationsTab('sales')}
            >
              <FileSpreadsheet className="size-4" aria-hidden />
              Ventas del período ({periodReport?.items.length ?? 0})
            </Button>
            <Button
              type="button"
              variant={operationsTab === 'settlements' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setOperationsTab('settlements')}
            >
              <HandCoins className="size-4" aria-hidden />
              Liquidaciones ({settlementsMeta.total})
            </Button>
            <Button
              type="button"
              variant={operationsTab === 'withdrawals' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setOperationsTab('withdrawals')}
            >
              <ArrowDownLeft className="size-4" aria-hidden />
              Retiros ({withdrawalsMeta.total})
            </Button>
          </div>

          {/* Pestaña 1: Ventas del Período */}
          {operationsTab === 'sales' ? (
            periodError ? (
              <ErrorState
                error={periodError}
                onRetry={() => {
                  if (operationsPartner) {
                    void loadPeriodSales(operationsPartner.id, periodForm);
                  }
                }}
              />
            ) : periodLoading && !periodReport ? (
              <TableSkeleton rows={4} />
            ) : !periodReport || periodReport.items.length === 0 ? (
              <EmptyState
                icon={FileSpreadsheet}
                title="Sin ventas confirmadas en el período"
                description="No hay ventas confirmadas de productos asignados a este socio en el rango seleccionado."
              />
            ) : (
              <div className="overflow-hidden rounded-xl border border-border">
                <div className="overflow-x-auto">
                  <Table className="min-w-[980px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Orden / Fecha</TableHead>
                        <TableHead>Producto / SKU</TableHead>
                        <TableHead className="text-right">Cant.</TableHead>
                        <TableHead className="text-right">P. Unit.</TableHead>
                        <TableHead className="text-right">Descuento</TableHead>
                        <TableHead className="text-right">Neto ítem</TableHead>
                        <TableHead className="text-right">Monto socio</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {periodReport.items.map((item) => (
                        <TableRow key={item.saleOrderItemId}>
                          <TableCell>
                            <div className="font-medium">{item.orderCode}</div>
                            <div className="text-xs text-muted-foreground">
                              {formatDate(item.soldAt)}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="font-medium">{item.productName}</div>
                            <div className="text-xs text-muted-foreground">
                              {item.sku} · {item.productCode}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            {formatNumber(item.quantitySold)}
                          </TableCell>
                          <TableCell className="text-right">
                            {formatMoney(item.unitPrice)}
                          </TableCell>
                          <TableCell className="text-right">
                            {formatMoney(item.discountAmount)}
                          </TableCell>
                          <TableCell className="text-right font-medium">
                            {formatMoney(item.lineTotal)}
                          </TableCell>
                          <TableCell className="text-right font-semibold text-success">
                            {formatMoney(item.partnerAmount)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )
          ) : null}

          {/* Pestaña 2: Liquidaciones */}
          {operationsTab === 'settlements' ? (
            <div className="space-y-4">
              {canAuthorize ? (
                <form
                  onSubmit={handleSettlementSubmit}
                  className="space-y-4 rounded-xl border border-primary/30 bg-primary/5 p-4"
                >
                  <div>
                    <h3 className="font-semibold text-foreground">
                      Registrar liquidación del período (
                      {formatPeriodLabel(periodForm.periodType)})
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Liquida las ventas confirmadas del período seleccionado con
                      el porcentaje indicado arriba.
                    </p>
                  </div>

                  {settlementFormError ? (
                    <Alert variant="destructive">
                      <AlertTriangle aria-hidden />
                      <AlertTitle>No se pudo liquidar</AlertTitle>
                      <AlertDescription>{settlementFormError}</AlertDescription>
                    </Alert>
                  ) : null}

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="settlement-method">Método de pago</Label>
                      <select
                        id="settlement-method"
                        value={settlementForm.paymentMethod}
                        onChange={(event) =>
                          setSettlementForm((prev) => ({
                            ...prev,
                            paymentMethod: event.target
                              .value as PartnerPaymentMethod,
                          }))
                        }
                        className={selectClass}
                      >
                        <option value="CASH">Efectivo</option>
                        <option value="QR">QR</option>
                        <option value="TRANSFER">Transferencia</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="settlement-reference">Referencia</Label>
                      <Input
                        id="settlement-reference"
                        value={settlementForm.reference}
                        onChange={(event) =>
                          setSettlementForm((prev) => ({
                            ...prev,
                            reference: event.target.value,
                          }))
                        }
                        placeholder="Comprobante, recibo o transferencia"
                        maxLength={120}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="settlement-notes">Notas</Label>
                      <Input
                        id="settlement-notes"
                        value={settlementForm.notes}
                        onChange={(event) =>
                          setSettlementForm((prev) => ({
                            ...prev,
                            notes: event.target.value,
                          }))
                        }
                        placeholder="Observaciones opcionales"
                        maxLength={1000}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button type="submit" disabled={settlementSaving}>
                      {settlementSaving ? (
                        <Loader2 className="animate-spin" aria-hidden />
                      ) : (
                        <HandCoins aria-hidden />
                      )}
                      {settlementSaving
                        ? 'Registrando…'
                        : 'Registrar liquidación'}
                    </Button>
                  </div>
                </form>
              ) : null}

              {settlementsError ? (
                <ErrorState
                  error={settlementsError}
                  onRetry={() => {
                    if (operationsPartner) {
                      void loadSettlements(operationsPartner.id, settlementsPage);
                    }
                  }}
                />
              ) : settlementsLoading && settlements.length === 0 ? (
                <TableSkeleton rows={3} />
              ) : settlements.length === 0 ? (
                <EmptyState
                  icon={HandCoins}
                  title="Sin liquidaciones registradas"
                  description="Aún no se han registrado pagos periódicos para este socio."
                />
              ) : (
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-xl border border-border">
                    <div className="overflow-x-auto">
                      <Table className="min-w-[860px]">
                        <TableHeader>
                          <TableRow>
                            <TableHead>Código</TableHead>
                            <TableHead>Período</TableHead>
                            <TableHead className="text-right">
                              Ventas brutas
                            </TableHead>
                            <TableHead className="text-right">
                              Retiros período
                            </TableHead>
                            <TableHead className="text-right">
                              Monto liquidado
                            </TableHead>
                            <TableHead>Método</TableHead>
                            <TableHead>Fecha</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {settlements.map((item) => (
                            <TableRow key={item.id}>
                              <TableCell className="font-medium">
                                {item.code}
                              </TableCell>
                              <TableCell>
                                <div>{formatPeriodLabel(item.periodType)}</div>
                                <div className="text-xs text-muted-foreground">
                                  {formatDate(item.periodStart)} –{' '}
                                  {formatDate(item.periodEnd)}
                                </div>
                              </TableCell>
                              <TableCell className="text-right">
                                {formatMoney(item.grossSalesTotal)}
                              </TableCell>
                              <TableCell className="text-right">
                                {formatMoney(item.withdrawalsInPeriod)}
                              </TableCell>
                              <TableCell className="text-right font-semibold text-success">
                                {formatMoney(item.payoutAmount)}
                              </TableCell>
                              <TableCell>
                                <div>
                                  {formatPaymentMethodLabel(item.paymentMethod)}
                                </div>
                                {item.reference ? (
                                  <div className="text-xs text-muted-foreground">
                                    Ref.: {item.reference}
                                  </div>
                                ) : null}
                              </TableCell>
                              <TableCell>{formatDate(item.createdAt)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-sm">
                    <p className="text-muted-foreground">
                      Página {settlementsMeta.page} de{' '}
                      {Math.max(settlementsMeta.totalPages, 1)} ·{' '}
                      {settlementsMeta.total} liquidación(es)
                    </p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          settlementsMeta.page <= 1 || settlementsLoading
                        }
                        onClick={() =>
                          setSettlementsPage((current) =>
                            Math.max(current - 1, 1),
                          )
                        }
                      >
                        <ChevronLeft className="size-4" aria-hidden />
                        Anterior
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          settlementsMeta.page >= settlementsMeta.totalPages ||
                          settlementsLoading
                        }
                        onClick={() =>
                          setSettlementsPage((current) => current + 1)
                        }
                      >
                        Siguiente
                        <ChevronRight className="size-4" aria-hidden />
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {/* Pestaña 3: Retiros */}
          {operationsTab === 'withdrawals' ? (
            <div className="space-y-4">
              {canUpdate ? (
                <form
                  onSubmit={handleWithdrawalSubmit}
                  className="space-y-4 rounded-xl border border-border bg-muted/20 p-4"
                >
                  <div>
                    <h3 className="font-semibold text-foreground">
                      Registrar retiro del socio
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Registra entregas o retiros solicitados por el socio.
                    </p>
                  </div>

                  {withdrawalFormError ? (
                    <Alert variant="destructive">
                      <AlertTriangle aria-hidden />
                      <AlertTitle>No se pudo registrar</AlertTitle>
                      <AlertDescription>{withdrawalFormError}</AlertDescription>
                    </Alert>
                  ) : null}

                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="withdrawal-amount">Monto (Bs)</Label>
                      <Input
                        id="withdrawal-amount"
                        type="number"
                        min={0.01}
                        step="0.01"
                        value={withdrawalForm.amount}
                        onChange={(event) =>
                          setWithdrawalForm((prev) => ({
                            ...prev,
                            amount: event.target.value,
                          }))
                        }
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="withdrawal-date">Fecha</Label>
                      <Input
                        id="withdrawal-date"
                        type="date"
                        value={withdrawalForm.withdrawalDate}
                        onChange={(event) =>
                          setWithdrawalForm((prev) => ({
                            ...prev,
                            withdrawalDate: event.target.value,
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="withdrawal-method">Método</Label>
                      <select
                        id="withdrawal-method"
                        value={withdrawalForm.paymentMethod}
                        onChange={(event) =>
                          setWithdrawalForm((prev) => ({
                            ...prev,
                            paymentMethod: event.target
                              .value as PartnerPaymentMethod,
                          }))
                        }
                        className={selectClass}
                      >
                        <option value="CASH">Efectivo</option>
                        <option value="QR">QR</option>
                        <option value="TRANSFER">Transferencia</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="withdrawal-reference">Referencia</Label>
                      <Input
                        id="withdrawal-reference"
                        value={withdrawalForm.reference}
                        onChange={(event) =>
                          setWithdrawalForm((prev) => ({
                            ...prev,
                            reference: event.target.value,
                          }))
                        }
                        placeholder="Recibo o comprobante"
                        maxLength={120}
                      />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2 lg:col-span-4">
                      <Label htmlFor="withdrawal-reason">Motivo</Label>
                      <Input
                        id="withdrawal-reason"
                        value={withdrawalForm.reason}
                        onChange={(event) =>
                          setWithdrawalForm((prev) => ({
                            ...prev,
                            reason: event.target.value,
                          }))
                        }
                        placeholder="Motivo o concepto del retiro"
                        maxLength={500}
                        required
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button type="submit" disabled={withdrawalSaving}>
                      {withdrawalSaving ? (
                        <Loader2 className="animate-spin" aria-hidden />
                      ) : (
                        <Plus aria-hidden />
                      )}
                      {withdrawalSaving ? 'Guardando…' : 'Registrar retiro'}
                    </Button>
                  </div>
                </form>
              ) : null}

              {withdrawalsError ? (
                <ErrorState
                  error={withdrawalsError}
                  onRetry={() => {
                    if (operationsPartner) {
                      void loadWithdrawals(
                        operationsPartner.id,
                        withdrawalsPage,
                      );
                    }
                  }}
                />
              ) : withdrawalsLoading && withdrawals.length === 0 ? (
                <TableSkeleton rows={3} />
              ) : withdrawals.length === 0 ? (
                <EmptyState
                  icon={ArrowDownLeft}
                  title="Sin retiros registrados"
                  description="Aún no se han registrado retiros para este socio."
                />
              ) : (
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-xl border border-border">
                    <div className="overflow-x-auto">
                      <Table className="min-w-[780px]">
                        <TableHeader>
                          <TableRow>
                            <TableHead>Fecha</TableHead>
                            <TableHead>Motivo</TableHead>
                            <TableHead>Método</TableHead>
                            <TableHead className="text-right">Monto</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {withdrawals.map((item) => (
                            <TableRow key={item.id}>
                              <TableCell>
                                {formatDate(item.withdrawalDate)}
                              </TableCell>
                              <TableCell>
                                <div className="font-medium">{item.reason}</div>
                                {item.notes ? (
                                  <div className="text-xs text-muted-foreground">
                                    {item.notes}
                                  </div>
                                ) : null}
                              </TableCell>
                              <TableCell>
                                <div>
                                  {formatPaymentMethodLabel(item.paymentMethod)}
                                </div>
                                {item.reference ? (
                                  <div className="text-xs text-muted-foreground">
                                    Ref.: {item.reference}
                                  </div>
                                ) : null}
                              </TableCell>
                              <TableCell className="text-right font-semibold">
                                {formatMoney(item.amount)}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-sm">
                    <p className="text-muted-foreground">
                      Página {withdrawalsMeta.page} de{' '}
                      {Math.max(withdrawalsMeta.totalPages, 1)} ·{' '}
                      {withdrawalsMeta.total} retiro(s)
                    </p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          withdrawalsMeta.page <= 1 || withdrawalsLoading
                        }
                        onClick={() =>
                          setWithdrawalsPage((current) =>
                            Math.max(current - 1, 1),
                          )
                        }
                      >
                        <ChevronLeft className="size-4" aria-hidden />
                        Anterior
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={
                          withdrawalsMeta.page >= withdrawalsMeta.totalPages ||
                          withdrawalsLoading
                        }
                        onClick={() =>
                          setWithdrawalsPage((current) => current + 1)
                        }
                      >
                        Siguiente
                        <ChevronRight className="size-4" aria-hidden />
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {!canViewFinancial ? (
            <p className="text-xs text-muted-foreground">
              Los importes financieros se muestran restringidos según los permisos
              de tu usuario.
            </p>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function editSupplierFallback(
  purchase: PartnerProductPurchase | null,
  suppliers: SupplierOption[],
): JSX.Element | null {
  if (!purchase?.supplier) return null;
  if (suppliers.some((supplier) => supplier.id === purchase.supplier?.id)) {
    return null;
  }
  return (
    <option value={purchase.supplier.id}>
      {purchase.supplier.legalName} (inactivo)
    </option>
  );
}