'use client';

import { Loader2, Printer, RefreshCw } from 'lucide-react';
import * as React from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { apiFetch, getErrorMessage } from '@/lib/api-client';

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
    discountAmount?: string | number;
    total: string | number;
    variant: {
      sku: string;
      name?: string;
      product: { name: string };
    };
  }>;
  payments?: SalePaymentRecord[];
}

interface ReceiptTemplateResponse {
  html: string;
}

/**
 * Muestra el comprobante oficial dentro de un modal y lo manda a imprimir
 * directamente desde el iframe, sin generar ni descargar un PDF.
 */
export function SaleReceiptDialog({
  order,
  onClose,
}: {
  order: SaleOrderReceiptData | null;
  onClose: () => void;
}): React.JSX.Element {
  const orderId = order?.id ?? null;
  const frameRef = React.useRef<HTMLIFrameElement>(null);
  const [html, setHtml] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState<unknown>(null);
  const [isFrameReady, setIsFrameReady] = React.useState(false);
  const [reloadKey, setReloadKey] = React.useState(0);

  React.useEffect(() => {
    if (!orderId) {
      setHtml(null);
      setLoadError(null);
      setIsLoading(false);
      setIsFrameReady(false);
      return;
    }

    let cancelled = false;
    setHtml(null);
    setLoadError(null);
    setIsFrameReady(false);
    setIsLoading(true);

    apiFetch<ReceiptTemplateResponse>(`/receipts/template/${orderId}`)
      .then((result) => {
        if (cancelled) return;
        if (!result?.html) {
          throw new Error('La respuesta no incluyó el comprobante.');
        }
        setHtml(result.html);
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(error);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [orderId, reloadKey]);

  function handlePrint(): void {
    const frame = frameRef.current;
    if (!frame?.contentWindow) {
      toast.error('La vista previa del recibo aún no está lista.');
      return;
    }

    try {
      frame.contentWindow.focus();
      frame.contentWindow.print();
    } catch (error) {
      toast.error('No se pudo abrir la impresión del recibo', {
        description: getErrorMessage(error),
      });
    }
  }

  return (
    <Dialog open={order !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[92vh] w-[min(96vw,64rem)] max-w-4xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 space-y-1 border-b border-border px-5 py-4 pr-12">
          <DialogTitle>Recibo {order?.code ?? ''}</DialogTitle>
          <DialogDescription>
            Vista previa del comprobante. Use “Imprimir” para enviarlo a la impresora sin
            descargar archivos.
          </DialogDescription>
        </DialogHeader>

        <div className="relative min-h-0 flex-1 overflow-hidden bg-muted/20">
          {isLoading ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Cargando recibo…
            </div>
          ) : loadError ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="text-sm font-medium text-destructive">
                No se pudo cargar el recibo.
              </p>
              <p className="max-w-md text-xs text-muted-foreground">
                {getErrorMessage(loadError)}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setReloadKey((current) => current + 1)}
              >
                <RefreshCw className="size-4" aria-hidden />
                Reintentar
              </Button>
            </div>
          ) : html ? (
            <iframe
              ref={frameRef}
              title={`Vista previa del recibo ${order?.code ?? ''}`}
              srcDoc={html}
              className="size-full border-0 bg-white"
              onLoad={() => setIsFrameReady(true)}
            />
          ) : null}
        </div>

        <DialogFooter className="shrink-0 border-t border-border px-5 py-3">
          <Button type="button" variant="outline" onClick={onClose}>
            Cerrar
          </Button>
          <Button
            type="button"
            onClick={handlePrint}
            disabled={!html || isLoading || Boolean(loadError) || !isFrameReady}
          >
            <Printer className="size-4" aria-hidden />
            Imprimir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
