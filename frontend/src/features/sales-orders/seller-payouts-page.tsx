'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  CalendarDays,
  CheckCircle2,
  Clock,
  DollarSign,
  FileText,
  Filter,
  History,
  Percent,
  Printer,
  RefreshCw,
  Search,
  UserCheck,
  Wallet,
  X,
} from 'lucide-react';

import { ExportExcelButton } from '@/components/shared/export-excel-button';

export type PayoutPeriodType = 'DAY' | 'WEEK' | 'MONTH';
export type PaymentMethodType = 'CASH' | 'QR';
export type SellerCommissionStatusType = 'PENDING' | 'PAID';

export interface SellerOption {
  id: string;
  code: string;
  isActive: boolean;
  user?: {
    id: string;
    firstName: string;
    lastName: string;
    email?: string;
  };
}

export interface PayoutOrderItem {
  id: string;
  code: string;
  confirmedAt: string | null;
  orderDate: string;
  total: string | number;
  paidAmount: string | number;
  balanceDue: string | number;
  paymentStatus: string;
  sellerCommissionStatus: SellerCommissionStatusType;
  sellerCommissionPct?: string | number | null;
  sellerCommissionAmount?: string | number | null;
  sellerPaidAt?: string | null;
  estimatedCommissionPct?: string;
  estimatedCommissionAmount?: string;
  customer?: {
    id: string;
    legalName: string;
    tradeName?: string | null;
    taxId?: string | null;
  } | null;
  warehouse?: {
    id: string;
    code: string;
    name: string;
  } | null;
  sellerPayout?: {
    id: string;
    code: string;
    createdAt: string;
    commissionPct: string | number;
  } | null;
}

export interface PayoutPreviewResponse {
  seller: SellerOption;
  periodType: PayoutPeriodType;
  periodStart: string;
  periodEnd: string;
  commissionPct: number;
  summary: {
    pendingCount: number;
    pendingSalesTotal: string;
    estimatedCommissionTotal: string;
    paidCount: number;
    paidSalesTotal: string;
    alreadyPaidCommissionTotal: string;
  };
  pendingOrders: PayoutOrderItem[];
  paidOrders: PayoutOrderItem[];
}

export interface SellerPayoutRecord {
  id: string;
  code: string;
  sellerId: string;
  periodType: PayoutPeriodType;
  periodStart: string;
  periodEnd: string;
  commissionPct: string | number;
  salesTotal: string | number;
  commissionAmount: string | number;
  paymentMethod: PaymentMethodType;
  reference?: string | null;
  notes?: string | null;
  createdAt: string;
  seller?: SellerOption;
  createdBy?: {
    firstName: string;
    lastName: string;
  };
  orders?: PayoutOrderItem[];
  _count?: {
    orders: number;
  };
}

interface SellerPayoutsPageProps {
  apiBaseUrl?: string;
}

function normalizeApiV1(base: string): string {
  const clean = base.trim().replace(/\/+$/, '');
  if (!clean) return '/api/v1';
  if (clean.endsWith('/api/v1')) return clean;
  if (clean.endsWith('/api')) return `${clean}/v1`;
  return `${clean}/api/v1`;
}

function resolveApiV1Base(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configured) {
    return normalizeApiV1(configured);
  }
  if (typeof window !== 'undefined') {
    return '/api/v1';
  }
  return 'http://localhost:3001/api/v1';
}

const DEFAULT_API_BASE = resolveApiV1Base();

const CSRF_COOKIE_CANDIDATES = [
  'euma_csrf_token',
  'eumaquimin_csrf',
  'csrf_token',
  'csrfToken',
  'XSRF-TOKEN',
  'xsrf-token',
];

function getCookieValue(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const cookies = document.cookie ? document.cookie.split('; ') : [];
  for (const row of cookies) {
    const idx = row.indexOf('=');
    if (idx === -1) continue;
    const key = decodeURIComponent(row.slice(0, idx).trim());
    if (key === name) {
      return decodeURIComponent(row.slice(idx + 1).trim());
    }
  }
  return undefined;
}

function findCsrfToken(): string | undefined {
  for (const candidate of CSRF_COOKIE_CANDIDATES) {
    const val = getCookieValue(candidate);
    if (val) return val;
  }
  if (typeof document !== 'undefined' && document.cookie) {
    const cookies = document.cookie.split('; ');
    for (const row of cookies) {
      const idx = row.indexOf('=');
      if (idx === -1) continue;
      const key = decodeURIComponent(row.slice(0, idx).trim()).toLowerCase();
      if (key.includes('csrf') || key.includes('xsrf')) {
        const val = decodeURIComponent(row.slice(idx + 1).trim());
        if (val) return val;
      }
    }
  }
  return undefined;
}

