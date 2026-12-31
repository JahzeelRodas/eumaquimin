"use client";

import { Banknote, QrCode, Wallet, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiFetch } from '@/lib/api-client';
import { formatCurrency } from '@/lib/format';
import type { SalesOrder } from '@/types/sales';

export type PaymentMethod = 'CASH' | 'QR';

export interface RegisterPaymentPayload {
  paymentMethod: PaymentMethod;
  amount: number;
  amountReceived?: number;
  qrAccountId?: string;
  reference?: string;
  notes?: string;
}

export interface PaymentOrderWithBalance extends SalesOrder {
  paidAmount?: string | number | null;
  balanceDue?: string | number | null;
  payments?: Array<{ amount?: string | number | null }>;
}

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

interface RegisterPaymentDialogProps {
  order: PaymentOrderWithBalance | null;
  submitting?: boolean;
  onClose: () => void;
  onSubmit: (orderId: string, payload: RegisterPaymentPayload) => Promise<void> | void;
}

function getOrderFinancials(order: PaymentOrderWithBalance) {
  const total = Number(order.total) || 0;
  const paid =
    order.paidAmount !== undefined && order.paidAmount !== null
      ? Number(order.paidAmount) || 0
      : (order.payments ?? []).reduce(
          (sum: number, p: { amount?: string | number | null }) =>
            sum + (Number(p.amount) || 0),
          0,
        );
  const balanceDue =
    order.balanceDue !== undefined && order.balanceDue !== null
      ? Math.max(0, Number(order.balanceDue) || 0)
      : Math.max(0, Number((total - paid).toFixed(2)));
  return { total, paid, balanceDue };
}

