import { describe, expect, it } from 'vitest';

import {
  billTotals,
  looksLikeCardNumber,
  methodLabel,
  splitPayment,
  type PaymentLine,
} from '@/lib/clinical/billingMath';

const line = (over: Partial<PaymentLine>): PaymentLine => ({
  id: 'a',
  method: 'cash',
  amount: 0,
  reference: '',
  ...over,
});

describe('billTotals', () => {
  it('adds no tax unless an item is taxable', () => {
    expect(billTotals([{ quantity: 2, unit_price: 500 }])).toEqual({
      subtotal: 1000,
      discount: 0,
      tax: 0,
      total: 1000,
    });
  });

  it('takes the discount off first, then adds GST to the taxable items only', () => {
    const lines = [
      { quantity: 1, unit_price: 1000 },
      { quantity: 2, unit_price: 100, tax_percent: 5 },
    ];
    expect(billTotals(lines, 10)).toEqual({ subtotal: 1200, discount: 120, tax: 9, total: 1089 });
  });

  it('works in whole paise', () => {
    expect(billTotals([{ quantity: 3, unit_price: 33.335 }]).total).toBe(100.01);
    expect(
      billTotals([
        { quantity: 1, unit_price: 0.1 },
        { quantity: 1, unit_price: 0.2 },
      ]).total
    ).toBe(0.3);
  });

  it('counts an item without a price as nothing, and keeps the discount between 0 and 100', () => {
    expect(billTotals([{ quantity: 1, unit_price: NaN }]).total).toBe(0);
    expect(billTotals([{ quantity: 1, unit_price: 100 }], 150).total).toBe(0);
    expect(billTotals([{ quantity: 1, unit_price: 100 }], -5).total).toBe(100);
  });
});

describe('splitPayment', () => {
  it('stores what is due and gives the rest back as change', () => {
    const split = splitPayment(1850, [line({ amount: 2000 })]);
    expect(split.parts[0]).toMatchObject({ amount: 1850, notes: expect.stringContaining('150') });
    expect(split).toMatchObject({ applied: 1850, change: 150, remaining: 0, problem: undefined });
  });

  it('gives change once when cash comes in two rows', () => {
    const split = splitPayment(1000, [
      line({ id: 'a', amount: 600 }),
      line({ id: 'b', amount: 500 }),
    ]);
    expect(split.parts.map((part) => part.amount)).toEqual([600, 400]);
    expect(split.change).toBe(100);
  });

  it('lets cash cover what the other methods leave, whatever the order of the rows', () => {
    const split = splitPayment(1000, [
      line({ id: 'a', amount: 1000 }),
      line({ id: 'b', method: 'upi', amount: 700, reference: '412345678901' }),
    ]);
    expect(split.parts.map((part) => part.amount)).toEqual([300, 700]);
    expect(split).toMatchObject({ applied: 1000, change: 700, remaining: 0 });
  });

  it('never stores more than the balance', () => {
    const upi = splitPayment(500, [line({ method: 'upi', amount: 800, reference: '1' })]);
    expect(upi.problem).toMatchObject({ field: 'amount', message: expect.stringContaining('500') });
    const unneeded = splitPayment(500, [
      line({ id: 'a', method: 'upi', amount: 500, reference: '1' }),
      line({ id: 'b', amount: 100 }),
    ]);
    expect(unneeded.problem).toMatchObject({ lineId: 'b', field: 'amount' });
  });

  it('asks for a reference for UPI and the card machine, not for cash or insurance', () => {
    const problemOf = (method: PaymentLine['method']) =>
      splitPayment(100, [line({ method, amount: 100 })]).problem?.message;
    expect(problemOf('upi')).toBe('Enter the UPI reference (UTR).');
    expect(problemOf('card')).toBe('Enter the approval code.');
    expect(problemOf('cash')).toBeUndefined();
    expect(problemOf('insurance')).toBeUndefined();
  });

  it('refuses a card number in place of the approval code', () => {
    expect(looksLikeCardNumber('4111 1111 1111 1111')).toBe(true);
    expect(looksLikeCardNumber('412345678901')).toBe(false);
    const split = splitPayment(100, [
      line({ method: 'card', amount: 100, reference: '4111-1111-1111-1111' }),
    ]);
    expect(split.problem).toMatchObject({ field: 'reference' });
  });

  it('asks for an amount', () => {
    expect(splitPayment(100, [line({})]).problem?.message).toBe('Enter the amount received.');
  });
});

it('names older methods too', () => {
  expect(methodLabel('card')).toBe('Card machine');
  expect(methodLabel('bank_transfer')).toBe('Bank transfer');
  expect(methodLabel('gift_card')).toBe('gift card');
});
