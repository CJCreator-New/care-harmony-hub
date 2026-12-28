import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogFooter } from '@/components/ui/dialog';
import { DataError } from '@/components/common/DataStatus';
import { toast } from 'sonner';
import { WORKFLOW_EVENT_TYPES, useWorkflowOrchestrator } from '@/hooks/useWorkflowOrchestrator';

interface ChecklistItem {
  id: string;
  label: string;
  completed: boolean;
  category: 'vitals' | 'documentation' | 'history' | 'safety';
}

interface TriageChecklistProps {
  patientId: string;
  appointmentId: string;
  onComplete?: () => void;
}

const CATEGORIES = [
  { id: 'vitals', label: 'Vital signs' },
  { id: 'history', label: 'History' },
  { id: 'documentation', label: 'Documentation' },
  { id: 'safety', label: 'Safety' },
] as const;

export function TriageChecklist({ patientId, appointmentId, onComplete }: TriageChecklistProps) {
  const { hospital } = useAuth();
  const { triggerWorkflow } = useWorkflowOrchestrator();
  const [savingAs, setSavingAs] = useState<'draft' | 'final' | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [items, setItems] = useState<ChecklistItem[]>([
    { id: 'bp', label: 'Blood Pressure Recorded', completed: false, category: 'vitals' },
    { id: 'temp', label: 'Temperature & Pulse Recorded', completed: false, category: 'vitals' },
    { id: 'weight', label: 'Weight & Height (BMI) Recorded', completed: false, category: 'vitals' },
    {
      id: 'id_verify',
      label: 'Identity Verified (Photo ID)',
      completed: false,
      category: 'documentation',
    },
    {
      id: 'consent',
      label: 'Treatment Consent Signed',
      completed: false,
      category: 'documentation',
    },
    { id: 'allergy', label: 'Allergies Corroborated', completed: false, category: 'history' },
    { id: 'meds', label: 'Current Medications Reviewed', completed: false, category: 'history' },
    {
      id: 'chief_complaint',
      label: 'Chief Complaint Noted',
      completed: false,
      category: 'history',
    },
    { id: 'fall_risk', label: 'Fall Risk Assessment', completed: false, category: 'safety' },
    { id: 'suicide_risk', label: 'Mental Health Screening', completed: false, category: 'safety' },
  ]);

  useEffect(() => {
    if (appointmentId) {
      fetchExistingChecklist();
    }
  }, [appointmentId]);

  const fetchExistingChecklist = async () => {
    const { data, error } = await supabase
      .from('patient_prep_checklists')
      .select('items, ready_for_doctor')
      .eq('appointment_id', appointmentId)
      .maybeSingle();

    setLoadError(!!error);
    if (data && data.items) {
      setItems(data.items as unknown as ChecklistItem[]);
    }
  };

  const handleToggle = (id: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, completed: !item.completed } : item))
    );
  };

  const handleSave = async (isFinal = false) => {
    setSavingAs(isFinal ? 'final' : 'draft');
    try {
      const allCompleted = items.every((item) => item.completed);

      const { error } = await supabase.from('patient_prep_checklists').upsert({
        appointment_id: appointmentId,
        patient_id: patientId,
        hospital_id: hospital?.id,
        items: items as any,
        ready_for_doctor: isFinal ? allCompleted : false,
        updated_at: new Date().toISOString(),
      });

      if (error) throw error;

      if (isFinal && allCompleted) {
        await triggerWorkflow({
          type: WORKFLOW_EVENT_TYPES.PATIENT_READY_FOR_DOCTOR,
          patientId: patientId,
          data: {
            appointmentId,
            completedAt: new Date().toISOString(),
            status: 'ready_for_doctor',
          },
        });
        toast.success('Checklist completed. The patient is ready for the doctor.');
        if (onComplete) onComplete();
      } else {
        toast.success('Checklist progress saved');
      }
    } catch (error) {
      console.error('Error saving checklist:', error);
      toast.error('Checklist not saved. Try again.');
    } finally {
      setSavingAs(null);
    }
  };

  const doneCount = items.filter((i) => i.completed).length;

  return (
    <div className="space-y-6">
      {loadError && (
        <DataError
          resource="the saved checklist. Saving now would replace it"
          onRetry={() => void fetchExistingChecklist()}
        />
      )}

      {CATEGORIES.map((category) => (
        <fieldset key={category.id}>
          <legend className="mb-1 text-sm font-semibold">{category.label}</legend>
          <div className="divide-y rounded-xl border">
            {items
              .filter((i) => i.category === category.id)
              .map((item) => (
                <label
                  key={item.id}
                  htmlFor={item.id}
                  className="flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2.5 text-sm"
                >
                  <Checkbox
                    id={item.id}
                    checked={item.completed}
                    onCheckedChange={() => handleToggle(item.id)}
                  />
                  {item.label}
                </label>
              ))}
          </div>
        </fieldset>
      ))}

      <p className="text-sm text-muted-foreground" aria-live="polite">
        <span className="font-medium tabular-nums text-foreground">
          {doneCount} of {items.length} done.
        </span>{' '}
        {doneCount < items.length &&
          'The patient is marked ready for the doctor only when every step is done.'}
      </p>

      <DialogFooter>
        <Button
          variant="outline"
          onClick={() => handleSave(false)}
          loading={savingAs === 'draft'}
          disabled={savingAs !== null}
        >
          Save draft
        </Button>
        <Button
          onClick={() => handleSave(true)}
          loading={savingAs === 'final'}
          disabled={savingAs !== null || doneCount === 0}
        >
          Complete prep
        </Button>
      </DialogFooter>
    </div>
  );
}
