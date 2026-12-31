'use client';

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  CalendarCheck,
  Camera,
  CheckCircle2,
  IdCard,
  Printer,
  RefreshCw,
  ScanLine,
  X,
} from 'lucide-react';
import type { IScannerControls } from '@zxing/browser';

/* ------------------------------------------------------------------ tipos */

export interface SellerCredential {
  sellerId: string;
  code: string;
  fullName: string;
  position: string;
  department?: string | null;
  documentType?: string | null;
  documentNumber?: string | null;
  phone?: string | null;
  email?: string | null;
  employeeCode?: string | null;
  branch?: { id: string; code: string; name: string } | null;
  isActive: boolean;
  qrPayload: string;
}

type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'HALF_DAY' | 'JUSTIFIED';

interface AttendanceRecordRow {
  id?: string;
  date: string;
  status: AttendanceStatus;
  method?: 'MANUAL' | 'QR';
  checkedInAt?: string | null;
  notes?: string | null;
  dayLabel?: string | null;
}

interface ScanResult {
  seller: {
    id: string;
    code: string;
    fullName: string;
    position: string;
    isActive: boolean;
  };
  record: AttendanceRecordRow;
  date: string;
  checkedInAt: string;
  alreadyRegistered: boolean;
}

/* ------------------------------------------------------------ api helpers */

function normalizeApiV1(base: string): string {
  const clean = base.trim().replace(/\/+$/, '');
  if (!clean) return '/api/v1';
  if (clean.endsWith('/api/v1')) return clean;
  if (clean.endsWith('/api')) return `${clean}/v1`;
  return `${clean}/api/v1`;
}

function resolveApiV1Base(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configured) return normalizeApiV1(configured);
  if (typeof window !== 'undefined') return '/api/v1';
  return 'http://localhost:3001/api/v1';
}

const CSRF_COOKIE_CANDIDATES = [
  'euma_csrf_token',
  'eumaquimin_csrf',
  'csrf_token',
  'csrfToken',
  'XSRF-TOKEN',
  'xsrf-token',
];

function findCsrfToken(): string | undefined {
  if (typeof document === 'undefined' || !document.cookie) return undefined;
  const cookies = document.cookie.split('; ');
  for (const row of cookies) {
    const idx = row.indexOf('=');
    if (idx === -1) continue;
    const key = decodeURIComponent(row.slice(0, idx).trim());
    if (CSRF_COOKIE_CANDIDATES.includes(key)) {
      return decodeURIComponent(row.slice(idx + 1).trim());
    }
  }
  for (const row of cookies) {
    const idx = row.indexOf('=');
    if (idx === -1) continue;
    const key = decodeURIComponent(row.slice(0, idx).trim()).toLowerCase();
    if (key.includes('csrf') || key.includes('xsrf')) {
      return decodeURIComponent(row.slice(idx + 1).trim());
    }
  }
  return undefined;
}

function todayDateInputValue(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('es-BO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'America/La_Paz',
  });
}

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  PRESENT: 'Asistió',
  ABSENT: 'Faltó',
  HALF_DAY: 'Medio día',
  JUSTIFIED: 'Justificada',
};

/* ------------------------------------------------------------------- QR */

