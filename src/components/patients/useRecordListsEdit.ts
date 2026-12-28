import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useActivityLog } from '@/hooks/useActivityLog';
import type { Patient } from '@/lib/hooks/patients';
import { refreshPatientRecord } from '@/lib/hooks/patients/refreshPatientRecord';
import {
  normalizeAllergyList,
  readRecordLists,
  savePatientRecordLists,
} from '@/modules/order-safety';

/** Who may change allergies and medicines on the patient record. */
export const canEditRecordLists = (role: string | null | undefined) =>
  role === 'doctor' || role === 'nurse';

const NOTHING = { allergies: '', medicines: '' };
const NOBODY: { allergies: string[]; medicines: string[] } = { allergies: [], medicines: [] };

/** State and saving of the allergy and medicine lists of one patient, from the moment of opening. */
export function useRecordListsEdit(patient: Patient) {
  const queryClient = useQueryClient();
  const { logActivity } = useActivityLog();

  /** What this person has on screen. A save is refused when the record no longer says this. */
  const [lists, setLists] = useState(() => readRecordLists(patient));
  const [added, setAdded] = useState(NOTHING);
  const [removed, setRemoved] = useState(NOBODY);
  const [isClash, setIsClash] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** Counts failed saves, so that each one brings its message into view. */
  const [failures, setFailures] = useState(0);

  const hasChanges =
    !!added.allergies.trim() ||
    !!added.medicines.trim() ||
    removed.allergies.length + removed.medicines.length > 0;

  const change = <T>(set: (value: T) => void) => {
    return (value: T) => {
      set(value);
      setIsClash(false);
      setProblem(null);
    };
  };

  /** False when nothing was saved; the reason is then on screen. */
  const save = async (): Promise<{ before: string; version: string } | boolean> => {
    if (!hasChanges) return true;
    const typed = normalizeAllergyList(added.allergies);
    const saysNone = typed.recorded && typed.allergies.length === 0;
    if (saysNone && lists.allergies.some((name) => !removed.allergies.includes(name))) {
      setIsClash(true);
      setFailures((count) => count + 1);
      return false;
    }

    setProblem(null);
    const result = await savePatientRecordLists(
      patient.id,
      {
        allergies: added.allergies,
        currentMedications: added.medicines,
        removeAllergies: removed.allergies,
        removeMedicines: removed.medicines,
      },
      lists
    );
    if (result.status === 'not-saved') {
      setProblem(
        'Nothing was saved. Your entries are still here. Check the connection and try again. If it fails again, ask your administrator.'
      );
      setFailures((count) => count + 1);
      return false;
    }
    setLists(result.lists);
    if (result.status === 'changed') {
      setProblem(
        'A colleague changed these lists while you had them open, so nothing was saved. Below is what the record says now. Check it, then save again.'
      );
      setFailures((count) => count + 1);
      void refreshPatientRecord(queryClient);
      return false;
    }
    setAdded(NOTHING);
    setRemoved(NOBODY);
    if (result.status === 'unchanged') {
      toast.info('Nothing new to save: the record says this already');
      return true;
    }
    toast.success('Allergies and medicines saved');
    void logActivity({
      actionType: 'patient_update',
      entityType: 'patient',
      entityId: patient.id,
      details: { before: lists, after: result.lists },
    });
    void refreshPatientRecord(queryClient);
    return { before: result.before, version: result.version };
  };

  return {
    patient,
    lists,
    added,
    setAdded: change(setAdded),
    removed,
    setRemoved: change(setRemoved),
    isClash,
    problem,
    failures,
    save,
  };
}
