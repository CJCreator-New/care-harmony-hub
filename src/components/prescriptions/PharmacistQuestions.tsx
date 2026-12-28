import { useState } from 'react';
import { format } from 'date-fns';

import { DataError } from '@/components/common/DataStatus';
import { fullName } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import { parseThread } from '@/lib/clinical/prescriptionThread';
import { AnswerPharmacistDialog } from './AnswerPharmacistDialog';
import { usePharmacistQuestions } from './pharmacistQuestions';

/** Prescriptions the pharmacy holds for this doctor. Shows nothing while there is no question. */
export function PharmacistQuestions() {
  const { data, isError, refetch } = usePharmacistQuestions();
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const answering = data?.find(({ id }) => id === answeringId);

  if (!isError && !data?.length) return null;
  return (
    <section aria-labelledby="pharmacist-questions-heading" className="space-y-3">
      <h2 id="pharmacist-questions-heading" className="text-base font-semibold">
        Questions from the pharmacist
      </h2>
      {isError ? (
        <DataError resource="the pharmacist's questions" onRetry={() => void refetch()} />
      ) : (
        <ul className="surface divide-y">
          {data.map((prescription) => {
            const { openQuestion, note } = parseThread(prescription.notes);
            const name = prescription.patient ? fullName(prescription.patient) : 'Patient';
            return (
              <li
                key={prescription.id}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-3"
              >
                <div className="min-w-0 flex-1 basis-64 text-sm">
                  <p className="font-medium">
                    {name}
                    <span className="font-normal text-muted-foreground">
                      {`, ${prescription.items.map((item) => item.medication_name).join(', ')}`}
                    </span>
                  </p>
                  <p className="line-clamp-3 whitespace-pre-line break-words">
                    {openQuestion?.text || note || 'The pharmacist did not write a question.'}
                  </p>
                  {openQuestion?.at && (
                    <p className="text-muted-foreground">
                      Asked {format(openQuestion.at, 'd MMM, HH:mm')}
                    </p>
                  )}
                </div>
                <Button size="sm" variant="outline" onClick={() => setAnsweringId(prescription.id)}>
                  Answer
                  <span className="sr-only"> the question about {name}</span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {answering && (
        <AnswerPharmacistDialog
          key={answering.id}
          prescription={answering}
          onClose={() => setAnsweringId(null)}
        />
      )}
    </section>
  );
}
