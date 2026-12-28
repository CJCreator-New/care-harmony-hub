import { useState } from 'react';
import { IndianRupee } from 'lucide-react';

import { ChosenPatient } from '@/components/billing/ChosenPatient';
import { PatientBill } from '@/components/billing/PatientBill';
import { PatientSearch } from '@/components/patients/PatientSearch';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import type { Patient } from '@/lib/hooks/patients';

/** Takes a payment from any patient without leaving the front desk. */
export function QuickPaymentWidget() {
  const [open, setOpen] = useState(false);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [term, setTerm] = useState('');

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) return;
    setPatient(null);
    setTerm('');
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" className="w-full justify-start">
          <IndianRupee />
          Take a payment
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Take a payment</DialogTitle>
          <DialogDescription>
            {patient ? 'Choose the invoice they pay.' : 'Find the patient first.'}
          </DialogDescription>
        </DialogHeader>
        {patient ? (
          <>
            <ChosenPatient patient={patient} onChange={() => setPatient(null)} />
            <PatientBill patient={patient} />
          </>
        ) : (
          <PatientSearch term={term} onTermChange={setTerm} onChoose={setPatient} />
        )}
      </DialogContent>
    </Dialog>
  );
}
