import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { formatDate } from '@/components/patient/patientFormat';
import { AlertCircle } from 'lucide-react';

interface Immunization {
  id: string;
  vaccine_name: string;
  date_administered: string;
  dose_number?: number;
  total_doses?: number;
  next_dose_due?: string;
  administered_by: string;
  lot_number?: string;
  site?: string;
  notes?: string;
}

interface ImmunizationRecordsProps {
  immunizations: Immunization[];
}

export function ImmunizationRecords({ immunizations }: ImmunizationRecordsProps) {
  const dueOrOverdue = immunizations?.filter(
    (i) => i.next_dose_due && new Date(i.next_dose_due) <= new Date()
  );

  return (
    <section className="surface min-w-0">
      <h2 className="border-b px-4 py-3 text-base font-semibold">Immunizations (vaccines)</h2>
      {dueOrOverdue && dueOrOverdue.length > 0 && (
        <div className="p-4 pb-0">
          <Alert variant="warning">
            <AlertCircle aria-hidden="true" />
            <AlertTitle className="text-base">
              {dueOrOverdue.length} {dueOrOverdue.length === 1 ? 'dose' : 'doses'} due
            </AlertTitle>
            <AlertDescription className="text-base">
              Schedule an appointment to receive your upcoming vaccinations.
            </AlertDescription>
          </Alert>
        </div>
      )}

      {!immunizations || immunizations.length === 0 ? (
        <p className="p-4 text-muted-foreground">No immunization records found</p>
      ) : (
        <ul className="divide-y">
          {immunizations.map((imm) => {
            const isDue = imm.next_dose_due && new Date(imm.next_dose_due) <= new Date();
            const isComplete = imm.dose_number === imm.total_doses;
            const details = [
              imm.administered_by && `By ${imm.administered_by}`,
              imm.site && `Site ${imm.site}`,
              imm.lot_number && `Lot ${imm.lot_number}`,
            ].filter(Boolean);

            return (
              <li key={imm.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <h3 className="min-w-0 break-words text-base font-semibold">
                    {imm.vaccine_name}
                  </h3>
                  <Badge variant={isComplete ? 'success' : 'secondary'}>
                    {isComplete ? 'Complete' : `${imm.dose_number} of ${imm.total_doses} doses`}
                  </Badge>
                </div>
                <p>Given on {formatDate(imm.date_administered)}</p>
                {imm.next_dose_due && !isComplete && (
                  <p className={isDue ? 'font-medium text-warning' : undefined}>
                    Next dose {isDue ? 'due' : 'scheduled for'} {formatDate(imm.next_dose_due)}
                  </p>
                )}
                {details.length > 0 && (
                  <p className="break-words text-sm text-muted-foreground">{details.join('. ')}</p>
                )}
                {imm.notes && (
                  <p className="break-words text-sm text-muted-foreground">{imm.notes}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