function QrCanvas({ text, size = 168 }: { text: string; size?: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { QRCodeWriter, BarcodeFormat } = await import('@zxing/library');
        const matrix = new QRCodeWriter().encode(
          text,
          BarcodeFormat.QR_CODE,
          size,
          size,
          new Map(),
        );
        if (cancelled || !canvasRef.current) return;
        const canvas = canvasRef.current;
        canvas.width = matrix.getWidth();
        canvas.height = matrix.getHeight();
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#000000';
        for (let y = 0; y < matrix.getHeight(); y += 1) {
          for (let x = 0; x < matrix.getWidth(); x += 1) {
            if (matrix.get(x, y)) ctx.fillRect(x, y, 1, 1);
          }
        }
      } catch {
        // Si ZXing no puede generar el QR se muestra el código como respaldo.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [text, size]);

  return <canvas ref={canvasRef} style={{ width: size, height: size }} aria-label="Código QR de la credencial" />;
}

function CredentialCard({ credential }: { credential: SellerCredential }) {
  return (
    <div className="w-[340px] rounded-2xl border-2 border-slate-800 bg-white p-4 text-slate-900 shadow-sm">
      <p className="text-center text-[11px] font-bold uppercase tracking-[0.25em] text-emerald-700">
        EUMAQUIMIN
      </p>
      <p className="text-center text-[10px] font-semibold uppercase tracking-widest text-slate-500">
        Credencial de trabajador
      </p>
      <p className="mt-2 text-center text-lg font-bold leading-tight">
        {credential.fullName}
      </p>
      <p className="text-center text-xs text-slate-600">
        {credential.position}
        {credential.department ? ` · ${credential.department}` : ''}
      </p>
      <div className="mt-3 flex justify-center">
        <QrCanvas text={credential.qrPayload} />
      </div>
      <dl className="mt-3 space-y-1 text-xs">
        <div className="flex justify-between gap-2">
          <dt className="font-medium text-slate-500">Código</dt>
          <dd className="font-bold">{credential.code}</dd>
        </div>
        {credential.employeeCode && (
          <div className="flex justify-between gap-2">
            <dt className="font-medium text-slate-500">Cód. empleado</dt>
            <dd>{credential.employeeCode}</dd>
          </div>
        )}
        {credential.documentNumber && (
          <div className="flex justify-between gap-2">
            <dt className="font-medium text-slate-500">Documento</dt>
            <dd>
              {credential.documentType ? `${credential.documentType} ` : ''}
              {credential.documentNumber}
            </dd>
          </div>
        )}
        {credential.branch && (
          <div className="flex justify-between gap-2">
            <dt className="font-medium text-slate-500">Sucursal</dt>
            <dd className="text-right">
              {credential.branch.code} · {credential.branch.name}
            </dd>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <dt className="font-medium text-slate-500">Estado</dt>
          <dd className={credential.isActive ? 'font-semibold text-emerald-700' : 'font-semibold text-rose-600'}>
            {credential.isActive ? 'Activo' : 'Inactivo'}
          </dd>
        </div>
      </dl>
      <p className="mt-3 border-t border-slate-200 pt-2 text-center text-[11px] text-slate-500">
        Presentar este QR al administrador para registrar la asistencia diaria.
      </p>
    </div>
  );
}

/* -------------------------------------------------------------- escáner */

function QrScanner({
  onDetected,
  onClose,
}: {
  onDetected: (text: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const detectedRef = useRef(onDetected);
  const [starting, setStarting] = useState(true);
  const [error, setError] = useState('');
  const [manualValue, setManualValue] = useState('');

  useEffect(() => {
    detectedRef.current = onDetected;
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
            detectedRef.current(result.getText().trim());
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-xl dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 p-4 dark:border-slate-800">
          <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <ScanLine className="h-5 w-5 text-emerald-600" />
            Escanear credencial QR
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Cerrar escáner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-4">
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Apunte la cámara al QR de la credencial del vendedor. La asistencia
            se registrará con la fecha y hora actuales.
          </p>
          {error ? (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/40 dark:text-rose-200">
              {error}
            </p>
          ) : (
            <div className="relative overflow-hidden rounded-xl bg-black">
              <video ref={videoRef} className="h-64 w-full object-cover" muted playsInline />
              {starting && (
                <span className="absolute inset-0 flex items-center justify-center text-sm text-white">
                  Iniciando cámara…
                </span>
              )}
            </div>
          )}
          <form
            className="mt-4 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const value = manualValue.trim();
              if (value) onDetected(value);
            }}
          >
            <input
              type="text"
              value={manualValue}
              onChange={(e) => setManualValue(e.target.value)}
              placeholder="O pegue el contenido del QR / código del vendedor"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-emerald-600"
            >
              Registrar
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- página */

export function AttendanceCredentialsPage() {
  const effectiveApiBase = useMemo(() => resolveApiV1Base(), []);
  const [credentials, setCredentials] = useState<SellerCredential[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [selectedSellerId, setSelectedSellerId] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanSession, setScanSession] = useState(0);
  const [registeringScan, setRegisteringScan] = useState(false);
  const [manualCode, setManualCode] = useState('');

  const [printIds, setPrintIds] = useState<string[] | null>(null);

  // Registro manual por vendedor
  const [manualDate, setManualDate] = useState(todayDateInputValue());
  const [manualStatus, setManualStatus] = useState<AttendanceStatus>('PRESENT');
  const [manualNotes, setManualNotes] = useState('');
  const [savingManual, setSavingManual] = useState(false);
  const [monthRecords, setMonthRecords] = useState<AttendanceRecordRow[]>([]);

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

  const loadCredentials = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await authorizedRequest<SellerCredential[] | { data?: SellerCredential[] }>(
        '/seller-attendance/credentials',
      );
      const list = Array.isArray(data) ? data : data?.data ?? [];
      setCredentials(list);
      setSelectedSellerId((prev) => prev || list.find((c) => c.isActive)?.sellerId || list[0]?.sellerId || '');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudieron cargar las credenciales. Verifique que el backend tenga aplicada la migración de asistencia.',
      );
    } finally {
      setLoading(false);
    }
  }, [authorizedRequest]);

  const loadMonthRecords = useCallback(async () => {
    if (!selectedSellerId) {
      setMonthRecords([]);
      return;
    }
    try {
      const month = manualDate.slice(0, 7);
      const data = await authorizedRequest<{ records?: AttendanceRecordRow[] }>(
        `/seller-attendance?sellerId=${encodeURIComponent(selectedSellerId)}&month=${encodeURIComponent(month)}`,
      );
      setMonthRecords(data?.records ?? []);
    } catch {
      setMonthRecords([]);
    }
  }, [authorizedRequest, selectedSellerId, manualDate]);

  useEffect(() => {
    void loadCredentials();
  }, [loadCredentials]);

  useEffect(() => {
    void loadMonthRecords();
  }, [loadMonthRecords]);

  const selectedCredential = useMemo(
    () => credentials.find((c) => c.sellerId === selectedSellerId) ?? null,
    [credentials, selectedSellerId],
  );

  const registerScan = useCallback(
    async (qrPayload: string) => {
      setScannerOpen(false);
      setRegisteringScan(true);
      setErrorMsg(null);
      setSuccessMsg(null);
      try {
        const result = await authorizedRequest<ScanResult>('/seller-attendance/scan', {
          method: 'POST',
          body: JSON.stringify({ qrPayload: qrPayload.trim() }),
        });
        setSuccessMsg(
          result.alreadyRegistered
            ? `${result.seller.fullName} (${result.seller.code}) ya tenía asistencia registrada hoy ${result.date} a las ${formatTime(result.checkedInAt)}.`
            : `Asistencia registrada: ${result.seller.fullName} (${result.seller.code}) — ${result.date} ${formatTime(result.checkedInAt)}.`,
        );
        setSelectedSellerId(result.seller.id);
        await loadMonthRecords();
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'No se pudo registrar la asistencia escaneada.',
        );
      } finally {
        setRegisteringScan(false);
      }
    },
    [authorizedRequest, loadMonthRecords],
  );

  const handleSaveManual = async () => {
    if (!selectedSellerId) {
      setErrorMsg('Seleccione un vendedor para el registro manual.');
      return;
    }
    setSavingManual(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await authorizedRequest('/seller-attendance', {
        method: 'POST',
        body: JSON.stringify({
          sellerId: selectedSellerId,
          month: manualDate.slice(0, 7),
          targetWorkingDays: 20,
          records: [
            {
              date: manualDate,
              dayLabel: manualDate === todayDateInputValue() ? 'Hoy' : manualDate,
              status: manualStatus,
              notes: manualNotes.trim() || undefined,
              workedWeight:
                manualStatus === 'ABSENT'
                  ? 0
                  : manualStatus === 'HALF_DAY'
                    ? 0.5
                    : 1,
            },
          ],
        }),
      });
      const cred = credentials.find((c) => c.sellerId === selectedSellerId);
      setSuccessMsg(
        `Registro manual guardado: ${cred?.fullName ?? selectedSellerId} — ${manualDate} (${STATUS_LABEL[manualStatus]}).`,
      );
      await loadMonthRecords();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo guardar el registro manual.',
      );
    } finally {
      setSavingManual(false);
    }
  };

  const handlePrint = (ids: string[]) => {
    setPrintIds(ids);
    window.setTimeout(() => window.print(), 350);
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      {/* Solo se imprime el área de credenciales seleccionada */}
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #attendance-print-area, #attendance-print-area * { visibility: visible !important; }
          #attendance-print-area { position: absolute; inset: 0 auto auto 0; display: flex; flex-wrap: wrap; gap: 16px; }
        }
      `}</style>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between print:hidden">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            <IdCard className="h-6 w-6 text-emerald-600" />
            Asistencia y Credenciales QR
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Imprima la credencial de cada trabajador, escanee su QR para registrar
            la asistencia del día y mantenga el registro manual por vendedor.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadCredentials()}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 print:hidden dark:border-red-800 dark:bg-red-950/50 dark:text-red-200">
          {errorMsg}
        </div>
      )}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 print:hidden dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {successMsg}
        </div>
      )}

      {/* Escanear QR */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm print:hidden dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
          <Camera className="h-5 w-5 text-emerald-600" />
          1 · Registrar asistencia escaneando el QR
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Al escanear la credencial, el servidor registra PRESENTE con la fecha y
          hora actuales. Si el vendedor ya fue registrado hoy, no se duplica.
        </p>
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            disabled={registeringScan}
            onClick={() => {
              setScanSession((s) => s + 1);
              setScannerOpen(true);
            }}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
          >
            <ScanLine className="h-4 w-4" />
            {registeringScan ? 'Registrando…' : 'Escanear credencial con la cámara'}
          </button>
          <form
            className="flex flex-1 gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) void registerScan(manualCode.trim());
            }}
          >
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="…o pegue el contenido del QR / escriba el código (ej. VEN-001)"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={registeringScan || !manualCode.trim()}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Registrar
            </button>
          </form>
        </div>
      </section>

      {/* Registro manual por vendedor */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm print:hidden dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
          <CalendarCheck className="h-5 w-5 text-emerald-600" />
          2 · Registro manual de asistencia por vendedor
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Alternativa cuando no se puede escanear la credencial. Este registro
          alimenta el cálculo de sueldo en «Pago a vendedores».
        </p>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="space-y-1.5 md:col-span-4">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400" htmlFor="manual-seller">
              Vendedor
            </label>
            <select
              id="manual-seller"
              value={selectedSellerId}
              onChange={(e) => setSelectedSellerId(e.target.value)}
              disabled={loading}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="">{loading ? 'Cargando…' : 'Seleccione un vendedor'}</option>
              {credentials.map((c) => (
                <option key={c.sellerId} value={c.sellerId}>
                  {c.code} · {c.fullName} {!c.isActive ? '(Inactivo)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400" htmlFor="manual-date">
              Fecha
            </label>
            <input
              id="manual-date"
              type="date"
              value={manualDate}
              onChange={(e) => setManualDate(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div className="space-y-1.5 md:col-span-3">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">Estado</span>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(STATUS_LABEL) as AttendanceStatus[]).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setManualStatus(status)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                    manualStatus === status
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {STATUS_LABEL[status]}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5 md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400" htmlFor="manual-notes">
              Observación (opcional)
            </label>
            <input
              id="manual-notes"
              type="text"
              value={manualNotes}
              onChange={(e) => setManualNotes(e.target.value)}
              placeholder="Motivo o nota…"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={() => void handleSaveManual()}
            disabled={savingManual || !selectedSellerId}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-700"
          >
            {savingManual ? 'Guardando…' : 'Guardar registro manual'}
          </button>
        </div>

        {selectedSellerId && (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-sm dark:divide-slate-800">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-800/60">
                <tr>
                  <th className="px-3 py-2 text-left">Fecha</th>
                  <th className="px-3 py-2 text-left">Estado</th>
                  <th className="px-3 py-2 text-left">Método</th>
                  <th className="px-3 py-2 text-left">Hora de registro</th>
                  <th className="px-3 py-2 text-left">Observación</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {monthRecords.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-4 text-center text-slate-500">
                      Sin registros en {manualDate.slice(0, 7)} para este vendedor.
                    </td>
                  </tr>
                ) : (
                  monthRecords.map((r) => (
                    <tr key={r.id ?? r.date}>
                      <td className="px-3 py-2">{r.date}</td>
                      <td className="px-3 py-2 font-medium">{STATUS_LABEL[r.status] ?? r.status}</td>
                      <td className="px-3 py-2">{r.method === 'QR' ? 'QR' : 'Manual'}</td>
                      <td className="px-3 py-2 text-xs">{formatTime(r.checkedInAt ?? null)}</td>
                      <td className="px-3 py-2 text-xs text-slate-500">{r.notes ?? '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Credenciales imprimibles */}
      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm print:hidden dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-100">
            <IdCard className="h-5 w-5 text-emerald-600" />
            3 · Credenciales imprimibles por trabajador
          </h2>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!selectedCredential}
              onClick={() => selectedCredential && handlePrint([selectedCredential.sellerId])}
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-emerald-600"
            >
              <Printer className="h-4 w-4" />
              Imprimir credencial seleccionada
            </button>
            <button
              type="button"
              disabled={credentials.length === 0}
              onClick={() => handlePrint(credentials.map((c) => c.sellerId))}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
            >
              <Printer className="h-4 w-4" />
              Imprimir todas
            </button>
          </div>
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-slate-500">Cargando credenciales…</p>
        ) : credentials.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No hay vendedores/trabajadores registrados para emitir credenciales.
          </p>
        ) : (
          <div className="mt-4 flex flex-col items-start gap-4 lg:flex-row">
            <div className="flex flex-wrap gap-2 lg:max-w-xs lg:flex-col">
              {credentials.map((c) => (
                <button
                  key={c.sellerId}
                  type="button"
                  onClick={() => setSelectedSellerId(c.sellerId)}
                  className={`rounded-lg border px-3 py-2 text-left text-sm ${
                    c.sellerId === selectedSellerId
                      ? 'border-emerald-600 bg-emerald-50 font-semibold text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {c.code} · {c.fullName}
                  {!c.isActive && <span className="text-rose-600"> (Inactivo)</span>}
                </button>
              ))}
            </div>
            {selectedCredential && <CredentialCard credential={selectedCredential} />}
          </div>
        )}
      </section>

      {/* Área de impresión (visible solo al imprimir) */}
      <div id="attendance-print-area" className="hidden print:flex print:flex-wrap print:gap-4">
        {(printIds ?? [])
          .map((id) => credentials.find((c) => c.sellerId === id))
          .filter((c): c is SellerCredential => Boolean(c))
          .map((c) => (
            <CredentialCard key={c.sellerId} credential={c} />
          ))}
      </div>
      <span className="hidden print:hidden" data-scan-session={scanSession} />

      {scannerOpen && (
        <QrScanner
          key={scanSession}
          onClose={() => setScannerOpen(false)}
          onDetected={(text) => void registerScan(text)}
        />
      )}
    </div>
  );
}

export default AttendanceCredentialsPage;
