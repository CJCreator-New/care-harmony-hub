import { addDays, isAfter, parseISO, startOfDay } from 'date-fns';
import { courseDays } from '@/lib/clinical/plainDirections';

interface Medicine {
  id: string;
  medication_name: string;
  duration?: string | null;
  is_dispensed?: boolean | null;
}

interface PrescribedMedicines<Item extends Medicine> {
  status: string;
  created_at: string;
  dispensed_at?: string | null;
  items?: Item[] | null;
}

const NOT_GIVEN = new Set(['cancelled', 'rejected', 'discontinued', 'expired']);
const GIVEN = new Set(['dispensed', 'completed']);

/**
 * The medicines the pharmacy has given and that are not finished, newest first, and those it still
 * has to give. A course is finished only when its written length has passed; a medicine without a
 * length stays, with its date. When the same medicine was given twice, the newer directions count.
 */
export function medicinesToTake<Item extends Medicine>(
  prescriptions: readonly PrescribedMedicines<Item>[],
  now = new Date()
): { toTake: { item: Item; givenAt: string }[]; toCollect: Item[] } {
  const given: { item: Item; givenAt: string }[] = [];
  const toCollect: Item[] = [];

  for (const prescription of prescriptions) {
    if (NOT_GIVEN.has(prescription.status)) continue;
    const givenAt = prescription.dispensed_at ?? prescription.created_at;
    for (const item of prescription.items ?? []) {
      // `is_dispensed` tells the items apart only when a part of the prescription was given.
      const isGiven =
        GIVEN.has(prescription.status) ||
        (prescription.status === 'partially_dispensed' && item.is_dispensed === true);
      if (isGiven) given.push({ item, givenAt });
      else toCollect.push(item);
    }
  }

  given.sort((a, b) => b.givenAt.localeCompare(a.givenAt));
  const newest = new Map<string, { item: Item; givenAt: string }>();
  for (const entry of given) {
    const name = entry.item.medication_name.trim().toLowerCase();
    if (!newest.has(name)) newest.set(name, entry);
  }
  // Only now: when the newest course is over, an older one of the same medicine is over too.
  const toTake = [...newest.values()].filter(({ item, givenAt }) => {
    const days = courseDays(item.duration);
    return days === null || !isAfter(startOfDay(now), addDays(startOfDay(parseISO(givenAt)), days));
  });
  return { toTake, toCollect };
}
