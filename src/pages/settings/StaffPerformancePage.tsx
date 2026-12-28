import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { AdminProtectedPage } from '@/components/auth/ProtectedPage';
import { DataError, StatValue } from '@/components/common/DataStatus';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { useStaffPerformance, type StaffPerformanceMetrics } from '@/hooks/useStaffPerformance';
import { format } from 'date-fns';
import { Users } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableCard,
  TableCardList,
} from '@/components/ui/table';
import { getRoleLabel } from '@/types/rbac';

const skeletonRowKeys = ['row-1', 'row-2', 'row-3'];

function StaffPerformancePageContent() {
  const { data, isLoading, isError, refetch } = useStaffPerformance();
  const performance = data?.metrics;
  const referenceLabel = data?.referenceDate
    ? format(new Date(`${data.referenceDate}T12:00:00`), 'd MMM yyyy')
    : null;

  // Calculate totals
  const totals = performance?.reduce(
    (acc, staff) => ({
      patientsToday: acc.patientsToday + staff.patientsSeenToday,
      patientsMonth: acc.patientsMonth + staff.patientsSeenThisMonth,
      appointmentsToday: acc.appointmentsToday + staff.appointmentsCompletedToday,
      appointmentsMonth: acc.appointmentsMonth + staff.appointmentsCompletedThisMonth,
      consultationsToday: acc.consultationsToday + staff.consultationsCompletedToday,
      consultationsMonth: acc.consultationsMonth + staff.consultationsCompletedThisMonth,
    }),
    {
      patientsToday: 0,
      patientsMonth: 0,
      appointmentsToday: 0,
      appointmentsMonth: 0,
      consultationsToday: 0,
      consultationsMonth: 0,
    }
  );

  const figure = (value: number | undefined) => (
    <StatValue
      isLoading={isLoading}
      isError={isError}
      value={value ?? 0}
      resource="staff performance"
    />
  );
  const month = (value: number | undefined) => !isLoading && !isError && `${value ?? 0} this month`;

  const columns = (staff: StaffPerformanceMetrics) => [
    {
      label: 'Patients',
      value: staff.patientsSeenThisMonth,
      today: staff.patientsSeenToday,
    },
    {
      label: 'Appointments',
      value: staff.appointmentsCompletedThisMonth,
      today: staff.appointmentsCompletedToday,
    },
    {
      label: 'Consultations',
      value: staff.consultationsCompletedThisMonth,
      today: staff.consultationsCompletedToday,
    },
    {
      label: 'Average time',
      value:
        staff.consultationsCompletedThisMonth > 0 ? `${staff.averageConsultationTime} min` : '—',
    },
    { label: 'Prescriptions', value: staff.prescriptionsWritten },
    { label: 'Lab orders', value: staff.labOrdersCreated },
  ];

  const isOldDay = !isLoading && referenceLabel && !data?.isCurrentDateReference;

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Staff performance"
          description={
            isOldDay
              ? `No activity today. The figures are for ${referenceLabel}, the latest day with records.`
              : 'This month, with today beside it'
          }
        />

        {isError ? (
          <DataError resource="staff performance" onRetry={() => void refetch()} />
        ) : isLoading ? (
          <div
            className="surface space-y-3 p-4"
            role="status"
            aria-label="Loading staff performance"
          >
            {skeletonRowKeys.map((key) => (
              <Skeleton key={key} className="h-10 w-full" />
            ))}
          </div>
        ) : !performance?.length ? (
          <div className="surface">
            <EmptyState icon={Users} title="No staff activity yet" />
          </div>
        ) : (
          <>
            <div className="surface hidden overflow-hidden md:block">
              <Table scrollLabel="Staff performance">
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    {columns(performance[0]).map((column) => (
                      <TableHead key={column.label} className="text-right">
                        {column.label}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {performance.map((staff) => (
                    <TableRow key={staff.staffId}>
                      <TableCell>
                        <span className="font-medium">{staff.staffName}</span>
                        <span className="block text-xs text-muted-foreground">
                          {getRoleLabel(staff.role)}
                        </span>
                      </TableCell>
                      {columns(staff).map((column) => (
                        <TableCell key={column.label} className="text-right tabular-nums">
                          {column.value}
                          {column.today !== undefined && (
                            <span className="block text-xs text-muted-foreground">
                              {column.today} {isOldDay ? 'that day' : 'today'}
                            </span>
                          )}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <TableCardList>
              {performance.map((staff) => (
                <TableCard
                  key={staff.staffId}
                  title={
                    <>
                      {staff.staffName}
                      <span className="block text-sm font-normal text-muted-foreground">
                        {getRoleLabel(staff.role)}
                      </span>
                    </>
                  }
                  fields={columns(staff).map((column) => ({
                    label: column.label,
                    value:
                      column.today === undefined
                        ? column.value
                        : `${column.value} (${column.today} ${isOldDay ? 'that day' : 'today'})`,
                  }))}
                />
              ))}
            </TableCardList>
          </>
        )}

        <StatGroup className="grid-cols-1 sm:grid-cols-3">
          <Stat
            label={isOldDay ? `Patients seen, ${referenceLabel}` : 'Patients seen today'}
            value={figure(totals?.patientsToday)}
            hint={month(totals?.patientsMonth)}
          />
          <Stat
            label={isOldDay ? `Appointments, ${referenceLabel}` : 'Appointments today'}
            value={figure(totals?.appointmentsToday)}
            hint={month(totals?.appointmentsMonth)}
          />
          <Stat
            label={isOldDay ? `Consultations, ${referenceLabel}` : 'Consultations today'}
            value={figure(totals?.consultationsToday)}
            hint={month(totals?.consultationsMonth)}
          />
        </StatGroup>
      </div>
    </DashboardLayout>
  );
}

// Export wrapped with protection layer to prevent unauthorized direct access
export default function StaffPerformancePage() {
  return (
    <AdminProtectedPage label="Staff Performance">
      <StaffPerformancePageContent />
    </AdminProtectedPage>
  );
}
