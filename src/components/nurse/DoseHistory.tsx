import { ClipboardList } from 'lucide-react';
import { format } from 'date-fns';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCard,
  TableCardList,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { fullName } from '@/components/patients/patientFormat';
import type { Administration } from '@/hooks/useMedicationAdministration';
import { isNotGivenStatus, isSameLocalDay } from './medicationDoseGuard';

const SHOWN = 100;

/** "administered" and "withheld" are how older versions of this page wrote it. */
const STATUS_WORDS: Record<string, string> = {
  given: 'Given',
  administered: 'Given',
  held: 'Held',
  withheld: 'Held',
  refused: 'Refused',
  not_given: 'Not given',
  reassessed: 'Reassessed',
};

const LATE_MS = 15 * 60_000;

/** "recorded 14:20" when a dose was written down well after it was given. */
function recordedLater({ administered_at, created_at }: Administration): string | null {
  const given = new Date(administered_at);
  const recorded = new Date(created_at);
  if (!(Math.abs(recorded.getTime() - given.getTime()) > LATE_MS)) return null;
  return `recorded ${format(recorded, isSameLocalDay(recorded, given) ? 'HH:mm' : 'd MMM, HH:mm')}`;
}

/** Everything recorded about doses in the last month, newest first. */
export function DoseHistory({
  administrations,
  isLoading,
}: {
  administrations: Administration[];
  isLoading: boolean;
}) {
  if (isLoading) return <Skeleton className="h-64 rounded-xl" />;
  if (administrations.length === 0)
    return (
      <div className="surface">
        <EmptyState
          icon={ClipboardList}
          title="No doses recorded in the last month"
          description="Given, held and refused doses are listed here, newest first."
        />
      </div>
    );

  const rows = administrations.slice(0, SHOWN).map((record) => ({
    id: record.id,
    time: (
      <>
        {format(new Date(record.administered_at), 'd MMM yyyy, HH:mm')}
        {recordedLater(record) && (
          <span className="block text-muted-foreground">{recordedLater(record)}</span>
        )}
      </>
    ),
    patient: record.patient ? fullName(record.patient) : 'Name not available',
    medicine: record.medication_name,
    dose: record.dosage,
    route: record.route,
    nurse: record.nurse ? fullName(record.nurse) : 'Not available',
    notes: record.notes ?? '',
    status: (
      <Badge variant={isNotGivenStatus(record.status) ? 'warning' : 'outline'}>
        {STATUS_WORDS[record.status] ?? record.status}
      </Badge>
    ),
  }));

  return (
    <div className="space-y-3">
      <div className="hidden md:block">
        <Table scrollLabel="Dose history">
          <TableHeader>
            <TableRow>
              <TableHead>Time</TableHead>
              <TableHead>Patient</TableHead>
              <TableHead>Medicine and dose</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Recorded by</TableHead>
              <TableHead>Notes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="whitespace-nowrap align-top tabular-nums">
                  {row.time}
                </TableCell>
                <TableCell className="align-top">{row.patient}</TableCell>
                <TableCell className="align-top">
                  <span className="block font-medium">{row.medicine}</span>
                  <span className="identifier">{row.dose}</span>
                  {row.route && `, ${row.route}`}
                </TableCell>
                <TableCell className="align-top">{row.status}</TableCell>
                <TableCell className="align-top">{row.nurse}</TableCell>
                <TableCell className="min-w-64 whitespace-normal align-top">{row.notes}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <TableCardList>
        {rows.map((row) => (
          <TableCard
            key={row.id}
            title={
              <span className="flex flex-wrap items-center gap-2">
                {row.medicine}
                {row.status}
              </span>
            }
            fields={[
              { label: 'Dose', value: <span className="identifier">{row.dose}</span> },
              { label: 'Route', value: row.route ?? 'Not recorded' },
              { label: 'Patient', value: row.patient },
              { label: 'Time', value: row.time },
              { label: 'Recorded by', value: row.nurse },
              { label: 'Notes', value: row.notes || 'None' },
            ]}
          />
        ))}
      </TableCardList>
      {administrations.length > SHOWN && (
        <p className="text-sm text-muted-foreground">
          The newest {SHOWN} records are shown. Open one patient to see older ones.
        </p>
      )}
    </div>
  );
}
