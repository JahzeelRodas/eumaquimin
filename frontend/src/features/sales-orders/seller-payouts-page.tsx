'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  CalendarCheck,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  Clock,
  DollarSign,
  FileText,
  Filter,
  History,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';

import { ExportExcelButton } from '@/components/shared/export-excel-button';

export type PayoutPeriodType = 'DAY' | 'WEEK' | 'MONTH';
export type PaymentMethodType = 'CASH' | 'QR';
export type AttendanceDayStatus = 'PRESENT' | 'ABSENT' | 'HALF_DAY' | 'JUSTIFIED';

export interface SellerOption {
  id: string;
  code: string;
  isActive: boolean;
  monthlySalary?: string | number | null;
  baseMonthlySalary?: string | number | null;
  salary?: string | number | null;
  user?: {
    id: string;
    firstName: string;
    lastName: string;
    email?: string;
  };
}

export interface AttendanceDayRecord {
  date: string; // YYYY-MM-DD
  dayLabel: string;
  status: AttendanceDayStatus;
  notes?: string | null;
  workedWeight: number; // 1 = presente/justificado, 0.5 = medio día, 0 = falta
}

export interface SellerAttendanceSummary {
  sellerId: string;
  month: string; // YYYY-MM
  targetWorkingDays: number; // Por defecto 20 días trabajados al mes
  daysWorked: number; // Días efectivos trabajados (incluye justificados si aplica)
  daysAbsent: number; // Días de falta descontables
  halfDays: number;
  justifiedDays: number;
  dailyRate: number; // Sueldo mensual / días objetivo (ej. 20)
  deductionAmount: number; // Días faltados * tarifa diaria
  netSalaryAmount: number; // Sueldo mensual - descuento (o días trabajados * tarifa diaria)
  records: AttendanceDayRecord[];
}

