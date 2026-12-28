/**
 * Finishing a visit: the orders go out first, the note is closed last. If an order is
 * refused the note stays open, so that nothing the doctor wrote is lost behind a locked
 * record. Every order that went out is marked, and what the database already holds is read
 * before anything is sent, so that trying again never orders the same thing twice.
 */

export interface PrescriptionDraft {
  medication_name: string;
  /** The hospital's own stock entry, when the medicine was picked from it. */
  medication_id?: string | null;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
  quantity?: number | null;
  /** Set once the pharmacy has it. */
  prescriptionId?: string;
}

export interface LabOrderDraft {
  test: string;
  priority: string;
  notes: string;
  isSubmitted?: boolean;
  /** Set once the laboratory has it. */
  labOrderId?: string;
}

export interface VisitOrders {
  prescriptions: PrescriptionDraft[];
  lab_orders: LabOrderDraft[];
}

/** A medicine as the pharmacy has it. */
export type SentMedicine = Pick<
  PrescriptionDraft,
  'medication_name' | 'medication_id' | 'dosage' | 'frequency' | 'duration' | 'quantity'
> & { instructions?: string | null };

export interface SentPrescription {
  id: string;
  medicines: SentMedicine[];
}

export interface SentOrders {
  labOrders: { id: string; test_name: string }[];
  prescriptions: SentPrescription[];
}

export interface FinishSteps {
  /** The orders of this visit that are already saved. */
  findSent: () => Promise<SentOrders>;
  sendLabOrder: (order: LabOrderDraft) => Promise<string>;
  sendPrescription: (items: PrescriptionDraft[]) => Promise<string>;
  /** Takes back a prescription that the pharmacy has not started on. Throws when it has. */
  withdrawPrescription: (id: string) => Promise<void>;
  /** Keeps the marks on the open note. */
  keepOrders: (orders: VisitOrders) => Promise<void>;
  close: (orders: VisitOrders) => Promise<void>;
}

export type FinishResult =
  | { done: true; orders: VisitOrders; saved: string[] }
  | {
      done: false;
      orders: VisitOrders;
      saved: string[];
      notSaved: { what: string; why: string }[];
    };

export const isSentLabOrder = (order: LabOrderDraft) => Boolean(order.labOrderId);
export const isSentPrescription = (item: PrescriptionDraft) => Boolean(item.prescriptionId);

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The same medicine, whatever the dose: by the entry in the hospital's stock, or by name. */
const sameName = (sent: SentMedicine, item: PrescriptionDraft) =>
  (!!sent.medication_id && sent.medication_id === item.medication_id) ||
  same(sent.medication_name, item.medication_name);
const sameMedicine = (sent: SentMedicine, item: PrescriptionDraft) =>
  same(sent.medication_name, item.medication_name) &&
  same(sent.dosage, item.dosage) &&
  same(sent.frequency, item.frequency) &&
  same(sent.duration, item.duration) &&
  same(sent.instructions ?? '', item.instructions ?? '') &&
  (sent.quantity ?? null) === (item.quantity ?? null);
const messageOf = (error: unknown) => {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message ? message : 'Unknown error';
};

/**
 * Marks the drafts that were sent before, for example when the connection broke after sending. A
 * prescription counts only when everything on it is still what the doctor wants. `changed` has
 * those that name a medicine of the note with other details: the pharmacy must not keep them.
 */
