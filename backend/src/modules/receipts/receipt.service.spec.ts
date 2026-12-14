import { PrismaService } from '../../database/prisma.service';
import {
  ReceiptService,
  type ReceiptOrderData,
} from './receipt.service';

function createOrder(
  overrides: Partial<ReceiptOrderData> = {},
): ReceiptOrderData {
  return {
    id: 'order-1',
    code: 'V-001',
    orderDate: '2026-12-13T00:00:00.000Z',
    status: 'CONFIRMED',
    subtotal: '56.80',
    tax: '0.00',
    total: '56.80',
    paidAmount: '56.80',
    balanceDue: '0.00',
    customer: null,
    seller: null,
    warehouse: null,
    items: [
      {
        id: 'item-1',
        quantity: 2,
        unitPrice: '29.90',
        discountPct: '5.02',
        discountAmount: '3.00',
        total: '56.80',
        variant: {
          sku: 'SKU-1',
          name: 'Variante',
          product: { name: 'Producto' },
        },
      },
    ],
    payments: [
      {
        id: 'payment-1',
        paymentMethod: 'CASH',
        amount: '56.80',
        amountReceived: '60.00',
        changeReturned: '3.20',
        reference: null,
        notes: null,
        createdAt: '2026-12-13T00:00:00.000Z',
      },
    ],
    ...overrides,
  };
}

describe('ReceiptService.buildReceiptHTML', () => {
  const service = new ReceiptService({} as unknown as PrismaService);

  it('emits a discounted sale at full price and hides the discount', () => {
    const html = service.buildReceiptHTML(createOrder());

    expect(html).toContain('Bs 29,90');
    expect(html).toContain('Bs 59,80');
    expect(html).not.toContain('Desc.');
    expect(html).not.toContain('Bs 3,00');
    expect(html).not.toContain('Bs 56,80');
    expect(html).not.toContain('Detalle de pagos');
    expect(html).toContain('Forma de pago');
    expect(html).toContain('PAGADO COMPLETO');
  });

  it('keeps the detailed payment breakdown when there is no discount', () => {
    const html = service.buildReceiptHTML(
      createOrder({
        subtotal: '59.80',
        total: '59.80',
        paidAmount: '59.80',
        items: [
          {
            id: 'item-1',
            quantity: 2,
            unitPrice: '29.90',
            discountPct: '0.00',
            discountAmount: '0.00',
            total: '59.80',
            variant: {
              sku: 'SKU-1',
              name: 'Variante',
              product: { name: 'Producto' },
            },
          },
        ],
        payments: [
          {
            id: 'payment-1',
            paymentMethod: 'CASH',
            amount: '59.80',
            amountReceived: '60.00',
            changeReturned: '0.20',
            reference: null,
            notes: null,
            createdAt: '2026-12-13T00:00:00.000Z',
          },
        ],
      }),
    );

    expect(html).toContain('Detalle de pagos');
    expect(html).toContain('Bs 59,80');
    expect(html).toContain('Cambio');
    expect(html).not.toContain('Forma de pago');
  });

  it('shows the gross total and the real pending balance on partial payments', () => {
    const html = service.buildReceiptHTML(
      createOrder({
        paidAmount: '28.40',
        balanceDue: '28.40',
        payments: [
          {
            id: 'payment-1',
            paymentMethod: 'CASH',
            amount: '28.40',
            amountReceived: '30.00',
            changeReturned: '1.60',
            reference: null,
            notes: null,
            createdAt: '2026-12-13T00:00:00.000Z',
          },
        ],
      }),
    );

    expect(html).toContain('Bs 59,80');
    expect(html).toContain('Bs 31,40');
    expect(html).toContain('Bs 28,40');
    expect(html).toContain('PAGO A CUENTA (PENDIENTE)');
    expect(html).not.toContain('+Bs 28,40');
  });
});