export interface SellerSalaryPayoutRecord {
  id: string;
  code: string;
  sellerId: string;
  periodType: PayoutPeriodType;
  periodStart: string;
  periodEnd: string;
  monthlySalary: string | number;
  targetWorkingDays: number;
  daysWorked: number;
  daysAbsent: number;
  dailyRate: string | number;
  deductionAmount: string | number;
  netSalaryAmount: string | number;
  paymentMethod: PaymentMethodType;
  reference?: string | null;
  notes?: string | null;
  createdAt: string;
  seller?: SellerOption;
  createdBy?: {
    firstName: string;
    lastName: string;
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

function formatDays(value: string | number | null | undefined): string {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) return '0';
  return Number.isInteger(num)
    ? String(num)
    : num.toLocaleString('es-BO', {
        minimumFractionDigits: 1,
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

function getSellerBaseSalary(seller?: SellerOption): number {
  if (!seller) return 0;
  const raw = seller.monthlySalary ?? seller.baseMonthlySalary ?? seller.salary ?? 0;
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function todayDateInputValue(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function monthFromAnchorDate(anchorDate: string): string {
  if (/^\d{4}-\d{2}/.test(anchorDate)) {
    return anchorDate.slice(0, 7);
  }
  return todayDateInputValue().slice(0, 7);
}

function buildCurrentDayRecord(
  targetDate: string,
  existingRecords?: AttendanceDayRecord[],
): AttendanceDayRecord[] {
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(targetDate)
    ? targetDate
    : todayDateInputValue();
  const saved = (existingRecords ?? []).find((rec) => rec.date === cleanDate);
  if (saved) {
    return [
      {
        ...saved,
        workedWeight:
          saved.status === 'ABSENT'
            ? 0
            : saved.status === 'HALF_DAY'
              ? 0.5
              : 1,
      },
    ];
  }

  const [yStr, mStr, dStr] = cleanDate.split('-');
  const dt = new Date(Number(yStr), (Number(mStr) || 1) - 1, Number(dStr) || 1);
  const weekday = dt.toLocaleDateString('es-BO', { weekday: 'long' });
  return [
    {
      date: cleanDate,
      dayLabel: `Hoy (${weekday})`,
      status: 'PRESENT',
      notes: '',
      workedWeight: 1,
    },
  ];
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
  const [periodType, setPeriodType] = useState<PayoutPeriodType>('MONTH');
  const [anchorDate, setAnchorDate] = useState<string>(todayDateInputValue());

  // Parámetros de sueldo fijo y control de asistencia (base 20 días trabajados al mes)
  const [monthlySalaryInput, setMonthlySalaryInput] = useState<string>('3000');
  const [targetWorkingDaysInput, setTargetWorkingDaysInput] = useState<string>('20');
  const [manualAbsencesInput, setManualAbsencesInput] = useState<string>('0');
  const [attendanceDays, setAttendanceDays] = useState<AttendanceDayRecord[]>(() =>
    buildCurrentDayRecord(todayDateInputValue()),
  );
  const [attendanceMode, setAttendanceMode] = useState<'CALENDAR' | 'QUICK'>('CALENDAR');
  const [attendanceFilter, setAttendanceFilter] = useState<'ALL' | AttendanceDayStatus>('ALL');

  const [history, setHistory] = useState<SellerSalaryPayoutRecord[]>([]);
  const [loadingSellers, setLoadingSellers] = useState<boolean>(false);
  const [loadingAttendance, setLoadingAttendance] = useState<boolean>(false);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);
  const [savingAttendance, setSavingAttendance] = useState<boolean>(false);
  const [submittingPayout, setSubmittingPayout] = useState<boolean>(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal de confirmación de pago
  const [isPayModalOpen, setIsPayModalOpen] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('CASH');
  const [reference, setReference] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Reporte de cálculo mensual: oculto hasta que el administrador lo solicite
  const [showMonthlyReport, setShowMonthlyReport] = useState<boolean>(false);

  // Recibo de constancia para el vendedor
  const [receiptPayout, setReceiptPayout] = useState<SellerSalaryPayoutRecord | null>(null);

  const selectedMonth = useMemo(() => monthFromAnchorDate(anchorDate), [anchorDate]);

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
          const sellerSalary = getSellerBaseSalary(firstActive);
          if (sellerSalary > 0) {
            setMonthlySalaryInput(String(sellerSalary));
          }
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

  const loadAttendance = useCallback(async () => {
    if (!selectedSellerId) return;
    setLoadingAttendance(true);
    setErrorMsg(null);
    const targetDays = Math.max(1, Number(targetWorkingDaysInput) || 20);
    try {
      const params = new URLSearchParams({
        sellerId: selectedSellerId,
        month: selectedMonth,
        targetWorkingDays: String(targetDays),
      });
      const data = await authorizedRequest<SellerAttendanceSummary>(
        `/seller-attendance?${params.toString()}`,
      );
      if (data?.targetWorkingDays && data.targetWorkingDays > 0) {
        setTargetWorkingDaysInput(String(data.targetWorkingDays));
      }
      const rows = buildCurrentDayRecord(anchorDate, data?.records);
      setAttendanceDays(rows);
      const absentCount =
        typeof data?.daysAbsent === 'number'
          ? data.daysAbsent
          : rows.filter((r) => r.status === 'ABSENT').length;
      setManualAbsencesInput(String(absentCount));
    } catch {
      const fallbackRows = buildCurrentDayRecord(anchorDate);
      setAttendanceDays(fallbackRows);
    } finally {
      setLoadingAttendance(false);
    }
  }, [authorizedRequest, selectedSellerId, selectedMonth, targetWorkingDaysInput]);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const params = new URLSearchParams({ page: '1', pageSize: '15' });
      if (selectedSellerId) {
        params.set('sellerId', selectedSellerId);
      }
      const res = await authorizedRequest<{ data?: SellerSalaryPayoutRecord[] }>(
        `/seller-salary-payouts?${params.toString()}`,
      );
      setHistory(res?.data ?? []);
    } catch {
      // Silencioso en historial secundario
    } finally {
      setLoadingHistory(false);
    }
  }, [authorizedRequest, selectedSellerId]);

  const handleOpenReceipt = useCallback(
    async (payout: SellerSalaryPayoutRecord) => {
      try {
        const detailed = await authorizedRequest<SellerSalaryPayoutRecord>(
          `/seller-salary-payouts/${payout.id}`,
        );
        setReceiptPayout(detailed);
      } catch {
        setReceiptPayout(payout);
      }
    },
    [authorizedRequest],
  );

  useEffect(() => {
    void loadSellers();
  }, [loadSellers]);

  useEffect(() => {
    if (!selectedSellerId) return;
    const sellerObj = sellers.find((s) => s.id === selectedSellerId);
    const sellerSalary = getSellerBaseSalary(sellerObj);
    if (sellerSalary > 0) {
      setMonthlySalaryInput(String(sellerSalary));
    }
    void loadAttendance();
    void loadHistory();
  }, [selectedSellerId, selectedMonth, anchorDate, sellers, loadAttendance, loadHistory]);

  const filteredSellers = useMemo(() => {
    const q = sellerSearch.trim().toLowerCase();
    if (!q) return sellers;
    return sellers.filter((s) =>
      getSellerDisplayName(s).toLowerCase().includes(q),
    );
  }, [sellers, sellerSearch]);

  const selectedSeller = useMemo(
    () => sellers.find((s) => s.id === selectedSellerId),
    [sellers, selectedSellerId],
  );

  // Cálculo de sueldo fijo (base 20 días al mes): solo descuenta faltas/medios días registrados
  const salaryCalc = useMemo(() => {
    const monthlySalary = Math.max(0, Number(monthlySalaryInput) || 0);
    const targetWorkingDays = Math.max(1, Number(targetWorkingDaysInput) || 20);
    const dailyRate = monthlySalary / targetWorkingDays;

    let daysAbsent = 0;
    let halfDays = 0;
    let justifiedDays = 0;
    let deductedDays = 0;

    if (attendanceMode === 'QUICK') {
      const rawAbsent = Math.max(0, Number(manualAbsencesInput) || 0);
      daysAbsent = Math.min(targetWorkingDays, rawAbsent);
      deductedDays = daysAbsent;
    } else {
      daysAbsent = attendanceDays.filter((d) => d.status === 'ABSENT').length;
      halfDays = attendanceDays.filter((d) => d.status === 'HALF_DAY').length;
      justifiedDays = attendanceDays.filter((d) => d.status === 'JUSTIFIED').length;
      deductedDays = daysAbsent + halfDays * 0.5;
    }

    const clampedDeductedDays = Math.min(targetWorkingDays, deductedDays);
    const daysWorked = Math.max(0, targetWorkingDays - clampedDeductedDays);
    const deductionAmount = Number((clampedDeductedDays * dailyRate).toFixed(2));
    const netSalaryAmount = Math.max(
      0,
      Number((monthlySalary - deductionAmount).toFixed(2)),
    );

    return {
      monthlySalary,
      targetWorkingDays,
      dailyRate,
      daysWorked,
      daysAbsent,
      halfDays,
      justifiedDays,
      deductedDays: clampedDeductedDays,
      deductionAmount,
      netSalaryAmount,
    };
  }, [
    monthlySalaryInput,
    targetWorkingDaysInput,
    attendanceMode,
    manualAbsencesInput,
    attendanceDays,
  ]);

  const handleSetDayStatus = (dateStr: string, status: AttendanceDayStatus) => {
    setAttendanceMode('CALENDAR');
    setAttendanceDays((prev) =>
      prev.map((row) =>
        row.date === dateStr
          ? {
              ...row,
              status,
              workedWeight:
                status === 'ABSENT' ? 0 : status === 'HALF_DAY' ? 0.5 : 1,
            }
          : row,
      ),
    );
  };

  const handleDayNotesChange = (dateStr: string, noteText: string) => {
    setAttendanceDays((prev) =>
      prev.map((row) => (row.date === dateStr ? { ...row, notes: noteText } : row)),
    );
  };

  const handleApplyQuickAbsences = (absencesVal: number) => {
    setAttendanceMode('QUICK');
    const clamped = Math.max(0, Math.min(salaryCalc.targetWorkingDays, absencesVal));
    setManualAbsencesInput(String(clamped));
    setAttendanceDays((prev) =>
      prev.map((row, index) => {
        const isAbsent = index >= prev.length - Math.floor(clamped) && index < prev.length;
        const status: AttendanceDayStatus = isAbsent ? 'ABSENT' : 'PRESENT';
        return {
          ...row,
          status,
          workedWeight: isAbsent ? 0 : 1,
        };
      }),
    );
  };

  const handleSaveAttendance = async () => {
    if (!selectedSellerId) {
      setErrorMsg('Seleccione un vendedor antes de guardar la asistencia.');
      return;
    }
    setSavingAttendance(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await authorizedRequest('/seller-attendance', {
        method: 'POST',
        body: JSON.stringify({
          sellerId: selectedSellerId,
          month: selectedMonth,
          targetWorkingDays: salaryCalc.targetWorkingDays,
          daysWorked: salaryCalc.daysWorked,
          daysAbsent: salaryCalc.daysAbsent,
          records: attendanceDays,
        }),
      });
      setSuccessMsg(
        `Asistencia de ${getSellerDisplayName(selectedSeller)} (${selectedMonth}) guardada: ${formatDays(salaryCalc.daysWorked)} de ${salaryCalc.targetWorkingDays} días trabajados (${formatDays(salaryCalc.daysAbsent)} falta(s)).`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la asistencia en el servidor.',
      );
    } finally {
      setSavingAttendance(false);
    }
  };

  const visibleAttendanceDays = useMemo(() => {
    if (attendanceFilter === 'ALL') return attendanceDays;
    return attendanceDays.filter((d) => d.status === attendanceFilter);
  }, [attendanceDays, attendanceFilter]);

  const handleConfirmPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSellerId) return;

    if (salaryCalc.monthlySalary <= 0) {
      setErrorMsg('Ingrese un sueldo mensual válido mayor a 0.');
      return;
    }

    setSubmittingPayout(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const payload = {
        sellerId: selectedSellerId,
        compensationType: 'FIXED_SALARY',
        periodType,
        anchorDate,
        month: selectedMonth,
        monthlySalary: salaryCalc.monthlySalary,
        targetWorkingDays: salaryCalc.targetWorkingDays,
        daysWorked: salaryCalc.daysWorked,
        daysAbsent: salaryCalc.daysAbsent,
        dailyRate: Number(salaryCalc.dailyRate.toFixed(2)),
        deductionAmount: salaryCalc.deductionAmount,
        netSalaryAmount: salaryCalc.netSalaryAmount,
        paymentMethod,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        attendanceRecords: attendanceDays,
      };

      // Sin fallback local: si el servidor rechaza el pago, se muestra el error
      // real en vez de emitir un recibo falso que nunca se guardó.
      const created = await authorizedRequest<SellerSalaryPayoutRecord>(
        '/seller-salary-payouts',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );

      setIsPayModalOpen(false);
      setReference('');
      setNotes('');
      setReceiptPayout(created);
      setSuccessMsg(
        `Pago de sueldo ${created.code} registrado por Bs ${formatMoney(created.netSalaryAmount)} (${formatDays(created.daysWorked)}/${created.targetWorkingDays} días trabajados; descuento por faltas: Bs ${formatMoney(created.deductionAmount)}).`,
      );
      await Promise.all([loadAttendance(), loadHistory()]);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo registrar el pago al vendedor.',
      );
    } finally {
      setSubmittingPayout(false);
    }
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            <Wallet className="h-6 w-6 text-emerald-600" />
            Pago a Vendedores · Sueldo Fijo y Asistencia
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Política de sueldo fijo mensual por asistencia: cálculo base de {salaryCalc.targetWorkingDays} días trabajados al mes con descuento proporcional por faltas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowMonthlyReport((prev) => !prev)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <FileText className="h-4 w-4 text-emerald-600" />
            {showMonthlyReport ? 'Ocultar reporte' : 'Ver reporte'}
          </button>
          <a
            href="/dashboard/asistencia"
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 shadow-sm hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <QrCode className="h-4 w-4 text-emerald-600" />
            Escanear QR / Credenciales
          </a>
          <ExportExcelButton
            path="/seller-salary-payouts/export"
            params={{
              sellerId: selectedSellerId || undefined,
            }}
            fallbackFilename="sueldos-asistencia-vendedores.xlsx"
          />
          <button
            type="button"
            onClick={() => {
              void loadAttendance();
              void loadHistory();
            }}
            disabled={loadingAttendance || !selectedSellerId}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <RefreshCw className={`h-4 w-4 ${loadingAttendance ? 'animate-spin' : ''}`} />
            Actualizar
          </button>

          <button
            type="button"
            onClick={() => setIsPayModalOpen(true)}
            disabled={!selectedSellerId || salaryCalc.monthlySalary <= 0 || submittingPayout}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <BadgeCheck className="h-4 w-4" />
            Pagar Sueldo (Bs {formatMoney(salaryCalc.netSalaryAmount)})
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

      {/* Parámetros de sueldo fijo y días laborales */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
          <Filter className="h-4 w-4 text-slate-500" />
          Parámetros de sueldo fijo y período de asistencia
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-6">
          {/* Vendedor */}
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

          {/* Sueldo fijo mensual */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Sueldo fijo mensual (Bs)
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={monthlySalaryInput}
              onChange={(e) => setMonthlySalaryInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {/* Días trabajados base al mes (ej. 20) */}
          <div className="space-y-1.5">
            <label className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
              <span>Días base al mes</span>
              <button
                type="button"
                onClick={() => {
                  setTargetWorkingDaysInput('20');
                }}
                className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              >
                20 días
              </button>
            </label>
            <input
              type="number"
              min={1}
              max={31}
              step="1"
              value={targetWorkingDaysInput}
              onChange={(e) => {
                const nextVal = e.target.value;
                setTargetWorkingDaysInput(nextVal);

              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {/* Fecha de referencia / mes */}
          <div className="space-y-1.5">
            <label className="flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-400">
              <CalendarDays className="h-3.5 w-3.5" />
              Fecha / Mes ({selectedMonth})
            </label>
            <input
              type="date"
              value={anchorDate}
              onChange={(e) => setAnchorDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {/* Faltas rápidas */}
          <div className="space-y-1.5">
            <label className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
              <span>Faltas en el mes</span>
              <span className="text-[11px] text-emerald-700 dark:text-emerald-400">
                Bs {formatMoney(salaryCalc.dailyRate)}/día
              </span>
            </label>
            <input
              type="number"
              min={0}
              max={salaryCalc.targetWorkingDays}
              step="0.5"
              value={
                attendanceMode === 'QUICK'
                  ? manualAbsencesInput
                  : formatDays(salaryCalc.deductedDays)
              }
              onChange={(e) => handleApplyQuickAbsences(Number(e.target.value) || 0)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        {selectedSeller && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span className="flex items-center gap-1.5">
              <UserCheck className="h-4 w-4 text-emerald-600" />
              Vendedor:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {getSellerDisplayName(selectedSeller)}
              </strong>
            </span>
            <span>
              Fórmula: Bs {formatMoney(salaryCalc.monthlySalary)} ÷{' '}
              {salaryCalc.targetWorkingDays} días ={' '}
              <strong className="text-slate-800 dark:text-slate-200">
                Bs {formatMoney(salaryCalc.dailyRate)}/día
              </strong>{' '}
              · Descuento por {formatDays(salaryCalc.deductedDays)} día(s) no trabajado(s):{' '}
              <strong className="text-rose-600 dark:text-rose-400">
                -Bs {formatMoney(salaryCalc.deductionAmount)}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Reporte de cálculo mensual a solicitud del administrador */}
      {showMonthlyReport && (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
            <span>Días Trabajados</span>
            <CalendarCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {formatDays(salaryCalc.daysWorked)} / {salaryCalc.targetWorkingDays} días
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tarifa diaria: Bs {formatMoney(salaryCalc.dailyRate)}
          </p>
        </div>

        <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4 dark:border-rose-900/60 dark:bg-rose-950/20">
          <div className="flex items-center justify-between text-xs font-medium text-rose-800 dark:text-rose-300">
            <span>Días Faltados y Descuento</span>
            <CalendarOff className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-rose-950 dark:text-rose-100">
            -Bs {formatMoney(salaryCalc.deductionAmount)}
          </p>
          <p className="mt-1 text-xs text-rose-700 dark:text-rose-400">
            {formatDays(salaryCalc.deductedDays)} día(s) descontados sobre{' '}
            {salaryCalc.targetWorkingDays} días
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-400">
            <span>Sueldo Mensual Base</span>
            <Clock className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            Bs {formatMoney(salaryCalc.monthlySalary)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Mes de referencia: {selectedMonth}
          </p>
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
          <div className="flex items-center justify-between text-xs font-medium text-emerald-800 dark:text-emerald-300">
            <span>Sueldo Neto a Pagar</span>
            <DollarSign className="h-4 w-4" />
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-950 dark:text-emerald-100">
            Bs {formatMoney(salaryCalc.netSalaryAmount)}
          </p>
          <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
            {formatDays(salaryCalc.daysWorked)} días efectivos × Bs{' '}
            {formatMoney(salaryCalc.dailyRate)}
          </p>
        </div>
      </div>
      )}

      {/* Registro de asistencia del día actual */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
              <Users className="h-4 w-4 text-emerald-600" />
              Registro de asistencia del día ({anchorDate})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Registre la asistencia del día seleccionado. El descuento se calcula sobre {salaryCalc.targetWorkingDays} días trabajados al mes.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void handleSaveAttendance()}
            disabled={savingAttendance || !selectedSellerId}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-700"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {savingAttendance ? 'Guardando...' : 'Guardar asistencia del día'}
          </button>
        </div>

        {loadingAttendance ? (
          <div className="p-6 text-center text-sm text-slate-500">
            Cargando asistencia del día...
          </div>
        ) : (
          (() => {
            const currentDay = attendanceDays[0] ?? {
              date: anchorDate,
              dayLabel: 'Hoy',
              status: 'PRESENT' as AttendanceDayStatus,
              notes: '',
              workedWeight: 1,
            };
            const impact =
              currentDay.status === 'ABSENT'
                ? -salaryCalc.dailyRate
                : currentDay.status === 'HALF_DAY'
                  ? -salaryCalc.dailyRate * 0.5
                  : 0;

            return (
              <div className="grid grid-cols-1 items-center gap-4 p-4 md:grid-cols-12">
                <div className="md:col-span-3">
                  <span className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Fecha del registro
                  </span>
                  <p className="mt-0.5 text-base font-bold text-slate-900 dark:text-slate-100">
                    {currentDay.date}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {currentDay.dayLabel}
                  </p>
                </div>

                <div className="md:col-span-5">
                  <span className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
                    Estado de hoy
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        {
                          id: 'PRESENT',
                          label: 'Asistió',
                          activeCls: 'bg-emerald-600 text-white border-emerald-600',
                        },
                        {
                          id: 'ABSENT',
                          label: 'Faltó',
                          activeCls: 'bg-rose-600 text-white border-rose-600',
                        },
                        {
                          id: 'HALF_DAY',
                          label: 'Medio día',
                          activeCls: 'bg-amber-500 text-white border-amber-500',
                        },
                        {
                          id: 'JUSTIFIED',
                          label: 'Justificada',
                          activeCls: 'bg-sky-600 text-white border-sky-600',
                        },
                      ] as const
                    ).map((btn) => (
                      <button
                        key={btn.id}
                        type="button"
                        onClick={() => handleSetDayStatus(currentDay.date, btn.id)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                          currentDay.status === btn.id
                            ? btn.activeCls
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-4">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <label htmlFor="daily-attendance-notes">Observación del día</label>
                    <span className="font-semibold">
                      {impact < 0 ? (
                        <span className="text-rose-600 dark:text-rose-400">
                          Desc.: -Bs {formatMoney(Math.abs(impact))}
                        </span>
                      ) : (
                        <span className="text-emerald-700 dark:text-emerald-400">
                          Sin descuento
                        </span>
                      )}
                    </span>
                  </div>
                  <input
                    id="daily-attendance-notes"
                    type="text"
                    value={currentDay.notes ?? ''}
                    onChange={(e) =>
                      handleDayNotesChange(currentDay.date, e.target.value)
                    }
                    placeholder="Motivo o nota de hoy..."
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>
            );
          })()
        )}
      </div>

      {/* Historial de pagos de sueldo */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 p-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-slate-500" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Historial de pagos de sueldo registrados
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
                <th className="px-4 py-3 text-right">Sueldo Base</th>
                <th className="px-4 py-3 text-center">Días Trab.</th>
                <th className="px-4 py-3 text-right">Descuento</th>
                <th className="px-4 py-3 text-right">Neto Pagado</th>
                <th className="px-4 py-3 text-center">Método</th>
                <th className="px-4 py-3 text-right">Constancia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-6 text-center text-slate-500">
                    No hay pagos de sueldo registrados aún.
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
                      Bs {formatMoney(item.monthlySalary)}
                    </td>
                    <td className="px-4 py-3 text-center text-xs font-medium text-slate-700 dark:text-slate-300">
                      {formatDays(item.daysWorked)} / {item.targetWorkingDays || 20}
                    </td>
                    <td className="px-4 py-3 text-right text-rose-600 dark:text-rose-400">
                      -Bs {formatMoney(item.deductionAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                      Bs {formatMoney(item.netSalaryAmount)}
                    </td>
                    <td className="px-4 py-3 text-center text-xs font-medium">
                      {item.paymentMethod === 'QR' ? 'QR' : 'Efectivo'}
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

      {/* Modal de confirmación de pago de sueldo */}
      {isPayModalOpen && selectedSeller && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Confirmar Pago de Sueldo
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Se registrará el pago en función de{' '}
              <strong>
                {formatDays(salaryCalc.daysWorked)} de {salaryCalc.targetWorkingDays} días
              </strong>{' '}
              trabajados y se emitirá el recibo de constancia.
            </p>

            <form onSubmit={handleConfirmPayout} className="mt-4 space-y-4">
              <div className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800/70">
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Vendedor:</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {getSellerDisplayName(selectedSeller)}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Sueldo mensual base:</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    Bs {formatMoney(salaryCalc.monthlySalary)}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">Días trabajados / base:</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {formatDays(salaryCalc.daysWorked)} / {salaryCalc.targetWorkingDays} días
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate-500">
                    Descuento ({formatDays(salaryCalc.deductedDays)} día(s)):
                  </span>
                  <span className="font-medium text-rose-600 dark:text-rose-400">
                    -Bs {formatMoney(salaryCalc.deductionAmount)}
                  </span>
                </div>
                <div className="mt-1 flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-emerald-700 dark:border-slate-700 dark:text-emerald-400">
                  <span>Total neto a pagar:</span>
                  <span>Bs {formatMoney(salaryCalc.netSalaryAmount)}</span>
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
                  placeholder="Ej. Planilla #045 o comprobante QR"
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
                  placeholder="Notas de asistencia o pago..."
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
                  EUMAQUIMIN · Constancia de Pago de Sueldo
                </p>
                <h3 className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
                  Recibo de Pago {receiptPayout.code}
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
                <span className="text-slate-500">Período:</span>
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {formatPeriodLabel(receiptPayout.periodType)}
                </p>
              </div>
              <div>
                <span className="text-slate-500">Asistencia registrada:</span>
                <p className="font-medium text-slate-800 dark:text-slate-200">
                  {formatDays(receiptPayout.daysWorked)} de{' '}
                  {receiptPayout.targetWorkingDays || 20} días trabajados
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

            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-sm dark:border-emerald-900 dark:bg-emerald-950/30">
              <div className="flex justify-between py-1">
                <span className="text-slate-600 dark:text-slate-300">Sueldo mensual base:</span>
                <span className="font-semibold">Bs {formatMoney(receiptPayout.monthlySalary)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-600 dark:text-slate-300">
                  Tarifa por día ({receiptPayout.targetWorkingDays || 20} días):
                </span>
                <span className="font-semibold">Bs {formatMoney(receiptPayout.dailyRate)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-600 dark:text-slate-300">
                  Descuento por faltas ({formatDays(receiptPayout.daysAbsent)} día(s)):
                </span>
                <span className="font-semibold text-rose-600 dark:text-rose-400">
                  -Bs {formatMoney(receiptPayout.deductionAmount)}
                </span>
              </div>
              <div className="mt-1 flex justify-between border-t border-emerald-200 pt-2 text-base font-bold text-emerald-800 dark:border-emerald-800 dark:text-emerald-300">
                <span>Sueldo neto pagado:</span>
                <span>Bs {formatMoney(receiptPayout.netSalaryAmount)}</span>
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