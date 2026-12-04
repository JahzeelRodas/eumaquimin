'use client';

import { useEffect, useState } from 'react';
import { Banknote, QrCode, Wallet } from 'lucide-react';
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
import { formatCurrency } from '@/lib/format';
import type { SaleOrderReceiptData } from './sale-receipt-dialog';

export interface RegisterPaymentPayload {
  paymentMethod: 'CASH' | 'QR';
  amount: number;
  amountReceived?: number;
  reference?: string;
  notes?: string;
}

export function RegisterPaymentDialog({
  order,
  submitting,
  onClose,
  onSubmit,
}: {
  order: SaleOrderReceiptData | null;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (orderId: string, payload: RegisterPaymentPayload) => Promise<void>;
}) {
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'QR'>('CASH');
  const [amountStr, setAmountStr] = useState('');
  const [amountReceivedStr, setAmountReceivedStr] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const totalNum = order ? Number(order.total) || 0 : 0;
  const paidNum = order ? Number(order.paidAmount) || 0 : 0;
  const balanceDue = order
    ? Math.max(0, Number(order.balanceDue ?? totalNum - paidNum) || 0)
    : 0;

  useEffect(() => {
    if (order) {
      const initial = balanceDue.toFixed(2);
      setPaymentMethod('CASH');
      setAmountStr(initial);
      setAmountReceivedStr(initial);
      setReference('');
      setNotes('');
      setErrorMsg(null);
    }
  }, [order, balanceDue]);

  const parsedAmount = Number(amountStr);
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : 0;
  const remainingAfterPayment = Math.max(0, Number((balanceDue - validAmount).toFixed(2)));
  const parsedReceived = Number(amountReceivedStr);
  const cashChange =
    paymentMethod === 'CASH' && Number.isFinite(parsedReceived)
      ? Math.max(0, Number((parsedReceived - validAmount).toFixed(2)))
      : 0;

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!order) return;

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setErrorMsg('Ingrese un monto de abono válido mayor a 0.');
      return;
    }
    if (parsedAmount > balanceDue + 0.0001) {
      setErrorMsg(`El abono no puede superar el saldo pendiente (${formatCurrency(balanceDue)}).`);
      return;
    }
    if (paymentMethod === 'CASH') {
      if (!Number.isFinite(parsedReceived) || parsedReceived < parsedAmount) {
        setErrorMsg('El efectivo recibido debe ser igual o mayor al monto del abono.');
        return;
      }
    }

    setErrorMsg(null);
    await onSubmit(order.id, {
      paymentMethod,
      amount: Number(parsedAmount.toFixed(2)),
      amountReceived:
        paymentMethod === 'CASH' ? Number(parsedReceived.toFixed(2)) : undefined,
      reference: reference.trim() || undefined,
      notes: notes.trim() || undefined,
    });
  }

  return (
    <Dialog open={order !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        {order ? (
          <form onSubmit={handleFormSubmit} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Registrar abono · {order.code}</DialogTitle>
              <DialogDescription>
                Cliente:{' '}
                <strong>
                  {order.customer?.tradeName || order.customer?.legalName || 'Sin cliente'}
                </strong>
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-muted/25 p-3 text-xs">
              <div>
                <p className="text-muted-foreground">Total venta</p>
                <p className="font-semibold">{formatCurrency(totalNum)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Pagado</p>
                <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(paidNum)}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Saldo (Debe)</p>
                <p className="font-bold text-amber-700 dark:text-amber-400">
                  {formatCurrency(balanceDue)}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Método de pago</Label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={paymentMethod === 'CASH' ? 'default' : 'outline'}
                  className="justify-start gap-2"
                  onClick={() => setPaymentMethod('CASH')}
                >
                  <Banknote className="size-4" aria-hidden />
                  Efectivo
                </Button>
                <Button
                  type="button"
                  variant={paymentMethod === 'QR' ? 'default' : 'outline'}
                  className="justify-start gap-2"
                  onClick={() => {
                    setPaymentMethod('QR');
                    setAmountReceivedStr(amountStr);
                  }}
                >
                  <QrCode className="size-4" aria-hidden />
                  QR
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="abono-amount">Monto a abonar</Label>
                  <button
                    type="button"
                    className="text-[11px] font-medium text-primary hover:underline"
                    onClick={() => {
                      const full = balanceDue.toFixed(2);
                      setAmountStr(full);
                      if (paymentMethod === 'CASH') setAmountReceivedStr(full);
                    }}
                  >
                    Saldar todo
                  </button>
                </div>
                <Input
                  id="abono-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={balanceDue}
                  value={amountStr}
                  onChange={(e) => {
                    setAmountStr(e.target.value);
                    if (paymentMethod === 'CASH') {
                      setAmountReceivedStr(e.target.value);
                    }
                  }}
                  required
                />
              </div>

              {paymentMethod === 'CASH' ? (
                <div className="space-y-1.5">
                  <Label htmlFor="abono-received">Efectivo recibido</Label>
                  <Input
                    id="abono-received"
                    type="number"
                    step="0.01"
                    min="0"
                    value={amountReceivedStr}
                    onChange={(e) => setAmountReceivedStr(e.target.value)}
                    required
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="abono-ref">Referencia QR / Comprobante</Label>
                  <Input
                    id="abono-ref"
                    placeholder="Ej. QR-10452"
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                  />
                </div>
              )}
            </div>

            {paymentMethod === 'CASH' ? (
              <div className="space-y-1.5">
                <Label htmlFor="abono-ref-cash">Referencia / Nota corta (opcional)</Label>
                <Input
                  id="abono-ref-cash"
                  placeholder="Ej. Abono en caja"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </div>
            ) : null}

            <div className="rounded-xl border border-border bg-muted/20 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Saldo restante tras este abono:</span>
                <span className="font-bold">
                  {remainingAfterPayment <= 0.009
                    ? '0.00 (Queda saldado)'
                    : formatCurrency(remainingAfterPayment)}
                </span>
              </div>
              {paymentMethod === 'CASH' ? (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Cambio a devolver:</span>
                  <span className="font-semibold">{formatCurrency(cashChange)}</span>
                </div>
              ) : null}
            </div>

            {errorMsg ? (
              <p className="text-xs font-medium text-destructive">{errorMsg}</p>
            ) : null}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
                Cancelar
              </Button>
              <Button type="submit" disabled={submitting}>
                <Wallet className="size-4" aria-hidden />
                {submitting ? 'Registrando...' : 'Confirmar abono y emitir recibo'}
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}