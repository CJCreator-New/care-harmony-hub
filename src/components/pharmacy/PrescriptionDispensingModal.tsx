import { useState, useMemo, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { OctagonAlert, ShieldAlert } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { useMedications } from '@/lib/hooks/pharmacy';

const CONTROLLED_KEYWORDS = [
  'morphine',
  'fentanyl',
  'oxycodone',
  'codeine',
  'tramadol',
  'lorazepam',
  'diazepam',
  'midazolam',
  'alprazolam',
  'clonazepam',
  'methadone',
  'hydromorphone',
  'ketamine',
  'propofol',
  'buprenorphine',
  'pethidine',
  'meperidine',
  'insulin',
  'heparin',
  'potassium chloride',
  'warfarin',
];

const dispenseSchema = z.object({
  batchNumber: z.string().min(1, 'Batch number is required'),
  notes: z.string().optional(),
});

export interface PrescriptionDispensingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prescription: {
    id: string;
    patient_name: string;
    patient_mrn: string;
    doctor_name: string;
    items: Array<{
      id?: string;
      medication_name: string;
      dosage: string;
      frequency: string;
      duration: string;
      quantity: number;
      instructions: string;
    }>;
    created_at: string;
    /** Allergy and interaction findings saved with the prescription. */
    safety_findings?: Array<{
      title?: string;
      detail?: string;
      override?: { reason?: string };
    }>;
  } | null;
  onDispense: (data: {
    batchNumber: string;
    patientVerified: boolean;
    safetyChecksComplete: boolean;
    /** Audit reason captured by the confirmation dialog before dispensing. */
    reason: string;
    notes: string;
    items: Array<{
      itemId?: string;
      medicationName: string;
      prescribedQuantity: number;
      dispensedQuantity: number;
      batchNumber?: string;
    }>;
    witness?: {
      witnessName: string;
      witnessRole: string;
      photoIdVerified: boolean;
    };
  }) => void;
  isLoading?: boolean;
}

