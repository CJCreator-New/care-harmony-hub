/**
 * Money at the billing desk. The screen and the save use the same functions, so the total a
 * patient is told is the total that is stored.
 */
import { formatCurrency } from '@/lib/format';

/** Rupees rounded to whole paise, which is what the `numeric(10,2)` columns hold. */
export const toMoney = (amount: number): number =>
  Math.round((amount + Number.EPSILON) * 100) / 100;

const sumMoney = (amounts: number[]) => toMoney(amounts.reduce((sum, amount) => sum + amount, 0));

// ── Bills ─────────────────────────────────────────────────────────────────────

export interface BillLine {
  quantity: number;
  unit_price: number;
  /** GST rate of this item. 0 for clinical services, which are exempt. */
  tax_percent?: number;
}

export interface BillTotals {
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
}

export const lineTotal = ({ quantity, unit_price }: BillLine): number =>
  toMoney((Number(quantity) || 0) * (Number(unit_price) || 0));

/** Discount comes off every line first, then GST is added on what is left of the taxable ones. */
export function billTotals(lines: BillLine[], discountPercent = 0): BillTotals {
  const rate = Math.min(100, Math.max(0, Number(discountPercent) || 0)) / 100;
  const subtotal = sumMoney(lines.map(lineTotal));
  const discount = toMoney(subtotal * rate);
  const tax = toMoney(
    lines.reduce(
      (sum, line) => sum + lineTotal(line) * (1 - rate) * ((Number(line.tax_percent) || 0) / 100),
      0
    )
  );
  return { subtotal, discount, tax, total: toMoney(subtotal - discount + tax) };
}

// ── Payments ──────────────────────────────────────────────────────────────────

export type PaymentMethod = 'cash' | 'upi' | 'card' | 'insurance';

interface MethodRule {
  value: PaymentMethod;
  label: string;
  /** What to type to find this payment again on a bank or insurer statement. */
  reference?: { label: string; hint: string; required: boolean };
}

export const PAYMENT_METHODS: readonly MethodRule[] = [
  { value: 'cash', label: 'Cash' },
  {
    value: 'upi',
    label: 'UPI',
    reference: {
      label: 'UPI reference (UTR)',
      hint: 'The 12 digits shown on the phone after paying.',
      required: true,
    },
  },
  {
    value: 'card',
    label: 'Card machine',
    reference: {
      label: 'Approval code',
      hint: 'Printed on the card slip. Never type the card number.',
      required: true,
    },
  },
  {
    value: 'insurance',
    label: 'Insurance',
    reference: {
      label: 'Claim or settlement number',
      hint: 'Leave it empty if the insurer gave none.',
      required: false,
    },
  },
];

/** Earlier payments may hold methods that the desk no longer offers. */
const OLDER_METHODS: Record<string, string> = { bank_transfer: 'Bank transfer', check: 'Cheque' };

export const methodLabel = (method: string): string =>
  PAYMENT_METHODS.find((rule) => rule.value === method)?.label ??
  OLDER_METHODS[method] ??
  method.replace(/_/g, ' ');

/** One row of the payment form. `id` becomes the id of the payment, so it is stored once. */
export interface PaymentLine {
  id: string;
  method: PaymentMethod;
  /** What was handed over. For cash it can be more than what is due. */
  amount: number;
  reference: string;
}

/** What is stored for one line. */
export interface PaymentPart {
  id: string;
  method: PaymentMethod;
  amount: number;
  reference?: string;
  notes?: string;
}

export interface PaymentSplit {
  /** What to store. Only complete when `problem` is undefined. */
  parts: PaymentPart[];
  /** Sum of `parts`: what goes against the bill. */
  applied: number;
  /** Cash to give back. */
  change: number;
  /** Still to pay after this. */
  remaining: number;
  problem?: { lineId: string; field: 'amount' | 'reference'; message: string };
}

/** 13 to 19 digits that pass the check digit of a card number. */
export function looksLikeCardNumber(text: string): boolean {
  const digits = text.replace(/[\s-]/g, '');
  if (!/^\d{13,19}$/.test(digits)) return false;
  const sum = [...digits].reverse().reduce((total, digit, index) => {
    const value = Number(digit) * (index % 2 ? 2 : 1);
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return sum % 10 === 0;
}

/**
 * Divides what was handed over between the bill and the change. Nothing above the balance is ever
 * stored: only cash can be more than what is due, and the extra is given back.
 */
export function splitPayment(balance: number, lines: PaymentLine[]): PaymentSplit {
  const due = Math.max(0, toMoney(balance));
  const notCash = sumMoney(lines.filter((l) => l.method !== 'cash').map((l) => l.amount || 0));
  let cashDue = Math.max(0, toMoney(due - notCash));
  let problem: PaymentSplit['problem'];
  let change = 0;

  const parts = lines.map((line): PaymentPart => {
    const report = (field: 'amount' | 'reference', message: string) => {
      problem ??= { lineId: line.id, field, message };
    };
    const handedOver = toMoney(Number(line.amount) || 0);
    const rule = PAYMENT_METHODS.find((method) => method.value === line.method);
    const reference = rule?.reference ? line.reference.trim() : '';
    let amount = handedOver;
    let notes: string | undefined;

    if (handedOver <= 0) report('amount', 'Enter the amount received.');
    else if (line.method === 'cash') {
      amount = Math.min(handedOver, cashDue);
      if (amount <= 0)
        report('amount', 'The other payments already cover the bill. Remove this one.');
      cashDue = toMoney(cashDue - amount);
      const back = toMoney(handedOver - amount);
      change = toMoney(change + back);
      if (back > 0)
        notes = `Cash received ${formatCurrency(handedOver)}, change given ${formatCurrency(back)}`;
    } else if (notCash > due) {
      report(
        'amount',
        `This is more than the ${formatCurrency(due)} due. Only cash can give change.`
      );
    }

    if (looksLikeCardNumber(reference))
      report('reference', 'This looks like a card number. Type the approval code instead.');
    else if (rule?.reference?.required && !reference)
      report('reference', `Enter the ${rule.reference.label.replace(/^A/, 'a')}.`);

    return { id: line.id, method: line.method, amount, reference: reference || undefined, notes };
  });

  const applied = sumMoney(parts.map((part) => part.amount));
  return { parts, applied, change, remaining: Math.max(0, toMoney(due - applied)), problem };
}
