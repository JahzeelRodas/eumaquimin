'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  PaymentQrAccountImage,
  type PaymentQrAccountLike,
} from '@/components/shared/qr-code-image';
import { Label } from '@/components/ui/label';
import { apiFetch } from '@/lib/api-client';
import { formatCurrency } from '@/lib/format';

export type { PaymentQrAccountLike };

/** Carga las cuentas QR activas de Banca Móvil disponibles para cobrar. */
export function usePaymentQrAccounts() {
  const [accounts, setAccounts] = useState<PaymentQrAccountLike[]>([]);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<PaymentQrAccountLike[]>('/payment-qr-accounts');
      setAccounts(Array.isArray(data) ? data : []);
    } catch {
      setAccounts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { accounts, loading, reload };
}

/**
 * Selector de cuenta QR destino + QR a mostrar al cliente.
 * Se preselecciona la cuenta asignada al vendedor (defaultQrAccountId)
 * y el vendedor puede cambiarla antes de cobrar.
 */
export function QrAccountPicker({
  accounts,
  value,
  onChange,
  amount,
  disabled,
}: {
  accounts: PaymentQrAccountLike[];
  value: string;
  onChange: (accountId: string) => void;
  amount?: number | null;
  disabled?: boolean;
}) {
  const selected = accounts.find((a) => a.id === value) ?? null;

  return (
    <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3">
      <div className="space-y-1.5">
        <Label htmlFor="qr-account-select">Cuenta QR destino (Banca Móvil)</Label>
        <select
          id="qr-account-select"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled || accounts.length === 0}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm disabled:opacity-50"
        >
          <option value="">
            {accounts.length === 0
              ? 'Sin cuentas QR configuradas (pida al administrador crearlas)'
              : 'Seleccione la cuenta QR…'}
          </option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.label} — {account.holderName}
              {account.bankName ? ` (${account.bankName})` : ''}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col items-center">
        <PaymentQrAccountImage account={selected} size={168} />
        {selected ? (
          <p className="mt-2 text-center text-xs text-muted-foreground">
            El cliente debe pagar{' '}
            <strong className="text-foreground">
              {amount != null && amount > 0 ? formatCurrency(amount) : 'el monto indicado'}
            </strong>{' '}
            escaneando este QR a <strong className="text-foreground">{selected.holderName}</strong>
            {selected.bankName ? ` (${selected.bankName})` : ''}.
          </p>
        ) : null}
      </div>
    </div>
  );
}
