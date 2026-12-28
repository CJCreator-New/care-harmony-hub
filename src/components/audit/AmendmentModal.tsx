import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useRefreshAmendmentChain } from '@/hooks/useForensicQueries';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { sanitizeForLog } from '@/utils/sanitize';
import { type PrescriptionItem } from '@/lib/hooks/pharmacy';

/**
 * Phase 2B: Amendment Modal for Prescription Dosage Correction
 *
 * Doctor can correct prescription dosage via amendment RPC function.
 * Amendment creates new audit record, links to original via amends_audit_id.
 * No changes to existing prescription or API.
 */

export interface AmendmentModalProps {
  /** Whether modal is open */
  isOpen: boolean;
  /** Callback to close modal */
  onClose: () => void;
  /** Prescription ID being amended */
  prescriptionId: string;
  /** Prescription items (for current dosages) */
  items?: PrescriptionItem[];
  /** Patient name (for confirmation) */
  patientName?: string;
  /** Callback after successful amendment */
  onAmendmentSuccess?: (amendmentId: string) => void;
}

interface AmendmentFormData {
  itemIndex: number; // Which item in prescription.items
  originalDosage: string;
  correctedDosage: string;
  correctedQuantity?: number;
  originalQuantity?: number;
  changeReason: string; // e.g., "Dosage reduction"
  amendmentJustification: string; // e.g., "Patient has Stage 2 CKD; reduced per renal function guidelines"
}

const CHANGE_REASONS = [
  'Drug interaction detected',
  'Renal function adjustment',
  'Hepatic function adjustment',
  'Adverse reaction',
  'Clinical deterioration',
  'Clinical improvement',
  'Patient tolerance issue',
  'Dosage calculation error',
  'Insurance restriction',
  'Other',
];

