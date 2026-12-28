// @ts-nocheck
import { useState, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { PatientRegistrationModal } from '@/components/patients/PatientRegistrationModal';
import { SearchField } from '@/components/patients/SearchField';
import { ageAndSex, formatDay } from '@/components/patients/patientFormat';
import { DataError, StatValue } from '@/components/common/DataStatus';
import { useAuth } from '@/contexts/AuthContext';
import { usePermissions } from '@/hooks/usePermissions';
import { useActivityLog } from '@/hooks/useActivityLog';
import { usePaginatedQuery } from '@/hooks/usePaginatedQuery';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { UserPlus, UserSearch } from 'lucide-react';

const SEX_LABELS: Record<string, string> = {
  male: 'male',
  female: 'female',
  other: 'other',
  prefer_not_to_say: 'sex not specified',
};

export default function PatientsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const { profile, primaryRole } = useAuth();
  const { canCreatePatients } = usePermissions();
  const { logActivity } = useActivityLog();

  const logPatientView = (patient: any) =>
    logActivity({
      actionType: 'patient_view',
      entityType: 'patient',
      entityId: patient.id,
      details: { mrn: patient.mrn, name: `${patient.first_name} ${patient.last_name}` },
    });

  // Deep-link: /patients?id=<uuid> -> navigate directly to patient profile
  useEffect(() => {
    const patientId = searchParams.get('id');
    if (patientId) {
      navigate(`/patients/${patientId}`, { replace: true });
    }
  }, [searchParams, navigate]);

  const [searchQuery, setSearchQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<string>('all');
  const [registrationModalOpen, setRegistrationModalOpen] = useState(false);

  // Debounce search query for server-side filtering
  const debouncedSearch = useDebouncedValue(searchQuery, 300);

  // Build filters for the query
  const filters = {
    hospital_id: profile?.hospital_id,
    is_active: true,
    ...(genderFilter !== 'all' && { gender: genderFilter }),
  };

  const {
    data: patients,
    count,
    totalPages,
    currentPage,
    pageSize,
    isLoading,
    error,
    nextPage,
    prevPage,
    goToPage,
  } = usePaginatedQuery({
    table: 'patients',
    select:
      'id, mrn, first_name, last_name, date_of_birth, gender, phone, email, blood_type, is_active, created_at',
    filters,
    searchQuery: debouncedSearch,
    searchColumn: 'first_name,last_name,mrn,phone,email',
    orderBy: { column: 'last_name', ascending: true },
    pageSize: 25,
  });

  // Hospital-wide patient gender statistics (independent of pagination)
  const {
    data: genderStats,
    isError: statsFailed,
    refetch: retryStats,
  } = useQuery({
    queryKey: ['patient-gender-stats', profile?.hospital_id],
    queryFn: async () => {
      const hospitalId = profile?.hospital_id;
      if (!hospitalId) return { male: 0, female: 0, today: 0 };

      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const tomorrowStart = new Date(todayStart);
      tomorrowStart.setDate(tomorrowStart.getDate() + 1);

      const [male, female, today] = await Promise.all([
        supabase
          .from('patients')
          .select('*', { count: 'exact', head: true })
          .eq('hospital_id', hospitalId)
          .eq('is_active', true)
          .eq('gender', 'male'),
        supabase
          .from('patients')
          .select('*', { count: 'exact', head: true })
          .eq('hospital_id', hospitalId)
          .eq('is_active', true)
          .eq('gender', 'female'),
        supabase
          .from('patients')
          .select('*', { count: 'exact', head: true })
          .eq('hospital_id', hospitalId)
          .gte('created_at', todayStart.toISOString())
          .lt('created_at', tomorrowStart.toISOString()),
      ]);

      // A failed count is an error, not a zero.
      const failed = male.error ?? female.error ?? today.error;
      if (failed) throw failed;
      return { male: male.count ?? 0, female: female.count ?? 0, today: today.count ?? 0 };
    },
    enabled: !!profile?.hospital_id,
    staleTime: 5 * 60 * 1000,
  });

  const showRegisterPatient =
    canCreatePatients && primaryRole !== 'doctor' && primaryRole !== 'nurse';
  const canBookAppointment = primaryRole === 'admin' || primaryRole === 'receptionist';

  const isFiltered = searchQuery !== '' || genderFilter !== 'all';
  const people = `${count} ${count === 1 ? 'patient' : 'patients'}`;

  const registerButton = (
    <Button onClick={() => setRegistrationModalOpen(true)}>
      <UserPlus />
      Register patient
    </Button>
  );

  const nameLink = (patient: any) => (
    <Link
      to={`/patients/${patient.id}`}
      className="break-words font-medium hover:underline"
      onClick={(event) => {
        event.stopPropagation();
        logPatientView(patient);
      }}
    >
      {patient.first_name} {patient.last_name}
    </Link>
  );

  const bookButton = (patient: any) =>
    canBookAppointment && (
      <Button
        variant="outline"
        size="sm"
        aria-label={`Book appointment for ${patient.first_name} ${patient.last_name}`}
        onClick={(event) => {
          event.stopPropagation();
          navigate('/appointments', {
            state: {
              patientId: patient.id,
              patientName: `${patient.first_name} ${patient.last_name}`,
            },
          });
        }}
      >
        Book appointment
      </Button>
    );

  const renderList = () => {
    if (error)
      return (
        <DataError
          resource="patients"
          onRetry={() => void queryClient.invalidateQueries({ queryKey: ['patients'] })}
        />
      );
    if (isLoading)
      return (
        <div role="status" aria-label="Loading patients" className="surface divide-y">
          {Array.from({ length: 8 }, (_, index) => (
            <div
              key={index}
              className="flex h-32 flex-col gap-3 px-4 py-4 md:h-14 md:flex-row md:items-center md:gap-6 md:py-0"
            >
              <Skeleton className="h-4 w-2/3 md:flex-1" />
              <Skeleton className="h-4 w-1/2 md:w-24" />
              <Skeleton className="h-9 w-24 md:h-4 md:w-32" />
            </div>
          ))}
        </div>
      );
    if (patients.length === 0)
      return isFiltered ? (
        <EmptyState
          icon={UserSearch}
          className="surface"
          title="No patient matches"
          description="Check the spelling, try the MRN or phone number, or clear the filters."
          action={
            <Button
              variant="outline"
              onClick={() => {
                setSearchQuery('');
                setGenderFilter('all');
              }}
            >
              Clear search and filters
            </Button>
          }
        />
      ) : (
        <EmptyState
          icon={UserPlus}
          className="surface"
          title="No patients yet"
          description="Registered patients appear here."
          action={showRegisterPatient && registerButton}
        />
      );
    return (
      <div className="space-y-4">
        <ul className="surface divide-y md:hidden">
          {(patients as any[]).map((patient) => (
            <li key={patient.id} className="space-y-2 px-4 py-3 text-sm">
              <div>
                {nameLink(patient)}
                <p className="text-muted-foreground">
                  <span className="identifier">{patient.mrn}</span>
                  {`, ${ageAndSex(patient.date_of_birth, SEX_LABELS[patient.gender] ?? patient.gender)}`}
                </p>
                <p className="break-words tabular-nums">
                  {patient.phone || patient.email || 'No contact details'}
                </p>
              </div>
              {bookButton(patient)}
            </li>
          ))}
        </ul>

        <div className="surface hidden md:block">
          <Table scrollLabel="Patients">
            <TableHeader>
              <TableRow>
                <TableHead>Patient</TableHead>
                <TableHead>MRN</TableHead>
                <TableHead>Age and sex</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Blood group</TableHead>
                <TableHead>Registered</TableHead>
                {canBookAppointment && (
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(patients as any[]).map((patient) => (
                <TableRow
                  key={patient.id}
                  className="cursor-pointer"
                  onClick={() => {
                    logPatientView(patient);
                    navigate(`/patients/${patient.id}`);
                  }}
                >
                  <TableCell className="min-w-40">{nameLink(patient)}</TableCell>
                  <TableCell className="identifier whitespace-nowrap">{patient.mrn}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {ageAndSex(patient.date_of_birth, SEX_LABELS[patient.gender] ?? patient.gender)}
                  </TableCell>
                  <TableCell>
                    <p className="whitespace-nowrap tabular-nums">{patient.phone || 'No phone'}</p>
                    {patient.email && (
                      <p className="max-w-48 truncate text-muted-foreground" title={patient.email}>
                        {patient.email}
                      </p>
                    )}
                  </TableCell>
                  <TableCell>{patient.blood_type || '—'}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {formatDay(patient.created_at)}
                  </TableCell>
                  {canBookAppointment && (
                    <TableCell className="text-right">{bookButton(patient)}</TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {totalPages > 1 && (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={goToPage}
            onPrevious={prevPage}
            onNext={nextPage}
            pageSize={pageSize}
            totalCount={count}
          />
        )}
      </div>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Patients"
          description={error ? undefined : isFiltered ? `${people} found` : `${people} on record`}
          descriptionPending={isLoading}
          actions={showRegisterPatient && registerButton}
        />

        <div className="flex flex-wrap items-center gap-3">
          <SearchField
            label="Search patients by name, MRN, phone or email"
            placeholder="Search by name, MRN, phone or email"
            className="min-w-0 flex-1 basis-72"
            value={searchQuery}
            onChange={setSearchQuery}
          />
          <SegmentedControl
            label="Sex"
            value={genderFilter}
            onValueChange={setGenderFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'female', label: 'Female' },
              { value: 'male', label: 'Male' },
              { value: 'other', label: 'Other' },
            ]}
          />
        </div>

        {renderList()}

        {/* Waits for the list above it. Otherwise it would jump when the rows arrive. */}
        {!isLoading && (
          <section aria-labelledby="patient-figures" className="space-y-3">
            <h2 id="patient-figures" className="text-base font-semibold">
              Whole hospital
            </h2>
            <StatGroup>
              {[
                { label: 'Registered today', value: genderStats?.today },
                { label: 'Female patients', value: genderStats?.female },
                { label: 'Male patients', value: genderStats?.male },
              ].map(({ label, value }) => (
                <Stat
                  key={label}
                  label={label}
                  value={
                    <StatValue
                      resource={label}
                      isLoading={!genderStats && !statsFailed}
                      isError={statsFailed}
                      value={value}
                    />
                  }
                />
              ))}
            </StatGroup>
            {statsFailed && (
              <DataError resource="the patient totals" onRetry={() => void retryStats()} />
            )}
          </section>
        )}
      </div>

      <PatientRegistrationModal
        open={registrationModalOpen}
        onOpenChange={setRegistrationModalOpen}
        onSuccess={() => {
          setRegistrationModalOpen(false);
          queryClient.invalidateQueries({ queryKey: ['patients'] });
        }}
      />
    </DashboardLayout>
  );
}
