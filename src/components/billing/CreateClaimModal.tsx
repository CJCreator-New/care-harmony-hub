/**
 * CreateClaimModal.tsx
 * Insurance Claim Creation & Pre-Authorization Verification Modal
 *
 * Implements:
 * - Patient and invoice linkage
 * - Pre-auth mandatory checks for high-cost (> ₹25,000) or govt schemes (PMJAY/CGHS/ESIC)
 * - ICD-10 diagnostic code format validation with catalog suggestions
 * - Real-time copay / payer adjudication estimates
 */

import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle } from 'lucide-react';
import { DataError } from '@/components/common/DataStatus';
import { MoneyLines } from '@/components/billing/MoneySummary';
import { PatientCombobox } from '@/components/patients/PatientCombobox';
import { usePatients } from '@/lib/hooks/patients';
import { useInvoices, Invoice } from '@/hooks/useBilling';
import { useInsuranceClaims } from '@/hooks/useInsuranceClaims';
import {
  isValidIcd10Code,
  isPreAuthRequired,
  isValidPreAuthNumber,
  COMMON_ICD10_CODES,
} from '@/lib/clinical/billingCycleRules';
import { formatCurrency } from '@/lib/format';
import { toast } from 'sonner';

interface CreateClaimModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preselectedInvoice?: Invoice | null;
}

const POPULAR_INSURANCE_PROVIDERS = [
  'PMJAY (Ayushman Bharat)',
  'CGHS / Central Govt Health Scheme',
  'ESIC (Employees State Insurance)',
  'Star Health & Allied Insurance',
  'HDFC ERGO General Insurance',
  'ICICI Lombard General Insurance',
  'Care Health Insurance',
  'Max Bupa (Niva Bupa) Health Insurance',
  'Other TPA / Private Insurer',
];