export function AmendmentModal({
  isOpen,
  onClose,
  prescriptionId,
  items = [],
  patientName = 'Patient',
  onAmendmentSuccess,
}: AmendmentModalProps) {
  const { profile, session } = useAuth();
  const { refreshPrescriptionChain } = useRefreshAmendmentChain();

  // Form state
  const [formData, setFormData] = useState<AmendmentFormData>({
    itemIndex: 0,
    originalDosage: items[0]?.dosage || '',
    correctedDosage: '',
    originalQuantity: items[0]?.quantity || undefined,
    correctedQuantity: undefined,
    changeReason: '',
    amendmentJustification: '',
  });

  const [selectedItemIndex, setSelectedItemIndex] = useState(0);

  // Amendment mutation
  const amendmentMutation = useMutation({
    mutationFn: async () => {
      if (!profile?.hospital_id || !session?.user?.id) {
        throw new Error('Authentication required');
      }

      if (!formData.correctedDosage.trim()) {
        throw new Error('Corrected dosage is required');
      }

      if (!formData.changeReason.trim()) {
        throw new Error('Change reason is required');
      }

      if (!formData.amendmentJustification.trim()) {
        throw new Error('Amendment justification is required');
      }

      const currentItem = items[selectedItemIndex];
      if (!currentItem) {
        throw new Error('Invalid prescription item selected');
      }

      // Call amend_prescription_dosage RPC function
      const { data, error } = await supabase.rpc('amend_prescription_dosage', {
        p_prescription_id: prescriptionId,
        p_item_id: currentItem.id,
        p_old_dosage: formData.originalDosage,
        p_new_dosage: formData.correctedDosage,
        p_old_quantity: formData.originalQuantity || null,
        p_new_quantity: formData.correctedQuantity || null,
        p_amendment_reason: formData.changeReason,
        p_amendment_justification: formData.amendmentJustification,
        p_amending_doctor_id: session.user.id,
      });

      if (error) {
        console.error('Amendment RPC failed:', sanitizeForLog(error.message));
        throw new Error(error.message || 'Amendment failed');
      }

      return data;
    },

    onSuccess: (data) => {
      toast.success('Amendment submitted', {
        description: `Amendment ID: ${data || prescriptionId}`,
      });

      // Refresh amendment chain to show new entry
      refreshPrescriptionChain(prescriptionId);

      // Callback
      if (onAmendmentSuccess) {
        onAmendmentSuccess(data);
      }

      // Reset form and close
      setFormData({
        itemIndex: 0,
        originalDosage: items[0]?.dosage || '',
        correctedDosage: '',
        originalQuantity: items[0]?.quantity || undefined,
        correctedQuantity: undefined,
        changeReason: '',
        amendmentJustification: '',
      });
      onClose();
    },

    onError: (error: Error) => {
      toast.error('Amendment failed', {
        description: error.message,
      });
    },
  });

  const handleItemChange = (index: string) => {
    const idx = parseInt(index, 10);
    setSelectedItemIndex(idx);
    const item = items[idx];
    setFormData((prev) => ({
      ...prev,
      itemIndex: idx,
      originalDosage: item?.dosage || '',
      originalQuantity: item?.quantity || undefined,
      correctedDosage: '',
      correctedQuantity: undefined,
    }));
  };

  const handleInputChange = (
    field: keyof AmendmentFormData,
    value: string | number | undefined
  ) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const currentItem = items[selectedItemIndex];

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Amend prescription dosage</DialogTitle>
          <DialogDescription>Patient: {patientName}</DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <Alert variant="warning">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>
              Amendment creates immutable audit record linked to original prescription. Original
              prescription is not modified.
            </AlertDescription>
          </Alert>

          <div className="space-y-1.5">
            <Label htmlFor="item-select">Medicine</Label>
            <Select value={selectedItemIndex.toString()} onValueChange={handleItemChange}>
              <SelectTrigger id="item-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {items.map((item, idx) => (
                  <SelectItem key={item.id} value={idx.toString()}>
                    {item.medication_name} ({item.dosage}, {item.frequency})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-sm">
              Current dosage <strong>{currentItem?.dosage || 'not recorded'}</strong>, quantity{' '}
              <strong>
                {currentItem?.quantity ? `${currentItem.quantity} units` : 'not recorded'}
              </strong>
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="corrected-dosage">Corrected dosage</Label>
              <Input
                id="corrected-dosage"
                placeholder="e.g., 250mg BID"
                value={formData.correctedDosage}
                onChange={(e) => handleInputChange('correctedDosage', e.target.value)}
                aria-required="true"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="corrected-quantity">Corrected quantity (optional)</Label>
              <Input
                id="corrected-quantity"
                type="number"
                inputMode="numeric"
                placeholder="e.g., 28"
                value={formData.correctedQuantity || ''}
                onChange={(e) =>
                  handleInputChange(
                    'correctedQuantity',
                    e.target.value ? parseInt(e.target.value, 10) : undefined
                  )
                }
                aria-describedby="corrected-quantity-help"
              />
              <p id="corrected-quantity-help" className="text-xs text-muted-foreground">
                Leave blank if quantity unchanged
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="change-reason">Reason for the change</Label>
            <Select
              value={formData.changeReason}
              onValueChange={(value) => handleInputChange('changeReason', value)}
            >
              <SelectTrigger id="change-reason" aria-required="true">
                <SelectValue placeholder="Choose a reason" />
              </SelectTrigger>
              <SelectContent>
                {CHANGE_REASONS.map((reason) => (
                  <SelectItem key={reason} value={reason}>
                    {reason}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="justification">Clinical justification</Label>
            <Textarea
              id="justification"
              value={formData.amendmentJustification}
              onChange={(e) => handleInputChange('amendmentJustification', e.target.value)}
              rows={4}
              aria-required="true"
              aria-describedby="justification-help"
            />
            <p id="justification-help" className="text-xs text-muted-foreground">
              Required for audit trail. Example: "Patient has Stage 2 CKD (eGFR 45); reduced dosage
              per renal function guidelines. Standard dose 500mg BID would exceed safe exposure."
            </p>
          </div>

          <section className="rounded-lg bg-muted p-3 text-sm">
            <h3 className="font-semibold">What will be recorded</h3>
            <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
              <dt className="text-muted-foreground">Original</dt>
              <dd className="break-words">{formData.originalDosage || 'Not recorded'}</dd>
              <dt className="text-muted-foreground">Corrected</dt>
              <dd className="break-words">{formData.correctedDosage || 'Not entered yet'}</dd>
              <dt className="text-muted-foreground">Reason</dt>
              <dd className="break-words">{formData.changeReason || 'Not chosen yet'}</dd>
            </dl>
            <p className="mt-2">Pharmacist notified for review</p>
          </section>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={amendmentMutation.isPending}>
            Cancel
          </Button>
          <Button
            onClick={() => amendmentMutation.mutate()}
            loading={amendmentMutation.isPending}
            disabled={
              !formData.correctedDosage ||
              !formData.changeReason ||
              !formData.amendmentJustification
            }
          >
            Submit amendment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
