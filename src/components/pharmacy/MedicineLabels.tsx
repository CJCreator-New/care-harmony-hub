import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { format } from 'date-fns';

import { useAuth } from '@/contexts/AuthContext';
import { missingDirections, plainDirections } from '@/lib/clinical/plainDirections';
import { formatPhone } from '@/lib/format/phone';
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

/** An open dialog stops the page from scrolling, which would cut the print after one page. */
const PRINT_ONLY_LABELS = `@media print {
  body > :not([data-print-sheet]) { display: none !important; }
  body[data-scroll-locked] { overflow: visible !important; }
}`;

interface MedicineLabelsProps {
  prescription: Pick<Prescription, 'patient' | 'prescriber'>;
  labels: readonly MedicineLabel[];
  onClose: () => void;
}

/**
 * Opens the print window with one label for each medicine. The labels are only on paper: on
 * screen nothing changes, and in print everything else is left out.
 */
export function MedicineLabels({ prescription, labels, onClose }: MedicineLabelsProps) {
  const { hospital } = useAuth();
  const { patient, prescriber } = prescription;
  const hasPrinted = useRef(false);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const done = () => close.current();
    window.addEventListener('afterprint', done);
    if (!hasPrinted.current) {
      hasPrinted.current = true;
      window.print();
    }
    return () => window.removeEventListener('afterprint', done);
  }, []);

  return createPortal(
    <div data-print-sheet className="hidden print:block">
      <style>{PRINT_ONLY_LABELS}</style>
      {labels.map(({ item, quantity, detail }) => {
        const missing = missingDirections(item);
        return (
          <article
            key={item.id}
            aria-label={`Label for ${item.medication_name}`}
            className="mb-4 w-[90mm] max-w-full break-inside-avoid space-y-2 rounded-lg border p-4 text-sm"
          >
            <p className="flex flex-wrap justify-between gap-x-4 border-b pb-2">
              <span className="font-semibold">{hospital?.name}</span>
              {hospital?.phone && <span>{formatPhone(hospital.phone)}</span>}
            </p>
            <p>
              <span className="font-semibold">
                {patient ? `${patient.first_name} ${patient.last_name}` : 'Patient not recorded'}
              </span>
              {patient?.mrn && `, ${patient.mrn}`}
            </p>
            <h2 className="text-base font-semibold">{item.medication_name}</h2>
            <p className="text-base">
              {missing
                ? 'Ask the pharmacist how to take this medicine before you leave.'
                : plainDirections(item)}
            </p>
            <p>
              {[
                quantity !== null && `Quantity ${quantity}`,
                detail,
                format(new Date(), 'd MMM yyyy'),
                prescriber?.last_name && `Dr. ${prescriber.last_name}`,
              ]
                .filter(Boolean)
                .join(', ')}
            </p>
            <p>Keep out of the reach of children.</p>
          </article>
        );
      })}
    </div>,
    document.body
  );
}
