'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatCurrency, formatDateTime } from '@/lib/format';

export interface SalePaymentRecord {
  id: string;
  paymentMethod: 'CASH' | 'QR';
  amount: string | number;
  amountReceived?: string | number;
  changeReturned?: string | number;
  reference?: string | null;
  notes?: string | null;
  createdAt: string;
  receivedBy?: { id: string; firstName?: string; lastName?: string } | null;
}

export interface SaleOrderReceiptData {
  id: string;
  code: string;
  orderDate: string;
  confirmedAt?: string | null;
  subtotal: string | number;
  tax?: string | number;
  total: string | number;
  paidAmount?: string | number;
  balanceDue?: string | number;
  paymentStatus?: 'UNPAID' | 'PARTIAL' | 'PAID';
  notes?: string | null;
  customer?: {
    id?: string;
    legalName: string;
    tradeName?: string | null;
    taxId?: string | null;
    phone?: string | null;
  } | null;
  seller?: {
    code?: string;
    user?: { firstName?: string; lastName?: string };
  } | null;
  warehouse?: {
    code?: string;
    name?: string;
    branch?: { name?: string } | null;
  } | null;
  items: Array<{
    id: string;
    quantity: string | number;
    unitPrice: string | number;
    discountPct?: string | number;
    total: string | number;
    variant: {
      sku: string;
      name?: string;
      product: { name: string };
    };
  }>;
  payments?: SalePaymentRecord[];
}

export function SaleReceiptDialog({
  order,
  onClose,
}: {
  order: SaleOrderReceiptData | null;
  onClose: () => void;
}) {
  const totalNum = order ? Number(order.total) || 0 : 0;
  const paidNum = order
    ? order.paidAmount !== undefined
      ? Number(order.paidAmount) || 0
      : (order.payments ?? []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
    : 0;
  const balanceNum = order
    ? order.balanceDue !== undefined
      ? Math.max(0, Number(order.balanceDue) || 0)
      : Math.max(0, Number((totalNum - paidNum).toFixed(2)))
    : 0;

  const isFullyPaid = balanceNum <= 0.009;

  return (
    <Dialog open={order !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto print:max-h-none print:border-0 print:shadow-none">
        {order ? (
          <div id="sale-receipt-print" className="space-y-4">
            <DialogHeader className="border-b border-border pb-3 text-left">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Comprobante de venta y pagos
                  </p>
                  <DialogTitle className="text-xl font-bold">
                    Orden {order.code}
                  </DialogTitle>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    isFullyPaid
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {isFullyPaid ? 'PAGADO COMPLETO' : 'PAGO A CUENTA (PENDIENTE)'}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                Emitido: {formatDateTime(order.confirmedAt || order.orderDate)}
                {order.warehouse?.name ? ` · Almacén: ${order.warehouse.name}` : ''}
                {order.warehouse?.branch?.name ? ` (${order.warehouse.branch.name})` : ''}
              </p>
            </DialogHeader>

            <div className="grid gap-2 rounded-lg border border-border/70 bg-muted/20 p-3 text-xs sm:grid-cols-2">
              <div>
                <span className="text-muted-foreground">Cliente: </span>
                <span className="font-semibold">
                  {order.customer
                    ? order.customer.tradeName || order.customer.legalName
                    : 'Consumidor / Sin cliente'}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">NIT / Doc.: </span>
                <span className="font-medium">{order.customer?.taxId || '—'}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Vendedor: </span>
                <span className="font-medium">
                  {`${order.seller?.user?.firstName ?? ''} ${order.seller?.user?.lastName ?? ''}`.trim() ||
                    order.seller?.code ||
                    '—'}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">Teléfono cliente: </span>
                <span className="font-medium">{order.customer?.phone || '—'}</span>
              </div>
            </div>

            <div className="overflow-hidden rounded-lg border border-border">
              <table className="w-full text-xs">
                <thead className="bg-muted/50">
                  <tr className="border-b border-border">
                    <th className="px-3 py-2 text-left font-medium">Producto / Variante</th>
                    <th className="px-2 py-2 text-right font-medium">Cant.</th>
                    <th className="px-2 py-2 text-right font-medium">P. Unit.</th>
                    <th className="px-2 py-2 text-right font-medium">Desc.</th>
                    <th className="px-3 py-2 text-right font-medium">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item) => (
                    <tr key={item.id} className="border-b border-border/60 last:border-0">
                      <td className="px-3 py-2">
                        <p className="font-medium">{item.variant.product.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {item.variant.sku}
                          {item.variant.name ? ` · ${item.variant.name}` : ''}
                        </p>
                      </td>
                      <td className="px-2 py-2 text-right">{item.quantity}</td>
                      <td className="px-2 py-2 text-right">
                        {formatCurrency(Number(item.unitPrice))}
                      </td>
                      <td className="px-2 py-2 text-right">
                        {Number(item.discountPct || 0) > 0 ? `${item.discountPct}%` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold">
                        {formatCurrency(Number(item.total))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="space-y-1.5 rounded-xl border border-border bg-muted/25 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Total de la venta</span>
                <span className="font-semibold">{formatCurrency(totalNum)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Total pagado / abonado</span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(paidNum)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-border pt-2 text-base font-bold">
                <span>Saldo pendiente (Debe)</span>
                <span
                  className={
                    balanceNum > 0
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }
                >
                  {formatCurrency(balanceNum)}
                </span>
              </div>
            </div>

            {order.payments && order.payments.length > 0 ? (
              <div className="space-y-1.5 text-xs">
                <p className="font-semibold text-muted-foreground">
                  Detalle de pagos y abonos ({order.payments.length})
                </p>
                <div className="divide-y divide-border rounded-lg border border-border">
                  {order.payments.map((pay) => (
                    <div
                      key={pay.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <div>
                        <span className="font-semibold">
                          {pay.paymentMethod === 'CASH' ? 'Efectivo' : 'QR'}
                        </span>
                        {pay.reference ? (
                          <span className="ml-1.5 text-muted-foreground">
                            · Ref: {pay.reference}
                          </span>
                        ) : null}
                        {pay.notes ? (
                          <p className="text-[11px] text-muted-foreground">{pay.notes}</p>
                        ) : null}
                        <p className="text-[11px] text-muted-foreground">
                          {formatDateTime(pay.createdAt)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                          +{formatCurrency(Number(pay.amount))}
                        </p>
                        {pay.paymentMethod === 'CASH' &&
                        Number(pay.changeReturned || 0) > 0 ? (
                          <p className="text-[11px] text-muted-foreground">
                            Cambio: {formatCurrency(Number(pay.changeReturned))}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <DialogFooter className="print:hidden">
              <Button type="button" variant="outline" onClick={onClose}>
                Cerrar
              </Button>
              <Button type="button" onClick={() => window.print()}>
                <Printer className="size-4" aria-hidden />
                Imprimir recibo
              </Button>
            </DialogFooter>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}