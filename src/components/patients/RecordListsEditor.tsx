import { useEffect, useRef, useState } from 'react';
import { CircleAlert } from 'lucide-react';
import { ConfirmDestructiveAction } from '@/components/common/ConfirmDestructiveAction';
import { RecordListField } from '@/components/patients/RecordListField';
import { useKeptWhileClosing } from '@/components/nurse/useKeptWhileClosing';
import { fullName } from '@/components/patients/patientFormat';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { useRecordListsEdit } from './useRecordListsEdit';

export function RecordListsEditor({ edit }: { edit: ReturnType<typeof useRecordListsEdit> }) {
  const { patient, lists, added, setAdded, removed, setRemoved, isClash, problem, failures } = edit;
  const name = fullName(patient);

  // The save button is at the end of a long form, and what went wrong is said up here.
  const message = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (failures > 0) (message.current ?? document.getElementById('add-allergies'))?.focus();
  }, [failures]);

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
        <Alert variant="destructive" ref={message} tabIndex={-1}>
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
          hint="Separate with commas. Write NKDA if there are none at all."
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
          hint="Name and dose, separate with commas."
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
