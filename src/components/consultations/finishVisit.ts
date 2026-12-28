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

export interface SentOrders {
  labOrders: { id: string; test_name: string }[];
  prescriptions: { id: string; medicines: string[] }[];
}

export interface FinishSteps {
  /** The orders of this visit that are already saved. */
  findSent: () => Promise<SentOrders>;
  sendLabOrder: (order: LabOrderDraft) => Promise<string>;
  sendPrescription: (items: PrescriptionDraft[]) => Promise<string>;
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
const messageOf = (error: unknown) => {
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message ? message : 'Unknown error';
};

/** Marks the drafts that were sent before, for example when the connection broke after sending. */
export function claimSentOrders(orders: VisitOrders, sent: SentOrders): VisitOrders {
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
  const lost = sent.prescriptions
    .filter(({ id }) => !known.has(id))
    .flatMap(({ id, medicines }) => medicines.map((name) => ({ id, name })));
  const prescriptions = orders.prescriptions.map((item) => {
    if (isSentPrescription(item)) return item;
    const index = lost.findIndex(({ name }) => same(name, item.medication_name));
    if (index < 0) return item;
    const [{ id }] = lost.splice(index, 1);
    return { ...item, prescriptionId: id };
  });

  return { lab_orders, prescriptions };
}

export async function finishVisit(draft: VisitOrders, steps: FinishSteps): Promise<FinishResult> {
  let orders = draft;
  const saved: string[] = [];
  const notSaved: { what: string; why: string }[] = [];
  const unsentMedicines = () => orders.prescriptions.filter((item) => !isSentPrescription(item));
  const names = (items: PrescriptionDraft[]) =>
    items.map((item) => item.medication_name).join(', ');

  if (unsentMedicines().length > 0 || !orders.lab_orders.every(isSentLabOrder)) {
    try {
      orders = claimSentOrders(orders, await steps.findSent());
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

  const medicines = unsentMedicines();
  if (medicines.length > 0) {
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
