import { useState, type ReactNode } from 'react';

import { ChosenPatient } from '@/components/billing/ChosenPatient';
import { DataError } from '@/components/common/DataStatus';
import { formatDay } from '@/components/patients/patientFormat';
import { PatientSearch } from '@/components/patients/PatientSearch';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { balanceOf, usePatientBalance, type Invoice } from '@/hooks/useBilling';
import { formatCurrency } from '@/lib/format';
import type { Patient } from '@/lib/hooks/patients';

interface ChooseInvoiceProps {
  onCancel: () => void;
  /** The rest of the form, once the patient and the unpaid invoice are known. */
  children: (invoice: Invoice, patient: Patient) => ReactNode;
}

/** The start of a claim and of a payment plan: whose bill, and which unpaid invoice. */
export function ChooseInvoice({ onCancel, children }: ChooseInvoiceProps) {
  const [term, setTerm] = useState('');
  const [patient, setPatient] = useState<Patient | null>(null);
  if (!patient) return <PatientSearch term={term} onTermChange={setTerm} onChoose={setPatient} />;
  return (
    <div className="grid min-w-0 gap-5">
      <ChosenPatient patient={patient} onChange={() => setPatient(null)} />
      <PatientInvoices key={patient.id} patient={patient} onCancel={onCancel}>
        {children}
      </PatientInvoices>
    </div>
  );
}

function PatientInvoices({
  patient,
  onCancel,
  children,
}: ChooseInvoiceProps & { patient: Patient }) {
  const { openInvoices, isError, refetch } = usePatientBalance(patient.id);
  const [chosen, setChosen] = useState<string>();
  if (isError)
    return <DataError resource="the invoices of this patient" onRetry={() => void refetch()} />;
  if (!openInvoices)
    return (
      <div role="status" aria-label="Loading invoices">
        <Skeleton className="h-16" />
      </div>
    );
  if (openInvoices.length === 0)
    return (
      <div className="space-y-4">
        <p className="text-sm">This patient has no unpaid invoice. Create one first.</p>
        <Button variant="outline" onClick={onCancel}>
          Close
        </Button>
      </div>
    );
  const invoice = openInvoices.find(({ id }) => id === (chosen ?? openInvoices[0].id));
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor="unpaid-invoice">Unpaid invoice</Label>
        <Select value={invoice?.id ?? ''} onValueChange={setChosen}>
          <SelectTrigger id="unpaid-invoice">
            <SelectValue placeholder="Choose an invoice" />
          </SelectTrigger>
          <SelectContent>
            {openInvoices.map((open) => (
              <SelectItem key={open.id} value={open.id}>
                {open.invoice_number}, {formatDay(open.created_at)},{' '}
                {formatCurrency(balanceOf(open))} due
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {invoice && children(invoice, patient)}
    </>
  );
}