function formatMoney(value: string | number | null | undefined): string {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) return '0.00';
  return num.toLocaleString('es-BO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-BO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatPeriodLabel(periodType: PayoutPeriodType): string {
  if (periodType === 'DAY') return 'Jornada (Día)';
  if (periodType === 'WEEK') return 'Semana';
  return 'Mes';
}

function getSellerDisplayName(seller?: SellerOption): string {
  if (!seller) return 'Vendedor';
  const fullName = [seller.user?.firstName, seller.user?.lastName]
    .filter(Boolean)
    .join(' ')
    .trim();
  return fullName ? `${seller.code} · ${fullName}` : seller.code;
}

function todayDateInputValue(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function SellerPayoutsPage({
  apiBaseUrl = DEFAULT_API_BASE,
}: SellerPayoutsPageProps) {
  const effectiveApiBase = useMemo(
    () => normalizeApiV1(apiBaseUrl || DEFAULT_API_BASE),
    [apiBaseUrl],
  );

  const [sellers, setSellers] = useState<SellerOption[]>([]);
  const [selectedSellerId, setSelectedSellerId] = useState<string>('');
  const [sellerSearch, setSellerSearch] = useState<string>('');
  const [periodType, setPeriodType] = useState<PayoutPeriodType>('DAY');
  const [anchorDate, setAnchorDate] = useState<string>(todayDateInputValue());
  const [commissionPct, setCommissionPct] = useState<string>('10');
  const [statusFilter, setStatusFilter] = useState<'ALL' | SellerCommissionStatusType>('ALL');

  const [preview, setPreview] = useState<PayoutPreviewResponse | null>(null);
  const [history, setHistory] = useState<SellerPayoutRecord[]>([]);
  const [loadingSellers, setLoadingSellers] = useState<boolean>(false);
  const [loadingPreview, setLoadingPreview] = useState<boolean>(false);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [submittingPayout, setSubmittingPayout] = useState<boolean>(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal de confirmación de pago
  const [isPayModalOpen, setIsPayModalOpen] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('CASH');
  const [reference, setReference] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Recibo de constancia para el vendedor
  const [receiptPayout, setReceiptPayout] = useState<SellerPayoutRecord | null>(null);

  const authorizedRequest = useCallback(
    async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      if (init?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }

      if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
        let csrfToken = findCsrfToken();
        if (!csrfToken) {
          await fetch(`${effectiveApiBase}/auth/me`, {
            method: 'GET',
            credentials: 'include',
          }).catch(() => null);
          csrfToken = findCsrfToken();
        }
        if (csrfToken && !headers.has('x-csrf-token')) {
          headers.set('x-csrf-token', csrfToken);
        }
      }

      const response = await fetch(`${effectiveApiBase}${path}`, {
        ...init,
        headers,
        credentials: 'include',
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const message =
          data?.message ||
          data?.error?.message ||
          `Error en la solicitud (${response.status})`;
        throw new Error(Array.isArray(message) ? message.join(', ') : message);
      }
      return data as T;
    },
    [effectiveApiBase],
  );

  const loadSellers = useCallback(async () => {
    setLoadingSellers(true);
    try {
      const res = await authorizedRequest<{ data?: SellerOption[] } | SellerOption[]>(
        '/sellers?pageSize=100',
      );
      const list = Array.isArray(res) ? res : res?.data ?? [];
      setSellers(list);
      if (!selectedSellerId && list.length > 0) {
        const firstActive: SellerOption | undefined =
          list.find((s) => s.isActive) ?? list[0];
        if (firstActive) {
          setSelectedSellerId(firstActive.id);
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudieron cargar los vendedores.',
      );
    } finally {
      setLoadingSellers(false);
    }
  }, [authorizedRequest, selectedSellerId]);

  const loadPreview = useCallback(async () => {
    if (!selectedSellerId) return;
    setLoadingPreview(true);
    setErrorMsg(null);
    try {
      const pctNum = Math.max(0, Math.min(100, Number(commissionPct) || 0));
      const params = new URLSearchParams({
        sellerId: selectedSellerId,
        periodType,
        anchorDate,
        commissionPct: String(pctNum),
      });
      const data = await authorizedRequest<PayoutPreviewResponse>(
        `/seller-payouts/preview?${params.toString()}`,
      );
      setPreview(data);
    } catch (err) {
      setPreview(null);
      setErrorMsg(
        err instanceof Error ? err.message : 'Error al consultar las ventas del período.',
      );
    } finally {
      setLoadingPreview(false);
    }
  }, [authorizedRequest, selectedSellerId, periodType, anchorDate, commissionPct]);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const params = new URLSearchParams({ page: '1', pageSize: '15' });
      if (selectedSellerId) {
        params.set('sellerId', selectedSellerId);
      }
      const res = await authorizedRequest<{ data?: SellerPayoutRecord[] }>(
        `/seller-payouts?${params.toString()}`,
      );
      setHistory(res?.data ?? []);
    } catch {
      // Silencioso en historial secundario
    } finally {
      setLoadingHistory(false);
    }
  }, [authorizedRequest, selectedSellerId]);

  const handleOpenReceipt = useCallback(
    async (payout: SellerPayoutRecord) => {
      try {
        const detailed = await authorizedRequest<SellerPayoutRecord>(
          `/seller-payouts/${payout.id}`,
        );
        setReceiptPayout(detailed);
      } catch {
        setReceiptPayout(payout);
      }
    },
    [authorizedRequest],
  );

  useEffect(() => {
    loadSellers();
  }, [loadSellers]);

  useEffect(() => {
    if (selectedSellerId) {
      loadPreview();
      loadHistory();
    }
  }, [selectedSellerId, periodType, anchorDate, loadPreview, loadHistory]);

  const filteredSellers = useMemo(() => {
    const q = sellerSearch.trim().toLowerCase();
    if (!q) return sellers;
    return sellers.filter((s) =>
      getSellerDisplayName(s).toLowerCase().includes(q),
    );
  }, [sellers, sellerSearch]);

  const allPeriodOrders = useMemo(() => {
    if (!preview) return [];
    const combined: PayoutOrderItem[] = [
      ...(preview.pendingOrders ?? []),
      ...(preview.paidOrders ?? []),
    ];
    combined.sort((a, b) => {
      const da = new Date(a.confirmedAt ?? a.orderDate).getTime();
      const db = new Date(b.confirmedAt ?? b.orderDate).getTime();
      return da - db;
    });
    if (statusFilter === 'ALL') return combined;
    return combined.filter((o) => o.sellerCommissionStatus === statusFilter);
  }, [preview, statusFilter]);

  const handleConfirmPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSellerId) return;

    const pctNum = Number(commissionPct);
    if (Number.isNaN(pctNum) || pctNum < 0 || pctNum > 100) {
      setErrorMsg('El porcentaje de pago debe estar entre 0% y 100%.');
      return;
    }

    setSubmittingPayout(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const created = await authorizedRequest<SellerPayoutRecord>(
        '/seller-payouts',
        {
          method: 'POST',
          body: JSON.stringify({
            sellerId: selectedSellerId,
            periodType,
            anchorDate,
            commissionPct: pctNum,
            paymentMethod,
            reference: reference.trim() || undefined,
            notes: notes.trim() || undefined,
          }),
        },
      );

      setIsPayModalOpen(false);
      setReference('');
      setNotes('');
      setReceiptPayout(created);
      setSuccessMsg(
        `Liquidación ${created.code} registrada por Bs ${formatMoney(created.commissionAmount)} (${formatMoney(created.commissionPct)}% sobre Bs ${formatMoney(created.salesTotal)}). Recibo generado para constancia del vendedor.`,
      );
      await Promise.all([loadPreview(), loadHistory()]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo registrar el pago al vendedor.',
      );
    } finally {
      setSubmittingPayout(false);
    }
  };

  const pendingCount = Number(preview?.summary.pendingCount ?? 0);

  return (
    <div className="space-y-6 p-4 md:p-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            <Wallet className="h-6 w-6 text-emerald-600" />
            Pago a Vendedores y Comisiones
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Filtra ventas por vendedor, selecciona jornada, semana o mes, define el porcentaje y registra pagos con recibo de constancia.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExportExcelButton
            path="/seller-payouts/export"
            params={{
              sellerId: selectedSellerId || undefined,
              periodType,
            }}
            fallbackFilename="liquidaciones-vendedores.xlsx"
          />
          <button
            type="button"
            onClick={() => {
              loadPreview();
              loadHistory();
            }}
            disabled={loadingPreview || !selectedSellerId}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-4 w-4 ${loadingPreview ? 'animate-spin' : ''}`} />
            Actualizar
          </button>

          <button
            type="button"
            onClick={() => setIsPayModalOpen(true)}
            disabled={!preview || pendingCount === 0 || submittingPayout}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <BadgeCheck className="h-4 w-4" />
            Pagar {formatPeriodLabel(periodType)} ({pendingCount})
          </button>
        </div>
      </div>

      {/* Alertas */}
      {errorMsg && (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-800 dark:bg-red-950/50 dark:text-red-200">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
          <span>{successMsg}</span>
          {receiptPayout && (
            <button
              type="button"
              onClick={() => setReceiptPayout(receiptPayout)}
              className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <FileText className="h-3.5 w-3.5" />
              Ver recibo
            </button>
          )}
        </div>
      )}

      {/* Filtros principales */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
          <Filter className="h-4 w-4 text-slate-500" />
          Parámetros de liquidación
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
          {/* Buscador + Selector de Vendedor */}
          <div className="space-y-1.5 lg:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Vendedor
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={sellerSearch}
                  onChange={(e) => setSellerSearch(e.target.value)}
                  placeholder="Buscar vendedor..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-8 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
              <select
                value={selectedSellerId}
                onChange={(e) => setSelectedSellerId(e.target.value)}
                disabled={loadingSellers}
                className="flex-[1.4] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">
                  {loadingSellers ? 'Cargando vendedores...' : 'Seleccione un vendedor'}
                </option>
                {filteredSellers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {getSellerDisplayName(s)} {!s.isActive ? '(Inactivo)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Período */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Período a pagar
            </label>
            <div className="grid grid-cols-3 rounded-lg border border-slate-300 p-0.5 dark:border-slate-700">
              {(
                [
                  { id: 'DAY', label: 'Jornada' },
                  { id: 'WEEK', label: 'Semana' },
                  { id: 'MONTH', label: 'Mes' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPeriodType(item.id)}
                  className={`rounded-md py-1.5 text-xs font-semibold transition ${
                    periodType === item.id
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Fecha de referencia */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400">
              <CalendarDays className="h-3.5 w-3.5" />
              Fecha de referencia
            </label>
            <input
              type="date"
              value={anchorDate}
              onChange={(e) => setAnchorDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {/* Porcentaje configurable */}
          <div className="space-y-1.5">
            <label className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1">
                <Percent className="h-3.5 w-3.5" />
                Porcentaje (%)
              </span>
              <div className="flex gap-1">
                {[5, 10, 15].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCommissionPct(String(preset))}
                    className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    {preset}%
                  </button>
                ))}
              </div>
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={commissionPct}
                onChange={(e) => setCommissionPct(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={loadPreview}
                className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Calcular
              </button>
            </div>
          </div>
        </div>

        {preview && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span className="flex items-center gap-1.5">
              <UserCheck className="h-4 w-4 text-emerald-600" />
              Vendedor:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {getSellerDisplayName(preview.seller)}
              </strong>
            </span>
            <span>
              Rango ({formatPeriodLabel(preview.periodType)}):{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {formatDateTime(preview.periodStart)} — {formatDateTime(preview.periodEnd)}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Tarjetas de resumen */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900/60 dark:bg-amber-950/20">
          <div className="flex items-center justify-between text-xs font-medium text-amber-800 dark:text-amber-300">
            <span>Ventas Pendientes</span>
            <Clock className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-amber-950 dark:text-amber-100">
            Bs {formatMoney(preview?.summary.pendingSalesTotal)}
          </p>
          <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
            {preview?.summary.pendingCount ?? 0} venta(s) por pagar al vendedor
          </p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
          <div className="flex items-center justify-between text-xs font-medium text-emerald-800 dark:text-emerald-300">
            <span>A Pagar ({formatMoney(preview?.commissionPct ?? commissionPct)}%)</span>
            <DollarSign className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-950 dark:text-emerald-100">
            Bs {formatMoney(preview?.summary.estimatedCommissionTotal)}
          </p>
          <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
            Calculado sobre ventas pendientes del período
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
            <span>Ventas Ya Pagadas</span>
            <CheckCircle2 className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            Bs {formatMoney(preview?.summary.paidSalesTotal)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {preview?.summary.paidCount ?? 0} venta(s) ya liquidadas
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
            <span>Comisión Ya Pagada</span>
            <BadgeCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            Bs {formatMoney(preview?.summary.alreadyPaidCommissionTotal)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            En el período consultado
          </p>
        </div>
      </div>

      {/* Tabla de ventas del período */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Ventas confirmadas del período
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cada venta muestra si su pago/comisión al vendedor está pendiente o ya fue pagado.
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {(
              [
                { key: 'ALL', label: 'Todas' },
                { key: 'PENDING', label: 'Pendientes' },
                { key: 'PAID', label: 'Pagadas' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  statusFilter === tab.key
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 text-left">Venta</th>
                <th className="px-4 py-3 text-left">Fecha</th>
                <th className="px-4 py-3 text-left">Cliente</th>
                <th className="px-4 py-3 text-right">Total Venta</th>
                <th className="px-4 py-3 text-right">% Aplicado</th>
                <th className="px-4 py-3 text-right">Monto Vendedor</th>
                <th className="px-4 py-3 text-center">Estado Vendedor</th>
                <th className="px-4 py-3 text-left">Liquidación</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loadingPreview ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    Cargando ventas del período...
                  </td>
                </tr>
              ) : allPeriodOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                    No hay ventas confirmadas para este vendedor en el período seleccionado.
                  </td>
                </tr>
              ) : (
                allPeriodOrders.map((order) => {
                  const isPaid = order.sellerCommissionStatus === 'PAID';
                  const pctDisplay = isPaid
                    ? order.sellerCommissionPct
                    : order.estimatedCommissionPct ?? commissionPct;
                  const amountDisplay = isPaid
                    ? order.sellerCommissionAmount
                    : order.estimatedCommissionAmount ??
                      (Number(order.total) * (Number(commissionPct) || 0)) / 100;

                  return (
                    <tr
                      key={order.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                        {order.code}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                        {formatDateTime(order.confirmedAt ?? order.orderDate)}
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                        {order.customer?.legalName ||
                          order.customer?.tradeName ||
                          'Cliente general'}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                        Bs {formatMoney(order.total)}
                      </td>
                      <td className="px-4 py-3 text-right text-slate-600 dark:text-slate-400">
                        {formatMoney(pctDisplay)}%
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                        Bs {formatMoney(amountDisplay)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        {isPaid ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Pagada al vendedor
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                            <Clock className="h-3.5 w-3.5" />
                            Pendiente
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                        {order.sellerPayout?.code ? (
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {order.sellerPayout.code}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Historial de liquidaciones */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 p-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-slate-500" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Historial de liquidaciones registradas
            </h2>
          </div>
          {loadingHistory && (
            <span className="text-xs text-slate-500">Cargando...</span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 text-left">Código</th>
                <th className="px-4 py-3 text-left">Fecha Pago</th>
                <th className="px-4 py-3 text-left">Vendedor</th>
                <th className="px-4 py-3 text-left">Período</th>
                <th className="px-4 py-3 text-right">Ventas</th>
                <th className="px-4 py-3 text-right">%</th>
                <th className="px-4 py-3 text-right">Pagado</th>
                <th className="px-4 py-3 text-center">Método</th>
                <th className="px-4 py-3 text-left">Referencia</th>
                <th className="px-4 py-3 text-right">Constancia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-6 text-center text-slate-500">
                    No hay liquidaciones registradas aún.
                  </td>
                </tr>
              ) : (
                history.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                      {item.code}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {formatDateTime(item.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {getSellerDisplayName(item.seller)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {formatPeriodLabel(item.periodType)}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                      Bs {formatMoney(item.salesTotal)}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600 dark:text-slate-400">
                      {formatMoney(item.commissionPct)}%
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                      Bs {formatMoney(item.commissionAmount)}
                    </td>
                    <td className="px-4 py-3 text-center text-xs font-medium">
                      {item.paymentMethod === 'QR' ? 'QR' : 'Efectivo'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                      {item.reference || '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleOpenReceipt(item)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        Recibo
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de confirmación de pago al vendedor */}
      {isPayModalOpen && preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Confirmar Pago al Vendedor
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Las {preview.summary.pendingCount} venta(s) pendientes del período pasarán a{' '}
              <strong>Pagada al vendedor</strong> y se emitirá el recibo de constancia.
            </p>

            <form onSubmit={handleConfirmPayout} className="mt-4 space-y-4">
              <div className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/70">
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Vendedor:</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {getSellerDisplayName(preview.seller)}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Período:</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {formatPeriodLabel(preview.periodType)}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Ventas pendientes:</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    Bs {formatMoney(preview.summary.pendingSalesTotal)}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Porcentaje:</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {formatMoney(commissionPct)}%
                  </span>
                </div>
                <div className="mt-1 flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-emerald-700 dark:border-slate-700 dark:text-emerald-400">
                  <span>Total a pagar:</span>
                  <span>Bs {formatMoney(preview.summary.estimatedCommissionTotal)}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Método de pago
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodType)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                >
                  <option value="CASH">Efectivo</option>
                  <option value="QR">Transferencia / QR</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Referencia / Comprobante (opcional)
                </label>
                <input
                  type="text"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="Ej. Recibo #045 o comprobante QR"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Observaciones (opcional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Notas adicionales de la liquidación..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsPayModalOpen(false)}
                  disabled={submittingPayout}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingPayout}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {submittingPayout ? 'Registrando...' : 'Confirmar y Emitir Recibo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Recibo de Constancia para el Vendedor */}
      {receiptPayout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 print:static print:bg-transparent print:p-0">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 print:max-h-none print:border-0 print:shadow-none">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
                  EUMAQUIMIN · Constancia de Pago a Vendedor
                </p>
                <h3 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
                  Recibo de Liquidación {receiptPayout.code}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Emitido el {formatDateTime(receiptPayout.createdAt)}
                </p>
              </div>

              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-700"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Imprimir / Guardar PDF
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptPayout(null)}
                  className="rounded-lg border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  aria-label="Cerrar recibo"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 text-xs sm:grid-cols-2 dark:bg-slate-800/60">
              <div>
                <span className="text-slate-500">Vendedor:</span>
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {getSellerDisplayName(receiptPayout.seller)}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Período liquidado:</span>
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {formatPeriodLabel(receiptPayout.periodType)}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Rango del período:</span>
                <p className="font-medium text-slate-800 dark:text-slate-200">
                  {formatDateTime(receiptPayout.periodStart)} —{' '}
                  {formatDateTime(receiptPayout.periodEnd)}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Método de pago y referencia:</span>
                <p className="font-medium text-slate-800 dark:text-slate-200">
                  {receiptPayout.paymentMethod === 'QR' ? 'Transferencia / QR' : 'Efectivo'}
                  {receiptPayout.reference ? ` · Ref: ${receiptPayout.reference}` : ''}
                </p>
              </div>
            </div>

            {receiptPayout.orders && receiptPayout.orders.length > 0 && (
              <div className="mt-4">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Detalle de ventas incluidas ({receiptPayout.orders.length})
                </h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
                    <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800/60">
                      <tr>
                        <th className="px-3 py-2 text-left">Venta</th>
                        <th className="px-3 py-2 text-left">Cliente</th>
                        <th className="px-3 py-2 text-right">Total</th>
                        <th className="px-3 py-2 text-right">Comisión</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {receiptPayout.orders.map((ord) => (
                        <tr key={ord.id}>
                          <td className="px-3 py-2 font-medium">{ord.code}</td>
                          <td className="px-3 py-2">
                            {ord.customer?.legalName ||
                              ord.customer?.tradeName ||
                              'Cliente general'}
                          </td>
                          <td className="px-3 py-2 text-right">
                            Bs {formatMoney(ord.total)}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                            Bs {formatMoney(ord.sellerCommissionAmount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-sm dark:border-emerald-900 dark:bg-emerald-950/30">
              <div className="flex justify-between py-1">
                <span className="text-slate-600 dark:text-slate-300">Total de ventas liquidadas:</span>
                <span className="font-semibold">Bs {formatMoney(receiptPayout.salesTotal)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-600 dark:text-slate-300">Porcentaje aplicado:</span>
                <span className="font-semibold">{formatMoney(receiptPayout.commissionPct)}%</span>
              </div>
              <div className="mt-1 flex justify-between border-t border-emerald-200 pt-2 text-base font-bold text-emerald-800 dark:border-emerald-800 dark:text-emerald-300">
                <span>Monto pagado al vendedor:</span>
                <span>Bs {formatMoney(receiptPayout.commissionAmount)}</span>
              </div>
            </div>

            {receiptPayout.notes && (
              <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">
                <strong>Observaciones:</strong> {receiptPayout.notes}
              </p>
            )}

            <div className="mt-8 grid grid-cols-2 gap-8 pt-6 text-center text-xs text-slate-500">
              <div className="border-t border-slate-300 pt-2 dark:border-slate-700">
                Entregado por (Administración)
              </div>
              <div className="border-t border-slate-300 pt-2 dark:border-slate-700">
                Recibido conforme ({getSellerDisplayName(receiptPayout.seller)})
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SellerPayoutsPage;
