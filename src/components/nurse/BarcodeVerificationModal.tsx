import { useState, useEffect } from 'react';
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
import { Alert, AlertDescription } from '@/components/ui/alert';
import { CircleCheck, OctagonAlert } from 'lucide-react';
import { format, isValid, parseISO } from 'date-fns';
import { toast } from 'sonner';

export interface BarcodeVerificationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: any;
  onVerified: () => void;
}

export function BarcodeVerificationModal({
  open,
  onOpenChange,
  patient,
  onVerified,
}: BarcodeVerificationModalProps) {
  const [scannedInput, setScannedInput] = useState('');
  const [hasScanned, setHasScanned] = useState(false);

  useEffect(() => {
    if (open) {
      setScannedInput('');
      setHasScanned(false);
    }
  }, [open]);

  if (!patient) return null;

  const expectedBarcode = patient.mrn || `PAT-${patient.id.slice(0, 6).toUpperCase()}`;

  const isMatched =
    hasScanned &&
    (scannedInput.trim().toUpperCase() === expectedBarcode.toUpperCase() ||
      scannedInput.trim().toUpperCase() === patient.mrn?.toUpperCase() ||
      scannedInput.trim().toLowerCase() === patient.id.toLowerCase());

  const isMismatch = hasScanned && !isMatched;
  // `parseISO` keeps a date-only value on its own day in every time zone.
  const dateOfBirth = patient.date_of_birth ? parseISO(patient.date_of_birth) : null;

  const handleSimulateScan = () => {
    setScannedInput(expectedBarcode);
    setHasScanned(true);
    toast.success('Patient wristband barcode scanned');
  };

  const handleManualVerify = () => {
    if (!scannedInput.trim()) {
      toast.error('Scan or enter the patient wristband barcode.');
      return;
    }
    setHasScanned(true);
  };

  const handleConfirm = () => {
    if (!isMatched) {
      toast.error('Cannot proceed: Patient identity verification failed.');
      return;
    }
    onVerified();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Scan the patient's wristband</DialogTitle>
          <DialogDescription>
            Confirms the right patient with two identifiers before you open the medication.
          </DialogDescription>
        </DialogHeader>

        <dl className="flex flex-wrap gap-x-6 gap-y-1 rounded-xl bg-muted p-4 text-sm">
          <div className="mb-1 basis-full">
            <dt className="sr-only">Patient</dt>
            <dd className="break-words text-xl font-semibold">
              {patient.first_name} {patient.last_name}
            </dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-muted-foreground">MRN</dt>
            <dd className="identifier">{patient.mrn || 'N/A'}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-muted-foreground">Date of birth</dt>
            <dd>
              {dateOfBirth && isValid(dateOfBirth) ? format(dateOfBirth, 'd MMM yyyy') : 'N/A'}
            </dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-muted-foreground">Gender</dt>
            <dd className="capitalize">{patient.gender || 'N/A'}</dd>
          </div>
        </dl>

        <div className="space-y-2">
          <Label htmlFor="barcode-input">Wristband barcode or MRN *</Label>
          <div className="flex gap-2">
            {/* Focused on touch screens too: a scanner types into the focused field. */}
            <Input
              id="barcode-input"
              data-autofocus="true"
              value={scannedInput}
              onChange={(e) => {
                setScannedInput(e.target.value);
                setHasScanned(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  handleManualVerify();
                }
              }}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              aria-invalid={isMismatch || undefined}
              className="identifier h-12 text-base touch:h-12"
            />
            <Button
              type="button"
              variant="outline"
              onClick={handleManualVerify}
              className="h-12 touch:h-12"
            >
              Check
            </Button>
          </div>
          <Button
            type="button"
            variant="link"
            onClick={handleSimulateScan}
            className="h-auto px-0 py-1"
          >
            Simulate scanner scan
          </Button>
        </div>

        {isMatched && (
          <Alert variant="success">
            <CircleCheck />
            <AlertDescription className="mb-0.5 font-semibold">
              POSITIVE PATIENT IDENTIFICATION CONFIRMED
            </AlertDescription>
            <AlertDescription>
              Wristband barcode matches patient chart record. Right patient verified.
            </AlertDescription>
          </Alert>
        )}

        {isMismatch && (
          <Alert variant="destructive" className="border-2 border-destructive text-base">
            <OctagonAlert />
            <AlertDescription className="mb-0.5 text-base font-semibold">
              BARCODE MISMATCH — WRONG PATIENT ALERT
            </AlertDescription>
            <AlertDescription className="text-base">
              Scanned code does NOT match the active chart. Do not administer medication to this
              patient!
            </AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={handleConfirm} disabled={!isMatched}>
            Continue to the 5 Rights
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
