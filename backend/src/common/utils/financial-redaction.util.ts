const FINANCIAL_KEYS = new Set(
  [
    'amount',
    'amounts',
    'balance',
    'capital',
    'capitalCommitted',
    'capital_committed',
    'commission',
    'commissions',
    'cost',
    'costs',
    'grossMargin',
    'gross_margin',
    'margin',
    'netAmount',
    'net_amount',
    'participationPct',
    'participation_pct',
    'price',
    'prices',
    'profit',
    'subtotal',
    'total',
    'totalAmount',
    'total_amount',
    'unitCost',
    'unit_cost',
    'unitPrice',
    'unit_price',
  ].map((key) => key.toLowerCase()),
);

export const REDACTED_VALUE = '[REDACTED]';

/**
 * Redacta campos financieros de estructuras de auditoría cuando el actor no tiene
 * el permiso `view_financial` (R-SEC-06 / F1-24).
 */
export function redactFinancialFields<T>(value: T): T {
  return redact(value) as T;
}

function redact(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map((item) => redact(item));
  if (typeof value !== 'object') return value;

  return Object.entries(value as Record<string, unknown>).reduce<Record<string, unknown>>(
    (accumulator, [key, entryValue]) => {
      accumulator[key] = FINANCIAL_KEYS.has(key.toLowerCase()) ? REDACTED_VALUE : redact(entryValue);
      return accumulator;
    },
    {},
  );
}
