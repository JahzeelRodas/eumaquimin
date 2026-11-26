import { REDACTED_VALUE, redactFinancialFields } from './financial-redaction.util';

describe('redactFinancialFields', () => {
  it('redacta campos financieros en objetos anidados y arreglos', () => {
    const input = {
      id: 'quote-1',
      total: 1500,
      customer: { name: 'Cliente', creditLimit: 5000 },
      lines: [
        { description: 'Repuesto', unitPrice: 250, quantity: 2 },
        { description: 'Mano de obra', amount: 1000 },
      ],
      metadata: { currency: 'BOB', gross_margin: 0.32 },
    };

    const result = redactFinancialFields(input);

    expect(result.id).toBe('quote-1');
    expect(result.total).toBe(REDACTED_VALUE);
    expect(result.customer.name).toBe('Cliente');
    expect(result.lines[0]?.unitPrice).toBe(REDACTED_VALUE);
    expect(result.lines[0]?.quantity).toBe(2);
    expect(result.lines[1]?.amount).toBe(REDACTED_VALUE);
    expect(result.metadata.currency).toBe('BOB');
    expect(result.metadata.gross_margin).toBe(REDACTED_VALUE);
  });

  it('no altera valores primitivos ni nulos', () => {
    expect(redactFinancialFields('texto')).toBe('texto');
    expect(redactFinancialFields(42)).toBe(42);
    expect(redactFinancialFields(null)).toBeNull();
    expect(redactFinancialFields(undefined)).toBeUndefined();
  });

  it('no muta el objeto original', () => {
    const input = { total: 10, nested: { price: 5 } };
    redactFinancialFields(input);
    expect(input.total).toBe(10);
    expect(input.nested.price).toBe(5);
  });
});
