import type { Prescription, PrescriptionItem } from '@/lib/hooks/pharmacy';
import { itemProgress } from '@/modules/prescription-dispensing';

export interface MedicineLabel {
  item: PrescriptionItem;
  quantity: number | null;
  /** "batch B12, expires 31 Jan 2099". */
  detail: string | null;
}

/** Labels for what the prescription says was given. */
export function labelsOf(prescription: Prescription): MedicineLabel[] {
  const progress = itemProgress(prescription);
  return prescription.items.flatMap((item) => {
    const { given = null, detail = null } = progress.get(item.id) ?? {};
    return given === 0 ? [] : [{ item, quantity: given, detail }];
  });
}