export function RegisterPaymentDialog({
  order,
  submitting = false,
  onClose,
  onSubmit,
}: RegisterPaymentDialogProps): React.JSX.Element | null {
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [amountInput, setAmountInput] = useState('');
  const [amountReceivedInput, setAmountReceivedInput] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');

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

  const financials = useMemo(
    () => (order ? getOrderFinancials(order) : { total: 0, paid: 0, balanceDue: 0 }),
    [order],
  );

  const selectedQrAccount = useMemo(
    () => qrAccounts.find((acc) => acc.id === selectedQrAccountId) ?? null,
    [qrAccounts, selectedQrAccountId],
  );

  useEffect(() => {
    setQrImgStage('primary');
  }, [selectedQrAccountId, selectedQrAccount?.qrImageUrl]);

  useEffect(() => {
    if (!order) return;
    const initial = financials.balanceDue > 0 ? financials.balanceDue.toFixed(2) : '';
    setPaymentMethod('CASH');
    setAmountInput(initial);
    setAmountReceivedInput(initial);
    setReference('');
    setNotes('');
    setQrImgStage('primary');
    void loadQrAccounts();
  }, [order, financials.balanceDue, loadQrAccounts]);

  const calc = useMemo(() => {
    const balanceDue = financials.balanceDue;
    const parsedAmount = Number.parseFloat(amountInput);
    const hasValidAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;
    const validAmount = hasValidAmount ? Number(parsedAmount.toFixed(2)) : 0;

    const exceedsBalance = hasValidAmount && validAmount > balanceDue + 0.0001;
    const remainingBalance =
      hasValidAmount && !exceedsBalance
        ? Math.max(0, Number((balanceDue - validAmount).toFixed(2)))
        : balanceDue;

    const parsedReceived = Number.parseFloat(amountReceivedInput);
    const validReceived =
      paymentMethod === 'QR'
        ? validAmount
        : Number.isFinite(parsedReceived) && parsedReceived >= 0
          ? Number(parsedReceived.toFixed(2))
          : 0;

    const isInsufficientCash =
      paymentMethod === 'CASH' &&
      (!hasValidAmount ||
        amountReceivedInput.trim() === '' ||
        !Number.isFinite(parsedReceived) ||
        parsedReceived < validAmount - 0.0001);

    const change =
      paymentMethod === 'CASH' && hasValidAmount && !isInsufficientCash
        ? Math.max(0, Number((validReceived - validAmount).toFixed(2)))
        : 0;

    const canSubmit = hasValidAmount && !exceedsBalance && !isInsufficientCash;

    return {
      balanceDue,
      validAmount,
      validReceived,
      exceedsBalance,
      remainingBalance,
      isInsufficientCash,
      change,
      canSubmit,
    };
  }, [financials.balanceDue, amountInput, amountReceivedInput, paymentMethod]);

  if (!order) return null;

  const currentOrder: PaymentOrderWithBalance = order;
  const customerName =
    currentOrder.customer?.tradeName ||
    currentOrder.customer?.legalName ||
    'Sin cliente registrado';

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

  async function handleFormSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!calc.canSubmit) {
      if (calc.exceedsBalance) {
        toast.error('El abono no puede superar el saldo pendiente.');
      } else if (calc.isInsufficientCash) {
        toast.error('El efectivo recibido no puede ser menor al monto a abonar.');
      } else {
        toast.error('Ingrese un monto válido mayor a cero.');
      }
      return;
    }

    await onSubmit(currentOrder.id, {
      paymentMethod,
      amount: calc.validAmount,
      amountReceived: paymentMethod === 'CASH' ? calc.validReceived : calc.validAmount,
      ...(paymentMethod === 'QR' && selectedQrAccountId
        ? { qrAccountId: selectedQrAccountId }
        : {}),
      ...(reference.trim() ? { reference: reference.trim() } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="register-payment-title"
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-border bg-card shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 id="register-payment-title" className="text-base font-semibold">
              Registrar abono · {currentOrder.code}
            </h2>
            <p className="truncate text-xs text-muted-foreground">
              Cliente: <span className="font-medium text-foreground">{customerName}</span>
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            disabled={submitting}
            aria-label="Cerrar modal de abono"
          >
            <X className="size-4" />
          </Button>
        </div>

        <form onSubmit={(event) => void handleFormSubmit(event)} className="space-y-4 p-5">
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-muted/30 p-3 text-xs">
            <div>
              <span className="block text-muted-foreground">Total venta</span>
              <span className="font-semibold text-foreground">
                {formatCurrency(financials.total)}
              </span>
            </div>
            <div>
              <span className="block text-muted-foreground">Pagado</span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                {formatCurrency(financials.paid)}
              </span>
            </div>
            <div>
              <span className="block text-muted-foreground">Saldo (Debe)</span>
              <span className="font-bold text-amber-700 dark:text-amber-400">
                {formatCurrency(financials.balanceDue)}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Método de pago</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={paymentMethod === 'CASH' ? 'default' : 'outline'}
                className="h-10 justify-center gap-2"
                onClick={() => {
                  setPaymentMethod('CASH');
                  if (!amountReceivedInput) {
                    setAmountReceivedInput(amountInput);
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
                  <Label htmlFor="payment-amount">Monto a abonar</Label>
                  <button
                    type="button"
                    className="text-[11px] font-medium text-primary hover:underline"
                    onClick={() => {
                      const full = calc.balanceDue.toFixed(2);
                      setAmountInput(full);
                      setAmountReceivedInput(full);
                    }}
                  >
                    Saldar todo
                  </button>
                </div>
                <Input
                  id="payment-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={calc.balanceDue}
                  value={amountInput}
                  onChange={(event) => {
                    setAmountInput(event.target.value);
                    setAmountReceivedInput(event.target.value);
                  }}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="payment-received">Efectivo recibido</Label>
                <Input
                  id="payment-received"
                  type="number"
                  step="0.01"
                  min={0}
                  value={amountReceivedInput}
                  onChange={(event) => setAmountReceivedInput(event.target.value)}
                  required
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="payment-qr-amount">Monto a abonar</Label>
                    <button
                      type="button"
                      className="text-[11px] font-medium text-primary hover:underline"
                      onClick={() => setAmountInput(calc.balanceDue.toFixed(2))}
                    >
                      Saldar todo
                    </button>
                  </div>
                  <Input
                    id="payment-qr-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={calc.balanceDue}
                    value={amountInput}
                    onChange={(event) => setAmountInput(event.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="payment-reference">Referencia QR / Comprobante</Label>
                  <Input
                    id="payment-reference"
                    value={reference}
                    onChange={(event) => setReference(event.target.value)}
                    placeholder="Ej. QR-10452"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="payment-qr-account-select">Cuenta QR</Label>
                {isLoadingQrAccounts ? (
                  <div className="h-10 animate-pulse rounded-md border border-border bg-muted/40" />
                ) : qrAccounts.length > 0 ? (
                  <select
                    id="payment-qr-account-select"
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
                    Escanear para abonar {formatCurrency(calc.validAmount)}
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

          <div className="space-y-1.5 rounded-xl border border-border bg-muted/20 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Saldo restante tras este abono:</span>
              <span className="font-bold text-foreground">
                {calc.remainingBalance.toFixed(2)}
                {calc.remainingBalance <= 0.009 ? ' (Queda saldado)' : ''}
              </span>
            </div>
            {paymentMethod === 'CASH' && !calc.isInsufficientCash ? (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Cambio a devolver:</span>
                <span className="font-bold text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(calc.change)}
                </span>
              </div>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="payment-notes">Observaciones (opcional)</Label>
            <Input
              id="payment-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ej. Pago parcial acordado"
              maxLength={1000}
            />
          </div>

          {calc.exceedsBalance ? (
            <p className="text-xs font-medium text-destructive">
              El abono no puede superar el saldo pendiente ({formatCurrency(calc.balanceDue)}).
            </p>
          ) : null}
          {calc.isInsufficientCash ? (
            <p className="text-xs font-medium text-destructive">
              El efectivo recibido debe ser igual o mayor al monto a abonar.
            </p>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={submitting}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={submitting || !calc.canSubmit}>
              <Wallet className="size-4" aria-hidden />
              {submitting ? 'Registrando…' : 'Confirmar abono y emitir recibo'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