export function claimSentOrders(
  orders: VisitOrders,
  sent: SentOrders
): VisitOrders & { changed: SentPrescription[] } {
  const claimed = new Set(orders.lab_orders.map((order) => order.labOrderId));
  const lab_orders = orders.lab_orders.map((order) => {
    if (isSentLabOrder(order)) return order;
    const match = sent.labOrders.find(
      ({ id, test_name }) => !claimed.has(id) && same(test_name, order.test)
    );
    if (!match) return order;
    claimed.add(match.id);
    return { ...order, isSubmitted: true, labOrderId: match.id };
  });

  const known = new Set(orders.prescriptions.map((item) => item.prescriptionId));
  const unknown = sent.prescriptions.filter(({ id }) => !known.has(id));
  const prescriptions = [...orders.prescriptions];
  const open: SentPrescription[] = [];
  for (const prescription of unknown) {
    const found = new Set<number>();
    for (const medicine of prescription.medicines) {
      const index = prescriptions.findIndex(
        (item, at) => !found.has(at) && !isSentPrescription(item) && sameMedicine(medicine, item)
      );
      if (index >= 0) found.add(index);
    }
    if (found.size < prescription.medicines.length) {
      open.push(prescription);
      continue;
    }
    for (const at of found)
      prescriptions[at] = { ...prescriptions[at], prescriptionId: prescription.id };
  }
  const changed = open.filter(({ medicines }) =>
    medicines.some((medicine) =>
      prescriptions.some((item) => !isSentPrescription(item) && sameName(medicine, item))
    )
  );

  return { lab_orders, prescriptions, changed };
}

export async function finishVisit(draft: VisitOrders, steps: FinishSteps): Promise<FinishResult> {
  let orders = draft;
  const saved: string[] = [];
  const notSaved: { what: string; why: string }[] = [];
  const unsentMedicines = () => orders.prescriptions.filter((item) => !isSentPrescription(item));
  const names = (items: PrescriptionDraft[]) =>
    items.map((item) => item.medication_name).join(', ');

  let changed: SentPrescription[] = [];
  if (unsentMedicines().length > 0 || !orders.lab_orders.every(isSentLabOrder)) {
    try {
      ({ changed, ...orders } = claimSentOrders(orders, await steps.findSent()));
    } catch (error) {
      const waiting = [
        ...orders.lab_orders.filter((order) => !isSentLabOrder(order)).map(({ test }) => test),
        ...unsentMedicines().map((item) => item.medication_name),
      ];
      return {
        done: false,
        orders,
        saved,
        notSaved: [
          {
            what: waiting.join(', '),
            why: `Could not check what was sent before: ${messageOf(error)}`,
          },
        ],
      };
    }
  }

  for (const order of orders.lab_orders) {
    if (isSentLabOrder(order)) continue;
    try {
      const labOrderId = await steps.sendLabOrder(order);
      orders = {
        ...orders,
        lab_orders: orders.lab_orders.map((one) =>
          one === order ? { ...one, isSubmitted: true, labOrderId } : one
        ),
      };
      saved.push(`Lab test: ${order.test}`);
    } catch (error) {
      notSaved.push({ what: `Lab test: ${order.test}`, why: messageOf(error) });
    }
  }

  // The old one goes first: two for the same medicine must never lie at the pharmacy together.
  let isWithdrawn = true;
  for (const { id, medicines: old } of changed) {
    try {
      await steps.withdrawPrescription(id);
    } catch (error) {
      isWithdrawn = false;
      const details = old.map((item) =>
        [item.medication_name, item.dosage, item.frequency, item.duration, item.instructions]
          .filter(Boolean)
          .join(', ')
      );
      notSaved.push({
        what: old.map((item) => item.medication_name).join(', '),
        why: `${messageOf(error)} It was sent earlier as: ${details.join('; ')}.`,
      });
    }
  }

  const medicines = unsentMedicines();
  if (medicines.length > 0 && isWithdrawn) {
    try {
      const prescriptionId = await steps.sendPrescription(medicines);
      orders = {
        ...orders,
        prescriptions: orders.prescriptions.map((item) =>
          medicines.includes(item) ? { ...item, prescriptionId } : item
        ),
      };
      saved.push(names(medicines));
    } catch (error) {
      notSaved.push({ what: names(medicines), why: messageOf(error) });
    }
  }

  if (notSaved.length === 0) {
    try {
      await steps.close(orders);
      return { done: true, orders, saved };
    } catch (error) {
      notSaved.push({ what: 'The note is still open', why: messageOf(error) });
    }
  }

  // The marks are kept so that the next try skips what went out. If this fails as well,
  // `findSent` finds those orders.
  await steps.keepOrders(orders).catch(() => {});
  return { done: false, orders, saved, notSaved };
}
