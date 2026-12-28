import type { Prescription, PrescriptionItem } from '@/lib/hooks/pharmacy';
import {
  isExpired,
  itemProgress,
  matchDoubt,
  needsSecondCheck,
  substitutesFor,
  suggestStock,
  type DispenseLine,
  type MatchDoubt,
  type StockItem,
} from '@/modules/prescription-dispensing';

/** What the pharmacist typed or chose. Everything else has a default. */
export interface LineEdit {
  givenBefore?: string;
  quantity?: string;
  stockId?: string;
  batch?: string;
  /** Ticked: this is the medicine that was prescribed, or the one the prescriber agreed to. */
  isConfirmed?: boolean;
  isOutside?: boolean;
  supplier?: string;
}

export type LineField = 'givenBefore' | 'quantity' | 'stock' | 'confirmed' | 'batch' | 'supplier';

export const fieldId = (itemId: string, field: LineField) => `dispense-${itemId}-${field}`;

export interface Line {
  item: PrescriptionItem;
  /** `null`: some was given earlier, and nobody wrote down how many. */
  given: number | null;
  /** `null`: the doctor wrote no quantity, or it is not known what was given. */
  remaining: number | null;
  quantity: string;
  amount: number;
  stock: StockItem | null;
  doubt: MatchDoubt | null;
  batch: string;
  substitutes: StockItem[];
  needsSecondCheck: boolean;
  problems: Partial<Record<LineField, string>>;
}

export const wholeNumber = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text) : NaN);

export const stockLabel = (stock: Pick<StockItem, 'name' | 'strength'>) =>
  stock.strength && !stock.name.toLowerCase().includes(stock.strength.toLowerCase())
    ? `${stock.name} ${stock.strength}`
    : stock.name;

/** One line for each medicine: what is left to give, from where, and what stops it. */
export function dispenseLines(
  prescription: Prescription,
  edits: Readonly<Record<string, LineEdit>>,
  stock: readonly StockItem[],
  { hasAnswer }: { hasAnswer: boolean }
): Line[] {
  const progress = itemProgress(prescription);
  return prescription.items.map((item) => {
    const edit = edits[item.id] ?? {};
    const { given, remaining: known } = progress.get(item.id)!;
    const before = given === null ? wholeNumber(edit.givenBefore ?? '') : 0;
    const remaining =
      given !== null
        ? known
        : item.quantity == null || Number.isNaN(before)
          ? null
          : Math.max(0, item.quantity - before);

    const isOutside = !!edit.isOutside;
    const chosen = edit.stockId
      ? (stock.find(({ id }) => id === edit.stockId) ?? null)
      : suggestStock(item, stock);
    const doubt = chosen && !isOutside ? matchDoubt(item, chosen, stock) : null;
    const batch = edit.batch ?? chosen?.batch_number ?? '';
    const expired = !!chosen && isExpired(chosen);

    const suggested =
      remaining === null
        ? ''
        : String(
            chosen && !isOutside && !expired ? Math.min(remaining, chosen.current_stock) : remaining
          );
    const quantity = edit.quantity ?? suggested;
    const amount = wholeNumber(quantity);

    const problems: Line['problems'] = {};
    if (given === null) {
      if (Number.isNaN(before)) problems.givenBefore = 'Enter how many were given before';
      else if (item.quantity != null && before > item.quantity)
        problems.givenBefore = `Only ${item.quantity} were prescribed`;
    }
    if (Number.isNaN(amount)) problems.quantity = 'Enter how many to give. 0 if none.';
    else if (remaining !== null && amount > remaining)
      problems.quantity = `Only ${remaining} still to give`;
    else if (amount > 0 && isOutside) {
      if (!edit.supplier?.trim()) problems.supplier = 'Write who supplied it';
    } else if (amount > 0) {
      if (!chosen) problems.stock = 'Choose the stock item, or tick that it is not from our stock';
      else if (expired) problems.stock = 'This batch has expired. Choose another one.';
      else if (doubt === 'strength')
        problems.stock = 'This is another strength than prescribed. Ask the prescriber.';
      else if (doubt === 'substitute' && !hasAnswer)
        problems.stock = 'This is another product than prescribed. Ask the prescriber first.';
      else {
        if (amount > chosen.current_stock)
          problems.quantity = `Only ${chosen.current_stock} in stock`;
        if ((doubt === 'name' || doubt === 'substitute') && !edit.isConfirmed)
          problems.confirmed = 'Tick this, or choose another stock item';
        if (!batch.trim()) problems.batch = 'Enter the batch number on the pack';
      }
    }

    const isShort =
      !isOutside &&
      (!chosen || expired || !!problems.stock || chosen.current_stock < (remaining ?? 1));
    return {
      item,
      given,
      remaining,
      quantity,
      amount,
      stock: isOutside ? null : chosen,
      doubt,
      batch,
      // Offered only when the prescribed product itself cannot be given in full.
      substitutes: isShort ? substitutesFor(item, suggestStock(item, stock), stock) : [],
      needsSecondCheck:
        amount > 0 && needsSecondCheck(item.medication_name, chosen?.name, chosen?.generic_name),
      problems,
    };
  });
}

/** A medicine that is not given in full this time. */
export const isPartLine = ({ remaining, amount }: Line) => remaining !== null && amount < remaining;

export const toDispenseLine = (line: Line, edit: LineEdit = {}): DispenseLine => ({
  itemId: line.item.id,
  quantity: line.amount,
  ...(line.given === null && { givenBefore: wholeNumber(edit.givenBefore ?? '') }),
  source: line.stock
    ? {
        kind: 'stock',
        medicationId: line.stock.id,
        label: stockLabel(line.stock),
        batch: line.batch.trim(),
        expiry: line.stock.expiry_date,
      }
    : { kind: 'outside', from: edit.supplier?.trim() ?? '' },
});
