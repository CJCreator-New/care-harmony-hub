import { Badge } from '@/components/ui/badge';
import { MedicineDirections } from '@/components/patient/PatientRecordRows';
import { formatDate } from '@/components/patient/patientFormat';

interface Medication {
  id: string;
  medication_name: string;
  dosage: string;
  frequency: string;
  start_date: string;
  end_date?: string;
  status: 'active' | 'completed' | 'discontinued';
  prescribed_by: string;
  instructions?: string;
  refills_remaining?: number;
}

interface MedicationHistoryProps {
  medications: Medication[];
}

const STATUS = {
  active: { label: 'Active', variant: 'success' },
  completed: { label: 'Completed', variant: 'secondary' },
  discontinued: { label: 'Discontinued', variant: 'destructive' },
} as const;

function MedicationRow({ med }: { med: Medication }) {
  return (
    <li className="space-y-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <MedicineDirections item={med} />
        <Badge variant={STATUS[med.status].variant}>{STATUS[med.status].label}</Badge>
      </div>
      <p className="text-sm text-muted-foreground">
        {med.status === 'active'
          ? `Started ${formatDate(med.start_date)}`
          : `${formatDate(med.start_date)} to ${med.end_date ? formatDate(med.end_date) : 'present'}`}
        , prescribed by {med.prescribed_by}
      </p>
      {med.refills_remaining !== undefined && (
        <p className={med.refills_remaining === 0 ? 'font-medium text-warning' : undefined}>
          Refills remaining: {med.refills_remaining}
        </p>
      )}
    </li>
  );
}

export function MedicationHistory({ medications }: MedicationHistoryProps) {
  const activeMeds = medications?.filter((m) => m.status === 'active') || [];
  const pastMeds = medications?.filter((m) => m.status !== 'active') || [];

  return (
    <div className="space-y-4">
      <section className="surface min-w-0">
        <h2 className="border-b px-4 py-3 text-base font-semibold">Current medications</h2>
        {activeMeds.length === 0 ? (
          <p className="p-4 text-muted-foreground">No active medications</p>
        ) : (
          <ul className="divide-y">
            {activeMeds.map((med) => (
              <MedicationRow key={med.id} med={med} />
            ))}
          </ul>
        )}
      </section>

      {pastMeds.length > 0 && (
        <section className="surface min-w-0">
          <h2 className="border-b px-4 py-3 text-base font-semibold">Medication history</h2>
          <ul className="divide-y">
            {pastMeds.map((med) => (
              <MedicationRow key={med.id} med={med} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
