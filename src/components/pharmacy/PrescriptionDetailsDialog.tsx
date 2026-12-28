import { useState } from 'react';
import { format } from 'date-fns';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { plainDirections } from '@/lib/clinical/plainDirections';
import type { Prescription } from '@/lib/hooks/pharmacy';
import { itemProgress } from '@/modules/prescription-dispensing';

import { labelsOf } from './medicineLabel';
import { MedicineLabels } from './MedicineLabels';
import { PrescriptionNotes } from './PrescriptionNotes';
import { PrescriptionStatusBadge } from './PrescriptionStatusBadge';

/** Read only. What was prescribed, what was given and what was said about it. */
export function PrescriptionDetailsDialog({
  prescription,
  onClose,
}: {
  prescription: Prescription;
  onClose: () => void;
}) {
  const { patient, prescriber, items } = prescription;
  const [isPrinting, setIsPrinting] = useState(false);
  const progress = itemProgress(prescription);
  const labels = prescription.dispensed_at ? labelsOf(prescription) : [];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Prescription details</DialogTitle>
          <DialogDescription>
            {patient
              ? `${patient.first_name} ${patient.last_name}, ${patient.mrn}`
              : 'Patient not recorded'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <PrescriptionStatusBadge status={prescription.status} />
            <p className="text-muted-foreground">
              Prescribed {format(new Date(prescription.created_at), 'd MMM yyyy, HH:mm')}
              {prescriber && ` by Dr. ${prescriber.first_name} ${prescriber.last_name}`}
              {prescription.dispensed_at &&
                `. Dispensed ${format(new Date(prescription.dispensed_at), 'd MMM yyyy, HH:mm')}`}
            </p>
          </div>
          <ul aria-label="Medicines" className="divide-y border-y">
            {items.map((item) => {
              const { given = null, detail } = progress.get(item.id) ?? {};
              return (
                <li key={item.id} className="py-3 [&>p]:break-words">
                  <p className="font-medium">{item.medication_name}</p>
                  <p>{plainDirections(item)}</p>
                  <p className="text-muted-foreground">
                    {item.quantity == null ? 'No quantity written' : `${item.quantity} prescribed`}
                    {given === null ? ', number given not recorded' : `, ${given} given`}
                    {detail && ` (${detail})`}
                  </p>
                </li>
              );
            })}
          </ul>
          <PrescriptionNotes notes={prescription.notes} />
        </div>
        <DialogFooter>
          {labels.length > 0 && (
            <Button variant="outline" onClick={() => setIsPrinting(true)}>
              Print labels
            </Button>
          )}
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
        {isPrinting && (
          <MedicineLabels
            prescription={prescription}
            labels={labels}
            onClose={() => setIsPrinting(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
