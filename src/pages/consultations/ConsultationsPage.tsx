import { useEffect, useRef, useState } from 'react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { DataError, StatValue } from '@/components/common/DataStatus';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { SkeletonTable } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import { Loader2, Search, SearchX, Stethoscope } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  useConsultations,
  CONSULTATION_STEPS,
  useGetOrCreateConsultation,
} from '@/hooks/useConsultations';
import { differenceInHours, format, isToday } from 'date-fns';
import { StartConsultationModal } from '@/components/consultations/StartConsultationModal';
import { usePermissions } from '@/hooks/usePermissions';

type ConsultationRow = NonNullable<ReturnType<typeof useConsultations>['data']>[number];

export default function ConsultationsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: consultations, isLoading, isError, refetch } = useConsultations();
  const getOrCreateConsultation = useGetOrCreateConsultation();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isStartModalOpen, setIsStartModalOpen] = useState(false);
  const permissions = usePermissions();
  const quickStartHandledRef = useRef<string | null>(null);
  const canStartConsultation = permissions.can('consultations:write');

  useEffect(() => {
    const patientId = searchParams.get('patientId');
    if (!patientId || !canStartConsultation) return;
    if (quickStartHandledRef.current === patientId) return;
    if (getOrCreateConsultation.isPending) return;

    quickStartHandledRef.current = patientId;

    (async () => {
      try {
        const consultation = await getOrCreateConsultation.mutateAsync(patientId);
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete('patientId');
        setSearchParams(nextParams, { replace: true });
        navigate(`/consultations/${consultation.id}`);
      } catch {
        // Error toast is handled inside hook
        quickStartHandledRef.current = null;
      }
    })();
  }, [canStartConsultation, getOrCreateConsultation, navigate, searchParams, setSearchParams]);

  const filteredConsultations = consultations?.filter((consultation) => {
    const matchesSearch =
      consultation.patient?.first_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      consultation.patient?.last_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      consultation.patient?.mrn.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === 'all' || consultation.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const isStaleConsultation = (consultation: {
    status: string;
    started_at: string | null;
    created_at: string;
  }) => {
    if (consultation.status === 'completed') return false;
    const referenceTime = consultation.started_at || consultation.created_at;
    return differenceInHours(new Date(), new Date(referenceTime)) > 24;
  };

  const latestConsultationDate = consultations?.[0]?.created_at
    ? new Date(consultations[0].created_at)
    : null;
  const todaysTotal = consultations?.filter((c) => isToday(new Date(c.created_at))).length || 0;
  const fallbackDayTotal = latestConsultationDate
    ? consultations?.filter(
        (c) =>
          format(new Date(c.created_at), 'yyyy-MM-dd') ===
          format(latestConsultationDate, 'yyyy-MM-dd')
      ).length || 0
    : 0;
  const totalLabel =
    todaysTotal > 0
      ? "Today's Total"
      : latestConsultationDate
        ? `Latest Activity (${format(latestConsultationDate, 'd MMM')})`
        : "Today's Total";

  const open = consultations?.filter((c) => c.status !== 'completed') ?? [];
  const overdueCount = open.filter(isStaleConsultation).length;
  const isFiltered = searchTerm !== '' || statusFilter !== 'all';
  const clearFilters = () => {
    setSearchTerm('');
    setStatusFilter('all');
  };

  const figures = [
    {
      label: 'Active',
      value: open.length - overdueCount,
      hint: `${overdueCount} overdue`,
    },
    {
      label: 'In assessment',
      value: open.filter((c) => c.status === 'clinical_assessment').length,
    },
    { label: 'Pending handoff', value: open.filter((c) => c.status === 'handoff').length },
    {
      label: totalLabel,
      value: todaysTotal > 0 ? todaysTotal : fallbackDayTotal,
      hint:
        todaysTotal === 0 && latestConsultationDate ? 'most recent day with records' : undefined,
    },
  ];

  const renderStatus = (consultation: ConsultationRow) => {
    const step = CONSULTATION_STEPS.find((s) => s.status === consultation.status);
    const label = step?.label ?? consultation.status.replace(/[_-]/g, ' ');
    return (
      <span className="inline-flex flex-wrap items-center gap-2">
        <Badge
          variant={consultation.status === 'completed' ? 'success' : 'secondary'}
          className="first-letter:uppercase"
        >
          {label}
        </Badge>
        {isStaleConsultation(consultation) && <Badge variant="warning">Overdue</Badge>}
      </span>
    );
  };

  const started = (consultation: ConsultationRow) =>
    consultation.started_at
      ? format(new Date(consultation.started_at), 'd MMM yyyy, HH:mm')
      : 'Not started';
  const patientName = (consultation: ConsultationRow) =>
    `${consultation.patient?.first_name ?? ''} ${consultation.patient?.last_name ?? ''}`.trim() ||
    'Unknown patient';
  const doctorName = (consultation: ConsultationRow) =>
    `Dr. ${consultation.doctor?.first_name ?? ''} ${consultation.doctor?.last_name ?? ''}`.trim();

  const openButton = (consultation: ConsultationRow) => (
    <Button
      variant="outline"
      size="sm"
      onClick={() => navigate(`/consultations/${consultation.id}`)}
    >
      {consultation.status === 'completed' ? 'View' : 'Continue'}
      <span className="sr-only"> for {patientName(consultation)}</span>
    </Button>
  );

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Consultations"
          description={
            isLoading
              ? 'Loading consultations'
              : isError
                ? undefined
                : `${open.length} open${overdueCount > 0 ? `, ${overdueCount} overdue by more than a day` : ''}`
          }
          actions={
            canStartConsultation && (
              <Button onClick={() => setIsStartModalOpen(true)}>Start Consultation</Button>
            )
          }
        />

        {getOrCreateConsultation.isPending && (
          <p role="status" className="surface flex items-center gap-2 p-4 text-sm">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Opening the consultation
          </p>
        )}

        <section aria-label="Consultation list" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search
                className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Search by patient name or MRN"
                placeholder="Search by patient name or MRN..."
                className="pl-9"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-full sm:w-52" aria-label="Status">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {CONSULTATION_STEPS.map((step) => (
                  <SelectItem key={step.status} value={step.status}>
                    {step.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {isError ? (
            <DataError resource="consultations" onRetry={() => refetch()} />
          ) : isLoading ? (
            <div role="status" aria-label="Loading consultations">
              <SkeletonTable rows={5} columns={5} />
            </div>
          ) : !filteredConsultations?.length ? (
            isFiltered ? (
              <EmptyState
                className="surface"
                icon={SearchX}
                title="No consultations match"
                description={
                  searchTerm
                    ? `Nothing matches "${searchTerm}" with the status you chose.`
                    : 'No consultation has the status you chose.'
                }
                action={
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                className="surface"
                icon={Stethoscope}
                title="No consultations yet"
                description="A consultation appears here as soon as it is started."
              />
            )
          ) : (
            <>
              <div className="surface hidden overflow-hidden md:block">
                <Table scrollLabel="Consultations">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Patient</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Step</TableHead>
                      <TableHead>Started</TableHead>
                      <TableHead>Doctor</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredConsultations.map((consultation) => (
                      <TableRow key={consultation.id}>
                        <TableCell>
                          <Link
                            to={`/consultations/${consultation.id}`}
                            className="font-medium hover:underline"
                          >
                            {patientName(consultation)}
                          </Link>
                          <span className="identifier block text-muted-foreground">
                            {consultation.patient?.mrn}
                          </span>
                        </TableCell>
                        <TableCell>{renderStatus(consultation)}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {consultation.current_step} of 5
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{started(consultation)}</TableCell>
                        <TableCell>{doctorName(consultation)}</TableCell>
                        <TableCell className="text-right">{openButton(consultation)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <TableCardList>
                {filteredConsultations.map((consultation) => (
                  <TableCard
                    key={consultation.id}
                    title={
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        {patientName(consultation)}
                        {renderStatus(consultation)}
                      </span>
                    }
                    fields={[
                      {
                        label: 'MRN',
                        value: <span className="identifier">{consultation.patient?.mrn}</span>,
                      },
                      { label: 'Step', value: `${consultation.current_step} of 5` },
                      { label: 'Started', value: started(consultation) },
                      { label: 'Doctor', value: doctorName(consultation) },
                    ]}
                    actions={openButton(consultation)}
                  />
                ))}
              </TableCardList>
            </>
          )}
        </section>

        <StatGroup>
          {figures.map((figure) => (
            <Stat
              key={figure.label}
              label={figure.label}
              hint={isLoading || isError ? undefined : figure.hint}
              value={
                <StatValue
                  isLoading={isLoading}
                  isError={isError}
                  value={figure.value}
                  resource={figure.label}
                />
              }
            />
          ))}
        </StatGroup>
      </div>

      {canStartConsultation && (
        <StartConsultationModal open={isStartModalOpen} onOpenChange={setIsStartModalOpen} />
      )}
    </DashboardLayout>
  );
}
