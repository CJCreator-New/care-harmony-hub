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
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { DataError } from '@/components/common/DataStatus';
import { Search } from 'lucide-react';
import { usePatients } from '@/lib/hooks/patients';
import { toast } from 'sonner';

const MAX_MATCHES = 8;

export interface InitiateDischargeModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onInitiate: (data: {
    patientId: string;
    consultationId?: string;
    isAMA: boolean;
    metadata: Record<string, unknown>;
  }) => Promise<void>;
  isLoading?: boolean;
}

export function InitiateDischargeModal({
  open,
  onOpenChange,
  onInitiate,
  isLoading = false,
}: InitiateDischargeModalProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [consultationId, setConsultationId] = useState('');
  const [dischargeDiagnosis, setDischargeDiagnosis] = useState('');
  const [dischargeDisposition, setDischargeDisposition] = useState('home');
  const [conditionAtDischarge, setConditionAtDischarge] = useState('stable');
  const [followUpDate, setFollowUpDate] = useState('');
  const [followUpDoctor, setFollowUpDoctor] = useState('');
  const [clinicalSummary, setClinicalSummary] = useState('');

  // Against Medical Advice (AMA) fields
  const [isAMA, setIsAMA] = useState(false);
  const [mentalCapacityVerified, setMentalCapacityVerified] = useState(false);
  const [informedRefusalNotes, setInformedRefusalNotes] = useState('');
  const [waiverSigned, setWaiverSigned] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const {
    data: patientsData,
    isLoading: isLoadingPatients,
    isError: isPatientsError,
    refetch: refetchPatients,
  } = usePatients();
  // usePatients returns a paginated result ({ patients, total, ... }), not an array.
  const patients = patientsData?.patients ?? [];

  // Reset form on open
  useEffect(() => {
    if (open) {
      setSearchTerm('');
      setSelectedPatientId('');
      setConsultationId('');
      setDischargeDiagnosis('');
      setDischargeDisposition('home');
      setConditionAtDischarge('stable');
      setFollowUpDate('');
      setFollowUpDoctor('');
      setClinicalSummary('');
      setIsAMA(false);
      setMentalCapacityVerified(false);
      setInformedRefusalNotes('');
      setWaiverSigned(false);
      setShowErrors(false);
    }
  }, [open]);

  // Filter patients by search term
  const filteredPatients = patients.filter((p) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    const fullName = `${p.first_name || ''} ${p.last_name || ''}`.toLowerCase();
    const mrn = (p.mrn || '').toLowerCase();
    return fullName.includes(term) || mrn.includes(term);
  });

  const selectedPatient = patients.find((p) => p.id === selectedPatientId);

  const diagnosisMissing = showErrors && !isAMA && !dischargeDiagnosis.trim();
  const refusalNotesMissing = showErrors && isAMA && informedRefusalNotes.trim().length < 10;

  const handleSubmit = async () => {
    setShowErrors(true);
    if (!selectedPatientId) {
      toast.error('Choose a patient to start the discharge.');
      return;
    }

    if (isAMA) {
      if (!mentalCapacityVerified) {
        toast.error(
          'AMA discharge requires clinician verification of patient decision-making capacity.'
        );
        return;
      }
      if (!waiverSigned) {
        toast.error('AMA discharge requires confirmation of signed Against Medical Advice waiver.');
        return;
      }
      if (informedRefusalNotes.trim().length < 10) {
        toast.error(
          'Document informed refusal counseling (risks explained: decompensation, death).'
        );
        return;
      }
    } else {
      if (!dischargeDiagnosis.trim()) {
        toast.error('Enter a primary discharge diagnosis.');
        return;
      }
    }

    const metadata: Record<string, unknown> = {
      clinicalSummary: {
        dischargeDiagnosis: dischargeDiagnosis.trim(),
        dischargeDisposition,
        conditionAtDischarge,
        followUpDate: followUpDate || null,
        followUpDoctor: followUpDoctor.trim() || null,
        clinicalNotes: clinicalSummary.trim(),
      },
      patientInfo: {
        name: selectedPatient ? `${selectedPatient.first_name} ${selectedPatient.last_name}` : null,
        mrn: selectedPatient?.mrn || null,
      },
      ...(isAMA
        ? {
            amaDischarge: {
              isAMA: true,
              mentalCapacityVerified,
              informedRefusalNotes: informedRefusalNotes.trim(),
              waiverSigned,
              executedAt: new Date().toISOString(),
            },
          }
        : {}),
    };

    await onInitiate({
      patientId: selectedPatientId,
      consultationId: consultationId.trim() || undefined,
      isAMA,
      metadata,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New discharge order</DialogTitle>
          <DialogDescription>
            Pharmacy and billing start work as soon as you submit. The nurse releases the patient
            last.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {selectedPatient ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted p-4">
              <p className="min-w-0 break-words">
                <span className="text-sm text-muted-foreground">Selected: </span>
                <strong className="text-lg font-semibold">
                  {selectedPatient.first_name} {selectedPatient.last_name}
                </strong>
                <span className="ml-3 whitespace-nowrap text-sm">
                  <span className="text-muted-foreground">MRN </span>
                  <span className="identifier">{selectedPatient.mrn || 'N/A'}</span>
                </span>
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedPatientId('')}
              >
                Change patient
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="discharge-patient-search">Patient *</Label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="discharge-patient-search"
                  type="search"
                  autoComplete="off"
                  placeholder="Search by name or MRN"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>
              {isPatientsError ? (
                <DataError resource="the patient list" onRetry={() => void refetchPatients()} />
              ) : isLoadingPatients ? (
                <Skeleton className="h-36 rounded-xl" role="status" aria-label="Loading patients" />
              ) : filteredPatients.length === 0 ? (
                <p className="py-3 text-sm text-muted-foreground">No matching patients found.</p>
              ) : (
                <>
                  <ul className="max-h-64 divide-y overflow-y-auto rounded-xl border">
                    {filteredPatients.slice(0, MAX_MATCHES).map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedPatientId(p.id)}
                          className="flex min-h-11 w-full flex-wrap items-center justify-between gap-x-4 px-4 py-2 text-left text-sm hover:bg-muted focus-visible:-outline-offset-2"
                        >
                          <span className="min-w-0 break-words font-medium">
                            {p.first_name} {p.last_name}
                          </span>
                          <span className="identifier text-muted-foreground">{p.mrn || 'N/A'}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {filteredPatients.length > MAX_MATCHES && (
                    <p className="text-sm text-muted-foreground">
                      Showing {MAX_MATCHES} of {filteredPatients.length}. Search to narrow the list.
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="discharge-diag">
              Primary discharge diagnosis (ICD-10){!isAMA && ' *'}
            </Label>
            <Input
              id="discharge-diag"
              value={dischargeDiagnosis}
              onChange={(e) => setDischargeDiagnosis(e.target.value)}
              placeholder="Acute heart failure, exacerbation (I50.21)"
              aria-required={!isAMA}
              aria-invalid={diagnosisMissing || undefined}
              aria-describedby={diagnosisMissing ? 'discharge-diag-error' : undefined}
            />
            {diagnosisMissing && (
              <p id="discharge-diag-error" className="text-sm text-destructive">
                Enter a primary discharge diagnosis.
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="discharge-disposition">Going to *</Label>
              <Select value={dischargeDisposition} onValueChange={setDischargeDisposition}>
                <SelectTrigger id="discharge-disposition">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="home">Home (self-care)</SelectItem>
                  <SelectItem value="home_health">Home with home health care</SelectItem>
                  <SelectItem value="skilled_nursing">Skilled nursing facility (SNF)</SelectItem>
                  <SelectItem value="rehabilitation">Inpatient rehabilitation</SelectItem>
                  <SelectItem value="transfer_hospital">Transfer to acute care hospital</SelectItem>
                  <SelectItem value="hospice">Hospice care</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="discharge-condition">Condition at discharge *</Label>
              <Select value={conditionAtDischarge} onValueChange={setConditionAtDischarge}>
                <SelectTrigger id="discharge-condition">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="stable">Stable / improved</SelectItem>
                  <SelectItem value="improved">Markedly improved</SelectItem>
                  <SelectItem value="guarded">Guarded / chronic baseline</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="followup-date">Follow-up date</Label>
              <Input
                id="followup-date"
                type="date"
                value={followUpDate}
                onChange={(e) => setFollowUpDate(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="followup-doctor">Follow-up clinic or doctor</Label>
              <Input
                id="followup-doctor"
                value={followUpDoctor}
                onChange={(e) => setFollowUpDoctor(e.target.value)}
                placeholder="Dr. Adams, Cardiology clinic"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="clinical-notes">Discharge summary and patient instructions</Label>
            <Textarea
              id="clinical-notes"
              value={clinicalSummary}
              onChange={(e) => setClinicalSummary(e.target.value)}
              rows={4}
              aria-describedby="clinical-notes-hint"
            />
            <p id="clinical-notes-hint" className="text-sm text-muted-foreground">
              Hospital course, resolved issues, activity restrictions, and red-flag symptoms for ER
              return.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="consultation-id">Consultation ID (optional)</Label>
            <Input
              id="consultation-id"
              value={consultationId}
              onChange={(e) => setConsultationId(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="identifier"
              aria-describedby="consultation-id-hint"
            />
            <p id="consultation-id-hint" className="text-sm text-muted-foreground">
              Links this order to an encounter.
            </p>
          </div>

          <div className="space-y-4 rounded-xl border border-destructive-border p-4">
            <label htmlFor="is-ama" className="flex cursor-pointer items-start gap-3">
              <Checkbox
                id="is-ama"
                checked={isAMA}
                onCheckedChange={(c) => setIsAMA(Boolean(c))}
                className="mt-0.5"
                aria-describedby="is-ama-hint"
              />
              <span className="text-sm">
                <span className="font-semibold text-destructive">
                  Discharge Against Medical Advice (AMA)
                </span>
                <span id="is-ama-hint" className="mt-0.5 block text-muted-foreground">
                  Bypasses regular sequential clearance when a mentally competent patient refuses
                  further hospitalization against clinical recommendation.
                </span>
              </span>
            </label>

            {isAMA && (
              <div className="space-y-4 border-t pt-4 text-sm">
                <label htmlFor="capacity-check" className="flex cursor-pointer items-start gap-3">
                  <Checkbox
                    id="capacity-check"
                    checked={mentalCapacityVerified}
                    onCheckedChange={(c) => setMentalCapacityVerified(Boolean(c))}
                    className="mt-0.5"
                    aria-required="true"
                  />
                  <span>
                    I certify that patient demonstrates decision-making capacity (alert, oriented
                    x4, sober, non-psychotic).
                    {showErrors && !mentalCapacityVerified && (
                      <span className="block font-medium text-destructive">
                        Required for an AMA discharge.
                      </span>
                    )}
                  </span>
                </label>

                <label htmlFor="waiver-check" className="flex cursor-pointer items-start gap-3">
                  <Checkbox
                    id="waiver-check"
                    checked={waiverSigned}
                    onCheckedChange={(c) => setWaiverSigned(Boolean(c))}
                    className="mt-0.5"
                    aria-required="true"
                  />
                  <span>
                    Signed AMA Refusal & Liability Waiver obtained (or witnessed verbal refusal
                    documented).
                    {showErrors && !waiverSigned && (
                      <span className="block font-medium text-destructive">
                        Required for an AMA discharge.
                      </span>
                    )}
                  </span>
                </label>

                <div className="space-y-2">
                  <Label htmlFor="ama-notes">Informed refusal and risk counseling *</Label>
                  <Textarea
                    id="ama-notes"
                    value={informedRefusalNotes}
                    onChange={(e) => setInformedRefusalNotes(e.target.value)}
                    rows={3}
                    aria-required="true"
                    aria-invalid={refusalNotesMissing || undefined}
                    aria-describedby="ama-notes-hint"
                  />
                  <p id="ama-notes-hint" className="text-muted-foreground">
                    <span
                      className={refusalNotesMissing ? 'font-medium text-destructive' : undefined}
                    >
                      At least 10 characters.
                    </span>{' '}
                    Document specific risks explained to patient (e.g. permanent organ damage,
                    sudden cardiac death) and patient's stated reason for leaving.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isLoading}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={isAMA ? 'destructive' : 'default'}
            onClick={handleSubmit}
            loading={isLoading}
            disabled={!selectedPatientId}
          >
            {isAMA ? 'Discharge against medical advice' : 'Start discharge'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
