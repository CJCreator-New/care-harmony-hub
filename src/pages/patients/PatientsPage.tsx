import { useEffect, useState } from 'react';
import { UserPlus, UserSearch } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { ScheduleAppointmentModal } from '@/components/appointments/ScheduleAppointmentModal';
import { DataError } from '@/components/common/DataStatus';
import { SearchField } from '@/components/ui/search-field';
import { ageAndSex, fullName } from '@/components/patients/patientFormat';
import { PatientCheckInModal } from '@/components/receptionist/PatientCheckInModal';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/contexts/AuthContext';
import { useActivityLog } from '@/hooks/useActivityLog';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { usePermissions } from '@/hooks/usePermissions';
import { usePatients, type Patient } from '@/lib/hooks/patients';

const PAGE_SIZE = 25;

export default function PatientsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { primaryRole } = useAuth();
  const { canCreatePatients } = usePermissions();
  const { logActivity } = useActivityLog();

  const logPatientView = (patient: Patient) =>
    logActivity({
      actionType: 'patient_view',
      entityType: 'patient',
      entityId: patient.id,
      details: { mrn: patient.mrn, name: fullName(patient) },
    });

  // Deep-link: /patients?id=<uuid> -> navigate directly to patient profile
  useEffect(() => {
    const patientId = searchParams.get('id');
    if (patientId) {
      navigate(`/patients/${patientId}`, { replace: true });
    }
  }, [searchParams, navigate]);

  const [searchQuery, setSearchQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<'all' | Patient['gender']>('all');
  const [isRegistering, setIsRegistering] = useState(false);
  const [checkingIn, setCheckingIn] = useState<Patient | null>(null);
  const [booking, setBooking] = useState<Patient | null>(null);

  // Debounce search query for server-side filtering
  const debouncedSearch = useDebouncedValue(searchQuery, 300);

  const [page, setPage] = useState(1);
  const changeFilter = (change: () => void) => {
    change();
    // Page 3 of the old list may not exist in the new one.
    setPage(1);
  };
  const list = usePatients({
    page,
    limit: PAGE_SIZE,
    search: debouncedSearch,
    gender: genderFilter === 'all' ? undefined : genderFilter,
  });
  const patients = list.data?.patients;
  const count = list.data?.total ?? 0;
  const totalPages = Math.ceil(count / PAGE_SIZE);

  const showRegisterPatient =
    canCreatePatients && primaryRole !== 'doctor' && primaryRole !== 'nurse';
  const canBookAppointment = primaryRole === 'admin' || primaryRole === 'receptionist';

  const isFiltered = searchQuery !== '' || genderFilter !== 'all';
  const people = `${count} ${count === 1 ? 'patient' : 'patients'}`;

  const registerButton = (
    <Button onClick={() => setIsRegistering(true)}>
      <UserPlus />
      Register patient
    </Button>
  );

  const nameLink = (patient: Patient) => (
    <Link
      to={`/patients/${patient.id}`}
      className="break-words font-medium hover:underline"
      onClick={(event) => {
        event.stopPropagation();
        logPatientView(patient);
      }}
    >
      {fullName(patient)}
    </Link>
  );

  /** The patient goes along: neither dialog asks who it is for. */
  const deskButtons = (patient: Patient) => (
    <div className="flex flex-wrap gap-2 md:flex-nowrap md:justify-end">
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Book appointment for ${fullName(patient)}`}
        onClick={(event) => {
          event.stopPropagation();
          setBooking(patient);
        }}
      >
        Book
      </Button>
      <Button
        variant="outline"
        size="sm"
        aria-label={`Check in ${fullName(patient)}`}
        onClick={(event) => {
          event.stopPropagation();
          setCheckingIn(patient);
        }}
      >
        Check in
      </Button>
    </div>
  );

  const renderList = () => {
    if (list.isError) return <DataError resource="patients" onRetry={() => void list.refetch()} />;
    if (!patients)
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
              onClick={() =>
                changeFilter(() => {
                  setSearchQuery('');
                  setGenderFilter('all');
                })
              }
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
          {patients.map((patient) => (
            <li key={patient.id} className="space-y-2 px-4 py-3 text-sm">
              <div>
                {nameLink(patient)}
                <p className="text-muted-foreground">
                  <span className="identifier">{patient.mrn}</span>
                  {`, ${ageAndSex(patient.date_of_birth, patient.gender)}`}
                </p>
                <p className="break-words tabular-nums">
                  {patient.phone || patient.email || 'No contact details'}
                </p>
              </div>
              {canBookAppointment && deskButtons(patient)}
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
                {canBookAppointment && (
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {patients.map((patient) => (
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
                    {ageAndSex(patient.date_of_birth, patient.gender)}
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
                  {canBookAppointment && <TableCell>{deskButtons(patient)}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {totalPages > 1 && (
          <Pagination
            currentPage={page - 1}
            totalPages={totalPages}
            onPageChange={(index) => setPage(index + 1)}
            onPrevious={() => setPage((current) => Math.max(1, current - 1))}
            onNext={() => setPage((current) => Math.min(totalPages, current + 1))}
            pageSize={PAGE_SIZE}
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
          description={
            list.isError ? undefined : isFiltered ? `${people} found` : `${people} on record`
          }
          descriptionPending={!patients && !list.isError}
          actions={showRegisterPatient && registerButton}
        />

        <div className="flex flex-wrap items-center gap-3">
          <SearchField
            label="Search patients by name, MRN or phone"
            placeholder="Search by name, MRN or phone"
            className="min-w-0 flex-1 basis-72"
            value={searchQuery}
            onChange={(term) => changeFilter(() => setSearchQuery(term))}
          />
          <SegmentedControl
            label="Sex"
            value={genderFilter}
            onValueChange={(sex) => changeFilter(() => setGenderFilter(sex))}
            options={[
              { value: 'all', label: 'All' },
              { value: 'female', label: 'Female' },
              { value: 'male', label: 'Male' },
              { value: 'other', label: 'Other' },
            ]}
          />
        </div>

        {renderList()}
      </div>

      <PatientCheckInModal
        open={isRegistering}
        onOpenChange={setIsRegistering}
        start="register"
        onBook={(patient) => {
          setIsRegistering(false);
          setBooking(patient);
        }}
      />
      <PatientCheckInModal
        open={!!checkingIn}
        onOpenChange={(open) => !open && setCheckingIn(null)}
        patientId={checkingIn?.id}
      />
      <ScheduleAppointmentModal
        open={!!booking}
        onOpenChange={(open) => !open && setBooking(null)}
        patient={booking ?? undefined}
      />
    </DashboardLayout>
  );
}
