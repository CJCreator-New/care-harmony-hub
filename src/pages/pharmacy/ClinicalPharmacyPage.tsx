import { useState } from 'react';
import { Plus, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';

import { Field } from '@/components/inventory/Field';
import { useQueryFailed } from '@/components/lab/useQueryFailed';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ClinicalServices } from '@/components/pharmacist/ClinicalServices';
import { Alert, AlertDescription } from '@/components/ui/alert';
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
import { PageHeader } from '@/components/ui/page-header';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useClinicalPharmacy } from '@/hooks/useClinicalPharmacy';

const EMPTY_FORM = {
  intervention_type: 'drug_interaction',
  severity: 'medium',
  description: '',
  recommendation: '',
};

export default function ClinicalPharmacyPage() {
  const [interventionDialogOpen, setInterventionDialogOpen] = useState(false);
  const [interventionForm, setInterventionForm] = useState(EMPTY_FORM);
  const set = (field: keyof typeof EMPTY_FORM, value: string) =>
    setInterventionForm((prev) => ({ ...prev, [field]: value }));

  const { profile } = useAuth();
  const { pendingReviews, createIntervention, creatingIntervention } = useClinicalPharmacy();
  const { failed } = useQueryFailed(['pending-clinical-reviews', profile?.hospital_id]);
  // An intervention is always saved against the first pending prescription.
  const firstPending = pendingReviews?.[0];

  const handleCreateIntervention = () => {
    if (!firstPending?.id || !firstPending?.patient_id) {
      toast.error('No pending prescription to attach the intervention to');
      return;
    }

    if (!interventionForm.description.trim() || !interventionForm.recommendation.trim()) {
      toast.error('Description and recommendation are required');
      return;
    }

    createIntervention({
      prescription_id: firstPending.id,
      patient_id: firstPending.patient_id,
      intervention_type: interventionForm.intervention_type as any,
      severity: interventionForm.severity as any,
      description: interventionForm.description.trim(),
      recommendation: interventionForm.recommendation.trim(),
      resolved: false,
      pharmacist_notes: '',
    });

    setInterventionDialogOpen(false);
    setInterventionForm(EMPTY_FORM);
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Clinical pharmacy"
          description={
            pendingReviews
              ? `${pendingReviews.length} ${pendingReviews.length === 1 ? 'prescription' : 'prescriptions'} to review`
              : failed
                ? 'Review count unavailable'
                : 'Counting prescriptions'
          }
          actions={
            <Button onClick={() => setInterventionDialogOpen(true)}>
              <Plus aria-hidden="true" />
              New intervention
            </Button>
          }
        />

        <ClinicalServices />
      </div>

      <Dialog open={interventionDialogOpen} onOpenChange={setInterventionDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New intervention</DialogTitle>
            <DialogDescription>
              Saved against the first pending prescription. Check that this is the right patient.
            </DialogDescription>
          </DialogHeader>

          {firstPending ? (
            <div className="rounded-lg border bg-muted px-4 py-3 text-sm">
              <p className="font-semibold">
                {firstPending.patients?.first_name} {firstPending.patients?.last_name}
              </p>
              <p>
                {firstPending.medication_name}{' '}
                <span className="identifier">{firstPending.dosage}</span>
              </p>
            </div>
          ) : (
            <Alert variant="warning">
              <TriangleAlert aria-hidden="true" />
              <AlertDescription>
                There is no pending prescription, so an intervention cannot be saved now.
              </AlertDescription>
            </Alert>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="intervention-type" label="Type">
              <Select
                value={interventionForm.intervention_type}
                onValueChange={(value) => set('intervention_type', value)}
              >
                <SelectTrigger id="intervention-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="drug_interaction">Drug interaction</SelectItem>
                  <SelectItem value="dosage_adjustment">Dosage adjustment</SelectItem>
                  <SelectItem value="allergy_alert">Allergy alert</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field id="intervention-severity" label="Severity">
              <Select
                value={interventionForm.severity}
                onValueChange={(value) => set('severity', value)}
              >
                <SelectTrigger id="intervention-severity">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">Low</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field id="intervention-description" label="Description *" className="sm:col-span-2">
              <Input
                id="intervention-description"
                value={interventionForm.description}
                onChange={(e) => set('description', e.target.value)}
                placeholder="Brief clinical issue"
                aria-required
              />
            </Field>
            <Field
              id="intervention-recommendation"
              label="Recommendation *"
              className="sm:col-span-2"
            >
              <Textarea
                id="intervention-recommendation"
                value={interventionForm.recommendation}
                onChange={(e) => set('recommendation', e.target.value)}
                placeholder="Suggested intervention"
                aria-required
              />
            </Field>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setInterventionDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateIntervention} loading={creatingIntervention}>
              Save intervention
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
