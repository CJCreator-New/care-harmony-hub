import { DataError } from '@/components/common/DataStatus';
import { Skeleton } from '@/components/ui/skeleton';
import { useWorkRecorded, type WorkKind } from '@/hooks/useReports';
import type { Period } from './period';
import { workRows } from './reportMath';
import type { ReportTable } from './reportTable';
import { ReportView, TablePanel } from './ReportView';

const NAME = 'Work recorded per person';
const ABOUT =
  'How many records each person made in the app. Work on paper, phone calls, ward rounds and time spent are not counted, so these numbers do not say how well or how hard somebody works.';

const AREAS: { title: string; role: string; kinds: WorkKind[] }[] = [
  {
    title: 'Consultations',
    role: 'doctor',
    kinds: ['Visits completed', 'Prescriptions written', 'Tests and scans ordered'],
  },
  { title: 'Nursing', role: 'nurse', kinds: ['Vital signs recorded', 'Doses given'] },
  { title: 'Pharmacy', role: 'pharmacist', kinds: ['Prescriptions dispensed'] },
  { title: 'Lab and scans', role: 'lab_technician', kinds: ['Tests and scans finished'] },
  { title: 'Front desk', role: 'receptionist', kinds: ['Visits booked', 'Payments taken'] },
];

/** Who may need help or cover, and which records name nobody. By name, never by number. */
export function WorkReport({ period }: { period: Period }) {
  const { people, done, failed, isLoading, isError, retry } = useWorkRecorded(period);

  const areas = AREAS.map(({ title, role, kinds }) => ({
    table: {
      title,
      columns: [{ label: 'Name' }, ...kinds.map((kind) => ({ label: kind }))],
      rows: workRows(people ?? [], role, kinds, done).map(({ name, counts }) => [name, ...counts]),
    } satisfies ReportTable,
    failed: failed.filter((kind) => kinds.includes(kind)),
  }));

  const renderAreas = () => {
    if (isError) return <DataError resource="the staff list" onRetry={retry} />;
    if (isLoading) {
      return (
        <div role="status" aria-label="Loading the work recorded" className="space-y-6">
          {AREAS.map(({ title }) => (
            <Skeleton key={title} className="h-40" />
          ))}
        </div>
      );
    }
    return areas.map(({ table, failed: missing }) => (
      <TablePanel key={table.title} table={table} empty="Nobody has this role yet.">
        {missing.length > 0 && (
          <div className="border-t p-4">
            <DataError resource={missing.join(' and ').toLowerCase()} onRetry={retry} />
          </div>
        )}
      </TablePanel>
    ));
  };

  return (
    <ReportView
      name={NAME}
      about={ABOUT}
      period={period}
      tables={isLoading || isError ? undefined : areas.map(({ table }) => table)}
    >
      {renderAreas()}
    </ReportView>
  );
}
