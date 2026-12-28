import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/components/patient/patientFormat';
import { AlertTriangle } from 'lucide-react';

interface Allergy {
  id: string;
  allergen: string;
  type: 'medication' | 'food' | 'environmental' | 'other';
  severity: 'mild' | 'moderate' | 'severe';
  reaction: string;
  diagnosed_date: string;
}

interface AllergyRecordsProps {
  allergies: Allergy[];
}

const SEVERITY = {
  mild: { label: 'Mild', variant: 'warning' },
  moderate: { label: 'Moderate', variant: 'warning' },
  severe: { label: 'Severe', variant: 'emergency' },
} as const;

export function AllergyRecords({ allergies }: AllergyRecordsProps) {
  const count = allergies?.length ?? 0;

  return (
    <section className="surface min-w-0">
      <div className="border-b px-4 py-3">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          {count > 0 && <AlertTriangle className="size-4 text-destructive" aria-hidden="true" />}
          Allergies
        </h2>
        {count > 0 && (
          <p className="text-sm text-muted-foreground">
            {count} {count === 1 ? 'allergy' : 'allergies'} on record
          </p>
        )}
      </div>
      {count === 0 ? (
        <p className="p-4 text-muted-foreground">No allergies recorded</p>
      ) : (
        <ul className="divide-y">
          {allergies.map((allergy) => {
            const severity = SEVERITY[allergy.severity];
            return (
              <li key={allergy.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <p className="min-w-0 break-words font-semibold text-destructive">
                    {allergy.allergen}
                  </p>
                  <Badge variant={severity?.variant ?? 'warning'}>
                    {severity?.label ?? allergy.severity}
                  </Badge>
                </div>
                <p className="break-words">Reaction: {allergy.reaction}</p>
                <p className="text-sm text-muted-foreground">
                  <span className="inline-block first-letter:uppercase">{allergy.type}</span>, on
                  record since {formatDate(allergy.diagnosed_date)}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
