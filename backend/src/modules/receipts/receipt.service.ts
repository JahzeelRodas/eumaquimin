import {
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import puppeteer, { type Browser } from 'puppeteer';
import type { AuthenticatedUser } from '../../common/types/authenticated-user';
import { PrismaService } from '../../database/prisma.service';

export interface ReceiptOrderData {
  id: string;
  code: string;
  orderDate: Date | string;
  confirmedAt?: Date | string | null;
  status: string;
  subtotal: unknown;
  tax: unknown;
  total: unknown;
  paidAmount: unknown;
  balanceDue: unknown;
  notes?: string | null;
  customer: {
    legalName: string;
    tradeName: string | null;
    taxId: string | null;
    phone: string | null;
    email: string | null;
  } | null;
  seller: {
    code: string;
    user: {
      firstName: string;
      lastName: string;
    };
  } | null;
  warehouse: {
    code: string;
    name: string;
    branch: {
      name: string;
    } | null;
  } | null;
  items: Array<{
    id: string;
    quantity: unknown;
    unitPrice: unknown;
    discountPct: unknown;
    discountAmount: unknown;
    total: unknown;
    variant: {
      sku: string;
      name: string;
      product: {
        name: string;
      };
    };
  }>;
  payments: Array<{
    id: string;
    paymentMethod: string;
    amount: unknown;
    amountReceived?: unknown;
    changeReturned?: unknown;
    reference?: string | null;
    notes?: string | null;
    createdAt: Date | string;
  }>;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function toNum(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function roundMoney(value: number): number {
  return Number(value.toFixed(2));
}

function formatMoney(value: unknown): string {
  const num = toNum(value);
  return `Bs ${num.toLocaleString('es-BO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(value: Date | string | null | undefined): string {
  if (!value) return '—';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('es-BO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

@Injectable()
export class ReceiptService implements OnModuleDestroy {
  private readonly logger = new Logger(ReceiptService.name);
  private browser: Browser | null = null;

  constructor(private readonly prisma: PrismaService) {}

  private async getBrowser(): Promise<Browser> {
    if (this.browser && this.browser.connected) {
      return this.browser;
    }

    const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH?.trim() || undefined;
    this.browser = await puppeteer.launch({
      headless: true,
      executablePath,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--font-render-hinting=none',
      ],
    });

    this.browser.on('disconnected', () => {
      this.browser = null;
    });

    this.logger.log('Puppeteer browser initialized');
    return this.browser;
  }

  async onModuleDestroy(): Promise<void> {
    if (this.browser) {
      await this.browser.close().catch(() => undefined);
      this.browser = null;
    }
  }

  private canManageOtherSellers(user: AuthenticatedUser): boolean {
    const permissions = user.permissions ?? [];
    return (
      permissions.includes('sales.sale.authorize') ||
      user.roles?.some((r) =>
        ['SUPER_ADMIN', 'ADMIN', 'GERENTE'].includes(String(r).toUpperCase()),
      ) === true
    );
  }

  private async loadAuthorizedOrder(
    salesOrderId: string,
    user: AuthenticatedUser,
  ): Promise<ReceiptOrderData> {
    const order = await this.prisma.salesOrder.findUnique({
      where: { id: salesOrderId },
      include: {
        customer: {
          select: {
            legalName: true,
            tradeName: true,
            taxId: true,
            phone: true,
            email: true,
          },
        },
        seller: {
          select: {
            id: true,
            code: true,
            userId: true,
            user: {
              select: {
                firstName: true,
                lastName: true,
              },
            },
          },
        },
        warehouse: {
          select: {
            code: true,
            name: true,
            branch: {
              select: {
                name: true,
              },
            },
          },
        },
        items: {
          orderBy: { createdAt: 'asc' },
          include: {
            variant: {
              select: {
                sku: true,
                name: true,
                product: {
                  select: {
                    name: true,
                  },
                },
              },
            },
          },
        },
        payments: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('La orden de venta no existe.');
    }

    if (
      !this.canManageOtherSellers(user) &&
      order.seller?.userId !== user.id
    ) {
      throw new ForbiddenException(
        'No tiene permiso para generar el recibo de ventas de otro vendedor.',
      );
    }

    return order as unknown as ReceiptOrderData;
  }

  buildReceiptHTML(order: ReceiptOrderData): string {
    const items = order.items ?? [];
    const grossTotal = roundMoney(
      items.reduce(
        (sum, item) =>
          sum + roundMoney(toNum(item.quantity) * toNum(item.unitPrice)),
        0,
      ),
    );
    const actualTotal = toNum(order.total);
    const actualPaid =
      order.paidAmount !== undefined && order.paidAmount !== null
        ? toNum(order.paidAmount)
        : (order.payments ?? []).reduce((sum, p) => sum + toNum(p.amount), 0);
    const actualBalance =
      order.balanceDue !== undefined && order.balanceDue !== null
        ? Math.max(0, toNum(order.balanceDue))
        : Math.max(0, Number((actualTotal - actualPaid).toFixed(2)));

    // El descuento es interno: el recibo se emite por el precio completo.
    const hiddenDiscount = roundMoney(Math.max(0, grossTotal - actualTotal));
    const hasHiddenDiscount = hiddenDiscount > 0.009;
    const receiptTotal = hasHiddenDiscount ? grossTotal : actualTotal;
    const receiptPaid = roundMoney(Math.max(0, receiptTotal - actualBalance));
    const receiptBalance = actualBalance;

    const isFullyPaid = receiptBalance <= 0.009;
    const customerName = order.customer
      ? order.customer.tradeName || order.customer.legalName
      : 'Consumidor / Sin cliente';
    const sellerName =
      `${order.seller?.user?.firstName ?? ''} ${order.seller?.user?.lastName ?? ''}`.trim() ||
      order.seller?.code ||
      '—';
    const locationText = [
      order.warehouse?.name,
      order.warehouse?.branch?.name ? `(${order.warehouse.branch.name})` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const itemsRows = items
      .map((item) => {
        const quantity = toNum(item.quantity);
        const unitPrice = toNum(item.unitPrice);
        const lineTotal = roundMoney(quantity * unitPrice);
        const variantSub = item.variant?.name ? ` · ${escapeHtml(item.variant.name)}` : '';
        return `
          <tr>
            <td>
              <div class="item-name">${escapeHtml(item.variant?.product?.name || 'Producto')}</div>
              <div class="item-sku">${escapeHtml(item.variant?.sku || '')}${variantSub}</div>
            </td>
            <td class="num">${escapeHtml(quantity)}</td>
            <td class="num">${escapeHtml(formatMoney(unitPrice))}</td>
            <td class="num bold">${escapeHtml(formatMoney(lineTotal))}</td>
          </tr>
        `;
      })
      .join('');

    const paymentMethods = Array.from(
      new Set(
        (order.payments ?? []).map((pay) =>
          pay.paymentMethod === 'CASH' ? 'Efectivo' : 'QR',
        ),
      ),
    );
    const paymentMethodsLabel =
      paymentMethods.length > 0 ? paymentMethods.join(' · ') : 'Pago registrado';

    const paymentsBlock =
      order.payments && order.payments.length > 0
        ? hasHiddenDiscount
          ? `
          <div class="section-label">Forma de pago</div>
          <div class="payments-card">
            <div class="payment-row">
              <div>
                <div class="bold">${escapeHtml(paymentMethodsLabel)}</div>
              </div>
              <div class="num">
                <div class="bold green">+${escapeHtml(formatMoney(receiptPaid))}</div>
              </div>
            </div>
          </div>
        `
          : `
          <div class="section-label">Detalle de pagos y abonos (${order.payments.length})</div>
          <div class="payments-card">
            ${order.payments
              .map((pay) => {
                const methodLabel = pay.paymentMethod === 'CASH' ? 'Efectivo' : 'QR';
                const refPart = pay.reference ? ` · Ref: ${escapeHtml(pay.reference)}` : '';
                const changeVal = toNum(pay.changeReturned);
                const changeHtml =
                  pay.paymentMethod === 'CASH' && changeVal > 0
                    ? `<div class="muted xs">Cambio: ${escapeHtml(formatMoney(changeVal))}</div>`
                    : '';
                return `
                  <div class="payment-row">
                    <div>
                      <div class="bold">${escapeHtml(methodLabel)}${refPart}</div>
                      ${pay.notes ? `<div class="muted xs">${escapeHtml(pay.notes)}</div>` : ''}
                      <div class="muted xs">${escapeHtml(formatDate(pay.createdAt))}</div>
                    </div>
                    <div class="num">
                      <div class="bold green">+${escapeHtml(formatMoney(pay.amount))}</div>
                      ${changeHtml}
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        `
        : '';

    return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>Recibo ${escapeHtml(order.code)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm 12mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 11px;
      line-height: 1.35;
      color: #0f172a;
      background: #ffffff;
    }
    .receipt {
      width: 100%;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      border-bottom: 1.5px solid #cbd5e1;
      padding-bottom: 8px;
      margin-bottom: 10px;
    }
    .brand {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #1e3a8a;
    }
    .title {
      font-size: 18px;
      font-weight: 700;
      color: #0f172a;
      margin-top: 2px;
    }
    .meta {
      font-size: 10px;
      color: #475569;
      margin-top: 2px;
    }
    .badge {
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 9.5px;
      font-weight: 700;
      white-space: nowrap;
      background: ${isFullyPaid ? '#dcfce7' : '#fef3c7'};
      color: ${isFullyPaid ? '#15803d' : '#b45309'};
    }
    .grid-info {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 5px 14px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 7px;
      padding: 8px 10px;
      margin-bottom: 10px;
      font-size: 10.5px;
    }
    .muted {
      color: #64748b;
    }
    .bold {
      font-weight: 700;
    }
    .xs {
      font-size: 9.5px;
    }
    .num {
      text-align: right;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #e2e8f0;
      margin-bottom: 10px;
      font-size: 10.5px;
    }
    th {
      background: #f1f5f9;
      color: #334155;
      font-weight: 600;
      padding: 6px 8px;
      border-bottom: 1px solid #cbd5e1;
      text-align: left;
    }
    th.num {
      text-align: right;
    }
    td {
      padding: 6px 8px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: top;
    }
    tr:last-child td {
      border-bottom: none;
    }
    .item-name {
      font-weight: 600;
      color: #0f172a;
    }
    .item-sku {
      font-size: 9.5px;
      color: #64748b;
    }
    .totals {
      border: 1px solid #e2e8f0;
      background: #f8fafc;
      border-radius: 7px;
      padding: 9px 12px;
      margin-bottom: 10px;
      font-size: 11px;
    }
    .totals-line {
      display: flex;
      justify-content: space-between;
      margin-bottom: 4px;
    }
    .totals-line:last-child {
      margin-bottom: 0;
    }
    .totals-due {
      border-top: 1px solid #cbd5e1;
      padding-top: 6px;
      margin-top: 5px;
      font-size: 13px;
      font-weight: 700;
    }
    .green {
      color: #15803d;
    }
    .due-color {
      color: ${receiptBalance > 0 ? '#b45309' : '#15803d'};
    }
    .section-label {
      font-size: 10px;
      font-weight: 700;
      color: #475569;
      margin-bottom: 5px;
    }
    .payments-card {
      border: 1px solid #e2e8f0;
      border-radius: 7px;
      overflow: hidden;
    }
    .payment-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      padding: 6px 10px;
      border-bottom: 1px solid #e2e8f0;
      font-size: 10.5px;
    }
    .payment-row:last-child {
      border-bottom: none;
    }
    .notes {
      margin-top: 8px;
      font-size: 10px;
      color: #475569;
    }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="header">
      <div>
        <div class="brand">EUMAQUIMIN ERP · Comprobante de venta</div>
        <div class="title">Orden ${escapeHtml(order.code)}</div>
        <div class="meta">
          Emitido: ${escapeHtml(formatDate(order.confirmedAt || order.orderDate))}
          ${locationText ? ` · ${escapeHtml(locationText)}` : ''}
        </div>
      </div>
      <span class="badge">${isFullyPaid ? 'PAGADO COMPLETO' : 'PAGO A CUENTA (PENDIENTE)'}</span>
    </div>

    <div class="grid-info">
      <div><span class="muted">Cliente:</span> <span class="bold">${escapeHtml(customerName)}</span></div>
      <div><span class="muted">NIT / Doc.:</span> <span class="bold">${escapeHtml(order.customer?.taxId || '—')}</span></div>
      <div><span class="muted">Vendedor:</span> <span class="bold">${escapeHtml(sellerName)}</span></div>
      <div><span class="muted">Teléfono cliente:</span> <span class="bold">${escapeHtml(order.customer?.phone || '—')}</span></div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Producto / Variante</th>
          <th class="num">Cant.</th>
          <th class="num">P. Unit.</th>
          <th class="num">Subtotal</th>
        </tr>
      </thead>
      <tbody>
        ${itemsRows}
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-line">
        <span class="muted">Total de la venta</span>
        <span class="bold">${escapeHtml(formatMoney(receiptTotal))}</span>
      </div>
      <div class="totals-line">
        <span class="muted">Total pagado / abonado</span>
        <span class="bold green">${escapeHtml(formatMoney(receiptPaid))}</span>
      </div>
      <div class="totals-line totals-due">
        <span>Saldo pendiente (Debe)</span>
        <span class="due-color">${escapeHtml(formatMoney(receiptBalance))}</span>
      </div>
    </div>

    ${paymentsBlock}

    ${
      order.notes
        ? `<div class="notes"><span class="bold">Notas:</span> ${escapeHtml(order.notes)}</div>`
        : ''
    }
  </div>
</body>
</html>`;
  }

  private async renderHtmlToPdf(html: string): Promise<Buffer> {
    let page: Awaited<ReturnType<Browser['newPage']>> | null = null;
    try {
      const browser = await this.getBrowser();
      page = await browser.newPage();
      await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 1 });
      await page.setContent(html, { waitUntil: 'domcontentloaded' });

      const pdfBytes = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: {
          top: '10mm',
          bottom: '10mm',
          left: '12mm',
          right: '12mm',
        },
      });

      return Buffer.from(pdfBytes);
    } catch (error) {
      this.logger.error('Error generating receipt PDF with Puppeteer', error);
      throw new InternalServerErrorException(
        error instanceof Error
          ? `No se pudo generar el PDF del recibo: ${error.message}`
          : 'No se pudo generar el PDF del recibo.',
      );
    } finally {
      if (page) {
        await page.close().catch(() => undefined);
      }
    }
  }

  async generateReceiptPDF(
    salesOrderId: string,
    user: AuthenticatedUser,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const order = await this.loadAuthorizedOrder(salesOrderId, user);
    const html = this.buildReceiptHTML(order);
    const buffer = await this.renderHtmlToPdf(html);
    const safeCode = String(order.code || order.id).replace(/[^a-zA-Z0-9_-]/g, '_');
    return {
      buffer,
      filename: `recibo-${safeCode}.pdf`,
    };
  }

  async generateReceiptHTML(
    salesOrderId: string,
    user: AuthenticatedUser,
  ): Promise<string> {
    const order = await this.loadAuthorizedOrder(salesOrderId, user);
    return this.buildReceiptHTML(order);
  }
}