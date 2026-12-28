import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CircleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { RecordListField } from '@/components/patients/RecordListField';
import { useKeptWhileClosing } from '@/components/nurse/useKeptWhileClosing';
import { fullName } from '@/components/patients/patientFormat';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useActivityLog } from '@/hooks/useActivityLog';
import type { Patient } from '@/lib/hooks/patients';
import { refreshPatientRecord } from '@/lib/hooks/patients/refreshPatientRecord';
import { cn } from '@/lib/utils';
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

  const hasChanges =
    !!added.allergies.trim() ||
    !!added.medicines.trim() ||
    removed.allergies.length + removed.medicines.length > 0;

  const change = <T,>(set: (value: T) => void) => {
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
      return false;
    }
    setLists(result.lists);
    if (result.status === 'changed') {
      setProblem(
        'A colleague changed these lists while you had them open, so nothing was saved. Below is what the record says now. Check it, then save again.'
      );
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
    hasChanges,
    save,
  };
}

export function RecordListsEditor({ edit }: { edit: ReturnType<typeof useRecordListsEdit> }) {
  const { patient, lists, added, setAdded, removed, setRemoved, isClash, problem } = edit;
  const name = fullName(patient);

  const setPart = (part: 'allergies' | 'medicines', item: string, isRemoved: boolean) =>
    setRemoved({
      ...removed,
      [part]: isRemoved
        ? [...removed[part], item]
        : removed[part].filter((other) => other !== item),
    });

  return (
    <section aria-labelledby="record-lists" className="space-y-5 border-b pb-6">
      <h3 id="record-lists" className="text-base font-semibold">
        Allergies and medicines
      </h3>
      {problem && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}

      <div className="space-y-3">
        <RecordList
          title="Allergies"
          items={lists.allergies}
          empty={
            lists.allergiesAsked
              ? 'No known allergies.'
              : 'Nobody has recorded an answer. That is not the same as no allergies.'
          }
          removed={removed.allergies}
          // A wrongly removed allergy can harm: a second press has to name it.
          confirm={(item) => ({
            title: `Remove ${item} from the allergies of ${name}?`,
            description:
              'Doctors, and the check when a medicine is prescribed, will not see it any more. It goes when you save.',
          })}
          onChange={(item, isRemoved) => setPart('allergies', item, isRemoved)}
        />
        <RecordListField
          id="add-allergies"
          label="Add allergies"
          placeholder="Separate with commas. Write NKDA if there are none at all"
          value={added.allergies}
          onChange={(allergies) => setAdded({ ...added, allergies })}
          error={
            isClash
              ? 'There are allergies on the list, so this cannot say that there are none. Remove the wrong ones first.'
              : undefined
          }
        />
      </div>

      <div className="space-y-3">
        <RecordList
          title="Medicines the patient takes now"
          items={lists.medicines}
          empty="No medicines on record."
          removed={removed.medicines}
          onChange={(item, isRemoved) => setPart('medicines', item, isRemoved)}
        />
        <RecordListField
          id="add-medicines"
          label="Add medicines"
          placeholder="Name and dose, separate with commas"
          value={added.medicines}
          onChange={(medicines) => setAdded({ ...added, medicines })}
        />
      </div>
    </section>
  );
}

function RecordList({
  title,
  items,
  empty,
  removed,
  confirm,
  onChange,
}: {
  title: string;
  items: string[];
  empty: string;
  /** Taken off when the form is saved. */
  removed: string[];
  confirm?: (item: string) => { title: string; description: string };
  onChange: (item: string, isRemoved: boolean) => void;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  // The question keeps its name while it fades out.
  const shown = useKeptWhileClosing(asking, asking !== null) ?? '';
  const press = (item: string) => {
    if (removed.includes(item)) onChange(item, false);
    else if (confirm) setAsking(item);
    else onChange(item, true);
  };

  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">{title}</p>
      {items.length === 0 ? (
        <p className="text-sm">{empty}</p>
      ) : (
        <ul aria-label={title} className="divide-y rounded-xl border">
          {items.map((item) => {
            const isRemoved = removed.includes(item);
            return (
              <li
                key={item}
                className="flex min-h-11 items-center justify-between gap-3 py-1 pl-4 pr-2"
              >
                <span className="min-w-0 break-words text-sm">
                  <span className={cn('font-medium', isRemoved && 'line-through')}>{item}</span>
                  {isRemoved && (
                    <span className="block text-destructive">Removed when you save</span>
                  )}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="shrink-0 touch:min-h-11"
                  aria-label={`${isRemoved ? 'Keep' : 'Remove'} ${item}`}
                  onClick={() => press(item)}
                >
                  {isRemoved ? 'Keep' : 'Remove'}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {confirm && (
        <ConfirmDestructiveAction
          open={asking !== null}
          onOpenChange={(open) => !open && setAsking(null)}
          {...confirm(shown)}
          confirmLabel={`Remove ${shown}`}
          requireReason={false}
          onConfirm={() => onChange(shown, true)}
        />
      )}
    </div>
  );
}