export function PrescriptionDispensingModal({
  open,
  onOpenChange,
  prescription,
  onDispense,
  isLoading = false,
}: PrescriptionDispensingModalProps) {
  const { data: inventoryMedications } = useMedications();
  const [patientVerified, setPatientVerified] = useState(false);
  const [safetyChecksComplete, setSafetyChecksComplete] = useState(false);

  // Controlled substance dual-witness states (A4)
  const [witnessName, setWitnessName] = useState('');
  const [dispenseConfirmOpen, setDispenseConfirmOpen] = useState(false);
  const [pendingDispense, setPendingDispense] = useState<{
    batchNumber: string;
    notes?: string;
  } | null>(null);
  const [witnessRole, setWitnessRole] = useState('Pharmacist');
  const [witnessVerified, setWitnessVerified] = useState(false);
  const [photoIdVerified, setPhotoIdVerified] = useState(false);

  // Partial dispensing allocations: item index -> dispensed quantity (A3)
  const [itemQuantities, setItemQuantities] = useState<Record<number, number>>({});

  const form = useForm<z.infer<typeof dispenseSchema>>({
    resolver: zodResolver(dispenseSchema),
    defaultValues: { batchNumber: '', notes: '' },
  });

  // Initialize item quantities and auto-populate batch from inventory
  useEffect(() => {
    if (prescription?.items) {
      const initialQtys: Record<number, number> = {};
      let suggestedBatch = '';

      prescription.items.forEach((item, idx) => {
        initialQtys[idx] = item.quantity;
        const match = inventoryMedications?.find(
          (m) =>
            m.name.toLowerCase().trim() === item.medication_name.toLowerCase().trim() ||
            (m.generic_name &&
              m.generic_name.toLowerCase().trim() === item.medication_name.toLowerCase().trim())
        );
        if (match?.batch_number && !suggestedBatch) {
          suggestedBatch = match.batch_number;
        }
      });

      setItemQuantities(initialQtys);
      if (suggestedBatch) {
        form.setValue('batchNumber', suggestedBatch);
      }
    }
  }, [prescription, inventoryMedications, form]);

  // Detect controlled or high-alert substances in the prescription (A4)
  const isControlledPrescription = useMemo(() => {
    if (!prescription?.items) return false;
    return prescription.items.some((item) => {
      const lower = item.medication_name.toLowerCase();
      return CONTROLLED_KEYWORDS.some((kw) => lower.includes(kw));
    });
  }, [prescription?.items]);

  // Calculate stock status and backorders for each item (A1 & A3)
  const itemStockStatus = useMemo(() => {
    if (!prescription?.items) return [];

    return prescription.items.map((item, idx) => {
      const match = inventoryMedications?.find(
        (m) =>
          m.name.toLowerCase().trim() === item.medication_name.toLowerCase().trim() ||
          (m.generic_name &&
            m.generic_name.toLowerCase().trim() === item.medication_name.toLowerCase().trim())
      );

      const availableStock = match ? match.current_stock : 999;
      const isExpired = match?.expiry_date ? new Date(match.expiry_date) < new Date() : false;
      const dispensedQty = itemQuantities[idx] ?? item.quantity;
      const backorderQty = Math.max(0, item.quantity - dispensedQty);

      return {
        item,
        idx,
        match,
        availableStock,
        isExpired,
        dispensedQty,
        backorderQty,
        isInsufficient: availableStock < dispensedQty,
      };
    });
  }, [prescription?.items, inventoryMedications, itemQuantities]);

  const hasExpiredMedication = itemStockStatus.some((s) => s.isExpired && s.dispensedQty > 0);
  const hasInsufficientStock = itemStockStatus.some((s) => s.isInsufficient && s.dispensedQty > 0);
  const hasPartialDispense = itemStockStatus.some((s) => s.backorderQty > 0);

  // Witness verification validation (A4)
  const isWitnessValid =
    !isControlledPrescription ||
    (witnessVerified && photoIdVerified && witnessName.trim().length >= 2);

  const handleDispense = form.handleSubmit((data) => {
    if (!patientVerified) {
      toast.error('Verify patient identity before dispensing');
      return;
    }
    if (!safetyChecksComplete) {
      toast.error('Complete all safety checks before dispensing');
      return;
    }
    if (hasExpiredMedication) {
      toast.error('Cannot dispense expired medications. Replace the batch.');
      return;
    }
    if (hasInsufficientStock) {
      toast.error('Insufficient stock in inventory for selected quantities.');
      return;
    }
    if (isControlledPrescription && !isWitnessValid) {
      toast.error(
        'Secondary clinical witness verification and photo ID check are mandatory for controlled substances.'
      );
      return;
    }

    // Validated: ask for the audit reason before anything is dispensed.
    setPendingDispense({ batchNumber: data.batchNumber, notes: data.notes });
    setDispenseConfirmOpen(true);
  });

  const confirmDispense = (reason: string) => {
    if (!pendingDispense) return;
    const formattedItems = itemStockStatus.map((s) => ({
      itemId: s.item.id,
      medicationName: s.item.medication_name,
      prescribedQuantity: s.item.quantity,
      dispensedQuantity: s.dispensedQty,
      batchNumber: pendingDispense.batchNumber,
    }));

    onDispense({
      batchNumber: pendingDispense.batchNumber,
      patientVerified,
      safetyChecksComplete,
      reason,
      notes: (pendingDispense.notes ?? '').trim(),
      items: formattedItems,
      witness: isControlledPrescription
        ? {
            witnessName: witnessName.trim(),
            witnessRole,
            photoIdVerified,
          }
        : undefined,
    });

    setPendingDispense(null);
    form.reset();
    setPatientVerified(false);
    setSafetyChecksComplete(false);
    setWitnessVerified(false);
    setPhotoIdVerified(false);
    setWitnessName('');
    setDispenseConfirmOpen(false);
  };

  if (!prescription) return null;
  const safetyFindings = prescription.safety_findings ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Dispense prescription</DialogTitle>
          <DialogDescription>
            Check the patient, the quantities and the batch. Stock is deducted when you confirm.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={handleDispense} className="space-y-6 text-sm">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-lg border bg-muted px-4 py-3">
              <span className="font-semibold">{prescription.patient_name}</span>
              <span className="identifier">{prescription.patient_mrn || 'MRN not recorded'}</span>
              <span className="text-muted-foreground">
                Prescribed by {prescription.doctor_name}
              </span>
            </div>

            {safetyFindings.length > 0 && (
              <Alert variant="destructive">
                <OctagonAlert aria-hidden="true" />
                <AlertTitle>Allergy and interaction findings on this prescription</AlertTitle>
                <AlertDescription>
                  <ul className="space-y-2">
                    {safetyFindings.map((finding, index) => (
                      <li key={index}>
                        {typeof finding === 'string' ? (
                          finding
                        ) : (
                          <>
                            <span className="font-medium">{finding.title}</span>
                            {finding.detail && <span className="block">{finding.detail}</span>}
                            {finding.override?.reason && (
                              <span className="block text-muted-foreground">
                                Override recorded: {finding.override.reason}
                              </span>
                            )}
                          </>
                        )}
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            {/* Controlled Substance / High Alert Banner (A4) */}
            {isControlledPrescription && (
              <Alert variant="warning">
                <ShieldAlert aria-hidden="true" />
                <AlertTitle>
                  CONTROLLED SUBSTANCE (SCHEDULE II-IV) / HIGH-ALERT MEDICATION: MANDATORY WITNESS
                </AlertTitle>
                <AlertDescription>
                  Hospital Policy & DEA Compliance require patient photo identification and
                  dual-staff witness signoff before releasing this prescription.
                </AlertDescription>
              </Alert>
            )}

            {/* Stock allocation and partial quantities (A1 & A3) */}
            <section aria-labelledby="dispense-items">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 id="dispense-items" className="text-sm font-semibold">
                  Medications
                </h3>
                {hasPartialDispense && <Badge variant="warning">Partial dispense</Badge>}
              </div>

              <ul className="mt-2 divide-y border-y">
                {itemStockStatus.map((status) => {
                  const inputId = `qty-${status.idx}`;
                  return (
                    <li
                      key={`${status.item.medication_name}-${status.item.dosage}`}
                      className="space-y-3 py-3"
                    >
                      <div>
                        <p className="break-words font-medium">
                          {status.item.medication_name}{' '}
                          <span className="identifier font-normal">{status.item.dosage}</span>
                        </p>
                        <p className="text-muted-foreground">
                          {[status.item.frequency, status.item.duration, status.item.instructions]
                            .filter(Boolean)
                            .join(', ')}
                        </p>
                      </div>

                      {status.isExpired && (
                        <Alert variant="destructive">
                          <OctagonAlert aria-hidden="true" />
                          <AlertDescription className="font-semibold">
                            LOT EXPIRED ({status.match?.expiry_date})
                          </AlertDescription>
                        </Alert>
                      )}

                      <div className="flex flex-wrap items-end justify-between gap-3">
                        <p id={`${inputId}-stock`}>
                          Prescribed <strong>{status.item.quantity}</strong>
                          <span className="block">
                            {status.match ? (
                              <span
                                className={
                                  status.isInsufficient || status.availableStock < 5
                                    ? 'font-medium text-destructive'
                                    : undefined
                                }
                              >
                                {status.availableStock} in stock
                                {status.isInsufficient && ', not enough for this quantity'}
                              </span>
                            ) : (
                              <span className="font-medium text-warning">
                                Not found in inventory, stock not checked
                              </span>
                            )}
                          </span>
                          {status.backorderQty > 0 && (
                            <span className="block font-medium text-warning">
                              Backorder: {status.backorderQty}
                            </span>
                          )}
                        </p>
                        <div className="space-y-2">
                          <Label htmlFor={inputId}>
                            Quantity to dispense
                            <span className="sr-only"> of {status.item.medication_name}</span>
                          </Label>
                          <Input
                            id={inputId}
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={status.item.quantity}
                            value={status.dispensedQty}
                            aria-describedby={`${inputId}-stock`}
                            aria-invalid={status.isInsufficient}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10);
                              setItemQuantities((prev) => ({
                                ...prev,
                                [status.idx]: isNaN(val)
                                  ? 0
                                  : Math.min(status.item.quantity, Math.max(0, val)),
                              }));
                            }}
                            className="w-32 font-mono"
                          />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            <FormField
              control={form.control}
              name="batchNumber"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Lot / batch number *</FormLabel>
                  <FormControl>
                    <Input autoComplete="off" spellCheck={false} className="font-mono" {...field} />
                  </FormControl>
                  <FormDescription>
                    Filled in from inventory when the drug is found there. Check it against the
                    pack.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <fieldset className="space-y-3">
              <legend className="mb-3 text-sm font-semibold">
                Standard clinical checks (both required)
              </legend>
              <div className="flex items-start gap-3">
                <Checkbox
                  id="patientVerified"
                  checked={patientVerified}
                  onCheckedChange={(checked) => setPatientVerified(checked === true)}
                  className="mt-0.5"
                />
                <Label htmlFor="patientVerified" className="font-normal">
                  Patient identity verified against hospital wristband / MRN
                </Label>
              </div>
              <div className="flex items-start gap-3">
                <Checkbox
                  id="safetyChecks"
                  checked={safetyChecksComplete}
                  onCheckedChange={(checked) => setSafetyChecksComplete(checked === true)}
                  className="mt-0.5"
                />
                <Label htmlFor="safetyChecks" className="font-normal">
                  Drug packaging, expiration dates, and labeling instructions verified
                </Label>
              </div>
            </fieldset>

            {/* Dual-staff witness for controlled substances (A4) */}
            {isControlledPrescription && (
              <fieldset className="space-y-4 border-t pt-4">
                <legend className="float-left mb-4 w-full text-sm font-semibold">
                  Secondary Clinical Witness Signoff (Mandatory)
                </legend>
                <div className="clear-both grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="witness-name">Witness full name *</Label>
                    <Input
                      id="witness-name"
                      autoComplete="off"
                      value={witnessName}
                      onChange={(e) => setWitnessName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="witness-role">Witness clinical role *</Label>
                    <Select value={witnessRole} onValueChange={setWitnessRole}>
                      <SelectTrigger id="witness-role">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Pharmacist">Licensed Pharmacist</SelectItem>
                        <SelectItem value="Registered Nurse">Registered Nurse (RN)</SelectItem>
                        <SelectItem value="Attending Physician">Attending Physician</SelectItem>
                        <SelectItem value="Administrator">Clinical Administrator</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Checkbox
                    id="photoIdVerified"
                    checked={photoIdVerified}
                    onCheckedChange={(checked) => setPhotoIdVerified(checked === true)}
                    className="mt-0.5"
                  />
                  <Label htmlFor="photoIdVerified" className="font-normal">
                    Patient or designated representative presented valid government photo ID
                  </Label>
                </div>
                <div className="flex items-start gap-3">
                  <Checkbox
                    id="witnessVerified"
                    checked={witnessVerified}
                    onCheckedChange={(checked) => setWitnessVerified(checked === true)}
                    className="mt-0.5"
                  />
                  <Label htmlFor="witnessVerified" className="font-normal">
                    I, the secondary licensed witness, have verified the count, packaging, and
                    patient identity
                  </Label>
                </div>
              </fieldset>
            )}

            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Dispensing notes (optional)</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Packaging, patient counselling, backorder"
                      rows={2}
                      {...field}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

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
                type="submit"
                disabled={
                  !patientVerified ||
                  !safetyChecksComplete ||
                  hasExpiredMedication ||
                  hasInsufficientStock ||
                  (isControlledPrescription && !isWitnessValid)
                }
                loading={isLoading}
              >
                {hasPartialDispense ? 'Partial dispense' : 'Complete dispense'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
      <ConfirmDestructiveAction
        open={dispenseConfirmOpen}
        onOpenChange={setDispenseConfirmOpen}
        title="Dispense this prescription?"
        description={
          <p>
            Stock will be deducted and the prescription marked as{' '}
            {hasPartialDispense ? 'partially ' : ''}dispensed. This cannot be reversed from this
            screen. The reason is saved in the audit history.
          </p>
        }
        confirmLabel={hasPartialDispense ? 'Partially dispense' : 'Dispense and deduct stock'}
        reasonLabel="Dispensing reason (recorded in the audit log)"
        reasonPlaceholder="Verified against the signed prescription and patient wristband."
        isPending={isLoading}
        onConfirm={confirmDispense}
      />
    </Dialog>
  );
}