export function CreateClaimModal({
  open,
  onOpenChange,
  preselectedInvoice,
}: CreateClaimModalProps) {
  const patients = usePatients();
  const { data: invoices, isError: invoicesError, refetch: refetchInvoices } = useInvoices();
  const { createClaim } = useInsuranceClaims();

  const [patientId, setPatientId] = useState<string>('');
  const [invoiceId, setInvoiceId] = useState<string>('');
  const [provider, setProvider] = useState<string>('Star Health & Allied Insurance');
  const [policyNumber, setPolicyNumber] = useState<string>('');
  const [groupNumber, setGroupNumber] = useState<string>('');
  const [diagnosisCode, setDiagnosisCode] = useState<string>('I10');
  const [procedureCode, setProcedureCode] = useState<string>('99213');
  const [claimAmount, setClaimAmount] = useState<string>('');
  const [preAuthNumber, setPreAuthNumber] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Handle preselected invoice
  useEffect(() => {
    if (preselectedInvoice) {
      setPatientId(preselectedInvoice.patient_id);
      setInvoiceId(preselectedInvoice.id);
      setClaimAmount(preselectedInvoice.total.toString());
    }
  }, [preselectedInvoice]);

  // When patient is selected, filter their invoices
  const patientInvoices = invoices?.filter((inv) => inv.patient_id === patientId) || [];

  const handleInvoiceChange = (selectedInvId: string) => {
    setInvoiceId(selectedInvId);
    const selectedInv = invoices?.find((i) => i.id === selectedInvId);
    if (selectedInv) {
      setClaimAmount(selectedInv.total.toString());
    }
  };

  const parsedAmount = parseFloat(claimAmount) || 0;
  const preAuthNeeded = isPreAuthRequired(provider, parsedAmount);
  const preAuthValid = isValidPreAuthNumber(preAuthNumber);
  const icd10Valid = isValidIcd10Code(diagnosisCode);

  // Estimated coverage preview
  const estimatedCoverage = parsedAmount * 0.8;
  const estimatedPatientCopay = parsedAmount * 0.2;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!patientId) {
      toast.error('Choose a patient.');
      return;
    }
    if (parsedAmount <= 0) {
      toast.error('Enter a claim amount above ₹0.');
      return;
    }
    if (!icd10Valid) {
      toast.error('Invalid ICD-10 code. Example valid formats: I10, E11.9, J18.9.');
      return;
    }
    if (preAuthNeeded && !preAuthValid) {
      toast.error(
        'A valid Pre-Authorization Number (min 6 alphanumeric characters) is required for this claim.'
      );
      return;
    }

    createClaim.mutate(
      {
        patient_id: patientId,
        invoice_id: invoiceId || undefined,
        insurance_provider: provider,
        policy_number: policyNumber || undefined,
        group_number: groupNumber || undefined,
        claim_amount: parsedAmount,
        diagnosis_codes: [diagnosisCode.toUpperCase().trim()],
        procedure_codes: procedureCode ? [procedureCode.trim()] : undefined,
        notes:
          [notes, preAuthNumber ? `Pre-Auth Ref: ${preAuthNumber.trim().toUpperCase()}` : '']
            .filter(Boolean)
            .join(' | ') || undefined,
      },
      {
        onSuccess: () => {
          onOpenChange(false);
          setPolicyNumber('');
          setGroupNumber('');
          setPreAuthNumber('');
          setNotes('');
        },
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Create an insurance claim</DialogTitle>
          <DialogDescription>
            This saves the claim here. It does not send it to the insurer.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="claim-patient">Patient</Label>
              <PatientCombobox
                id="claim-patient"
                aria-required
                patients={patients}
                value={patientId}
                onValueChange={setPatientId}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="claim-invoice">Invoice (optional)</Label>
              <Select
                value={invoiceId}
                onValueChange={handleInvoiceChange}
                disabled={patientInvoices.length === 0}
              >
                <SelectTrigger id="claim-invoice">
                  <SelectValue
                    placeholder={
                      !patientId
                        ? 'Choose the patient first'
                        : patientInvoices.length > 0
                          ? 'Choose an invoice'
                          : 'No invoices for this patient'
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {patientInvoices.map((inv) => (
                    <SelectItem key={inv.id} value={inv.id}>
                      {inv.invoice_number}, {formatCurrency(inv.total)} ({inv.status})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {invoicesError && (
                <DataError resource="invoices" onRetry={() => void refetchInvoices()} />
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="claim-provider">Insurer or scheme</Label>
            <Select value={provider} onValueChange={setProvider}>
              <SelectTrigger id="claim-provider">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {POPULAR_INSURANCE_PROVIDERS.map((p) => (
                  <SelectItem key={p} value={p}>
                    {p}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="policy-num">Policy number</Label>
              <Input
                id="policy-num"
                className="identifier"
                autoComplete="off"
                value={policyNumber}
                onChange={(e) => setPolicyNumber(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="group-num">Group or card number</Label>
              <Input
                id="group-num"
                className="identifier"
                autoComplete="off"
                value={groupNumber}
                onChange={(e) => setGroupNumber(e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="icd-code">Diagnosis code (ICD-10)</Label>
              <Input
                id="icd-code"
                className="identifier"
                autoComplete="off"
                value={diagnosisCode}
                onChange={(e) => setDiagnosisCode(e.target.value)}
                aria-invalid={!icd10Valid}
                aria-describedby="icd-code-help"
                required
              />
              <p
                id="icd-code-help"
                className={
                  icd10Valid ? 'text-xs text-muted-foreground' : 'text-sm text-destructive'
                }
              >
                {icd10Valid
                  ? (COMMON_ICD10_CODES.find(
                      (icd) => icd.code === diagnosisCode.trim().toUpperCase()
                    )?.description ?? 'The format is right. Check that the code is the right one.')
                  : 'Use a code such as I10, E11.9 or J18.9.'}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="proc-code">Procedure code (CPT)</Label>
              <Input
                id="proc-code"
                className="identifier"
                autoComplete="off"
                value={procedureCode}
                onChange={(e) => setProcedureCode(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Common diagnoses</p>
            <div className="flex flex-wrap gap-2">
              {COMMON_ICD10_CODES.slice(0, 5).map((icd) => (
                <Button
                  key={icd.code}
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-auto min-h-8 max-w-full whitespace-normal py-1 text-left font-normal"
                  onClick={() => setDiagnosisCode(icd.code)}
                >
                  <span className="identifier">{icd.code}</span> {icd.description}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="claim-amt">Claim amount (₹)</Label>
            <Input
              id="claim-amt"
              type="number"
              inputMode="decimal"
              step="1"
              min="1"
              className="tabular-nums sm:max-w-60"
              value={claimAmount}
              onChange={(e) => setClaimAmount(e.target.value)}
              required
            />
          </div>

          {preAuthNeeded && (
            <Alert variant={preAuthValid ? 'info' : 'warning'}>
              <AlertCircle />
              <AlertTitle>Mandatory pre-authorization required</AlertTitle>
              <AlertDescription className="space-y-3">
                <p>
                  High-value claims (≥ ₹25,000) or Government Payer Schemes (PMJAY/CGHS/ESIC)
                  require an approved pre-auth reference before submission.
                </p>
                <div className="space-y-2">
                  <Label htmlFor="pre-auth">Pre-authorization reference</Label>
                  <Input
                    id="pre-auth"
                    className="identifier"
                    autoComplete="off"
                    value={preAuthNumber}
                    onChange={(e) => setPreAuthNumber(e.target.value)}
                    aria-invalid={!preAuthValid && preAuthNumber.length > 0}
                    aria-describedby="pre-auth-help"
                    required
                  />
                  <p
                    id="pre-auth-help"
                    className={
                      !preAuthValid && preAuthNumber.length > 0 ? 'text-destructive' : undefined
                    }
                  >
                    At least 6 letters or digits.
                  </p>
                </div>
              </AlertDescription>
            </Alert>
          )}

          {parsedAmount > 0 && (
            <div aria-live="polite" className="rounded-xl bg-muted px-4 py-3">
              <MoneyLines
                lines={[
                  { label: 'Estimate: insurer pays 80%', value: estimatedCoverage },
                  { label: 'Estimate: patient pays 20%', value: estimatedPatientCopay },
                  { label: 'Claim total', value: parsedAmount, isTotal: true },
                ]}
              />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="claim-notes">Notes (optional)</Label>
            <Textarea
              id="claim-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={createClaim.isPending}
              disabled={
                createClaim.isPending ||
                !icd10Valid ||
                (preAuthNeeded && !preAuthValid) ||
                parsedAmount <= 0
              }
            >
              Create claim
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
