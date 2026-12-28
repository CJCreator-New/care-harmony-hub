import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { format, isValid, parseISO } from 'date-fns';
import {
  Activity,
  ArrowLeft,
  FileText,
  Plus,
  ShieldCheck,
  TriangleAlert,
  User,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { DataError } from '@/components/common/DataStatus';
import { LatestResults } from '@/components/consultations/LabResults';
import { EditPatientModal } from '@/components/patients/EditPatientModal';
import { ageAndSex, formatDay } from '@/components/patients/patientFormat';
import { PatientTimeline } from '@/components/patients/PatientTimeline';
import { canEditRecordLists } from '@/components/patients/useRecordListsEdit';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useGetOrCreateConsultation } from '@/hooks/useConsultations';
import { usePermissions } from '@/hooks/usePermissions';
import { usePatientVitalSigns } from '@/hooks/useVitalSigns';
import { usePatient } from '@/lib/hooks/patients';
import { cn } from '@/lib/utils';
import { temperatureLabel } from '@/lib/temperatureLabel';
import { readRecordLists } from '@/modules/order-safety';

const Facts = ({ facts }: { facts: { label: string; value: ReactNode }[] }) => (
  <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
    {facts.map(({ label, value }) => (
      <div key={label} className="min-w-0">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="break-words">{value || 'Not recorded'}</dd>
      </div>
    ))}
  </dl>
);

export default function PatientProfilePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const permissions = usePermissions();
  const startVisit = useGetOrCreateConsultation();
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [params, setParams] = useSearchParams();

  const { data: patient, isError, refetch } = usePatient(id);
  const {
    data: vitalSigns,
    isError: vitalsError,
    refetch: refetchVitals,
  } = usePatientVitalSigns(id || '');

  const canEditDemographics = permissions.can('patients:write');
  const canCreateConsultation = permissions.can('consultations:write');
  const canEditLists = canEditRecordLists(permissions.actingRole);
  // `?edit=allergies` opens the same dialog, for a nurse whose preparation could not save them.
  const isEditing = editModalOpen || (canEditLists && params.get('edit') === 'allergies');
  const setIsEditing = (open: boolean) => {
    setEditModalOpen(open);
    if (!open && params.has('edit')) setParams({}, { replace: true });
  };

  const openVisit = async () => {
    try {
      const visit = await startVisit.mutateAsync(id!);
      navigate(`/consultations/${visit.id}`);
    } catch {
      // The hook has said why. The button stays for another try.
    }
  };

  const back = (
    <Button variant="ghost" size="sm" className="-ml-3 w-fit" onClick={() => navigate(-1)}>
      <ArrowLeft />
      Back
    </Button>
  );

  if (!patient) {
    return (
      <DashboardLayout>
        <div className="space-y-4">
          {back}
          {isError ? (
            <>
              <PageHeader title="Patient" />
              <DataError resource="this patient" onRetry={() => void refetch()} />
            </>
          ) : patient === null ? (
            <>
              <PageHeader title="Patient" />
              <EmptyState
                icon={User}
                className="surface"
                title="Patient not found"
                description="The link may be wrong, or the record belongs to another hospital."
                action={
                  <Button variant="outline" asChild>
                    <Link to="/patients">Find a patient</Link>
                  </Button>
                }
              />
            </>
          ) : (
            // The key keeps React from turning this box into the allergy line, which then jumps.
            <div key="loading" role="status" aria-label="Loading patient" className="space-y-6">
              <Skeleton className="h-8 w-64 max-w-full" />
              <Skeleton className="h-14" />
              <Skeleton className="h-28" />
              <Skeleton className="h-64" />
            </div>
          )}
        </div>
      </DashboardLayout>
    );
  }

  const name = `${patient.first_name} ${patient.last_name}`;
  const { allergies, allergiesAsked, medicines } = readRecordLists(patient);
  const conditions = patient.chronic_conditions ?? [];

  const renderVitals = () => {
    if (vitalsError)
      return <DataError resource="vital signs" onRetry={() => void refetchVitals()} />;
    if (!vitalSigns)
      return (
        <div role="status" aria-label="Loading vital signs" className="space-y-2">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      );
    if (vitalSigns.length === 0)
      return (
        <EmptyState
          icon={Activity}
          className="surface"
          title="No vitals recorded yet"
          description="Vital signs appear here once a nurse or doctor records them."
        />
      );
    return (
      <ol className="surface divide-y">
        {vitalSigns.map((vs) => {
          const recordedAt = vs.recorded_at ? parseISO(vs.recorded_at) : null;
          const readings = [
            {
              label: 'Blood pressure',
              value:
                vs.blood_pressure_systolic && vs.blood_pressure_diastolic
                  ? `${vs.blood_pressure_systolic}/${vs.blood_pressure_diastolic}`
                  : null,
              unit: 'mmHg',
            },
            { label: 'Heart rate', value: vs.heart_rate, unit: 'bpm' },
            {
              label: 'Temperature',
              value: vs.temperature,
              unit: temperatureLabel(vs.temperature),
            },
            { label: 'O₂ saturation', value: vs.oxygen_saturation, unit: '%' },
            { label: 'Resp. rate', value: vs.respiratory_rate, unit: 'br/min' },
            { label: 'Weight', value: vs.weight, unit: 'kg' },
          ].filter(({ value }) => value);
          return (
            <li key={vs.id} className="space-y-3 px-4 py-4 text-sm">
              <p>
                <span className="font-medium tabular-nums">
                  {recordedAt && isValid(recordedAt)
                    ? format(recordedAt, 'd MMM yyyy, HH:mm')
                    : 'Time not recorded'}
                </span>
                {vs.recorder && (
                  <span className="text-muted-foreground">
                    {`, by ${vs.recorder.first_name} ${vs.recorder.last_name}`}
                  </span>
                )}
              </p>
              <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(8rem,100%),1fr))] gap-x-6 gap-y-3">
                {readings.map(({ label, value, unit }) => (
                  <div key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="tabular-nums">
                      <span className="text-base font-semibold">{value}</span> {unit}
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          );
        })}
      </ol>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <div className="space-y-2">
          {back}
          <PageHeader
            title={name}
            meta={
              <>
                <span className="identifier text-muted-foreground">{patient.mrn}</span>
                {patient.is_active === false && <Badge variant="warning">Inactive</Badge>}
              </>
            }
            description={[
              ageAndSex(patient.date_of_birth, patient.gender?.replace(/_/g, ' ')),
              formatDay(patient.date_of_birth) && `born ${formatDay(patient.date_of_birth)}`,
            ]
              .filter(Boolean)
              .join(', ')}
            actions={
              <>
                {canEditDemographics && (
                  <Button variant="outline" onClick={() => setIsEditing(true)}>
                    Edit details
                  </Button>
                )}
                {canCreateConsultation && (
                  <Button onClick={openVisit} loading={startVisit.isPending}>
                    <Plus />
                    New consultation
                  </Button>
                )}
              </>
            }
          />
        </div>

        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-xl border px-4 py-3',
            allergies.length > 0 ? 'border-destructive-border bg-destructive-subtle' : 'bg-card'
          )}
        >
          {allergies.length > 0 ? (
            <p className="flex min-w-0 items-start gap-2 font-semibold text-destructive">
              <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">Allergies: {allergies.join(', ')}</span>
            </p>
          ) : (
            <p className="text-sm">
              {allergiesAsked
                ? 'No known allergies.'
                : 'No allergies recorded. That is not the same as no known allergies.'}
            </p>
          )}
          {canEditLists && (
            <Button
              variant="outline"
              size="sm"
              className="touch:min-h-11"
              onClick={() => setIsEditing(true)}
            >
              Edit allergies
            </Button>
          )}
        </div>

        <section aria-labelledby="patient-details" className="space-y-3">
          <h2 id="patient-details" className="text-base font-semibold">
            Details
          </h2>
          <div className="surface p-4">
            <Facts
              facts={[
                { label: 'Phone', value: patient.phone },
                { label: 'Email', value: patient.email },
                { label: 'Blood type', value: patient.blood_type },
                { label: 'Long-term conditions', value: conditions.join(', ') },
                ...(canEditLists
                  ? [{ label: 'Medicines taken now', value: medicines.join(', ') }]
                  : []),
                {
                  label: 'Emergency contact',
                  value: (patient.emergency_contact_name || patient.emergency_contact_phone) && (
                    <>
                      {patient.emergency_contact_name}
                      {patient.emergency_contact_relationship &&
                        ` (${patient.emergency_contact_relationship})`}
                      <span className="block">{patient.emergency_contact_phone}</span>
                    </>
                  ),
                },
                { label: 'Registered', value: formatDay(patient.created_at) },
              ]}
            />
          </div>
        </section>

        <Tabs defaultValue="clinical" className="space-y-4">
          <TabsList>
            <TabsTrigger value="clinical">Clinical history</TabsTrigger>
            <TabsTrigger value="vitals">Vitals</TabsTrigger>
            <TabsTrigger value="results">Lab results</TabsTrigger>
            <TabsTrigger value="documents">Documents</TabsTrigger>
            <TabsTrigger value="insurance">Insurance</TabsTrigger>
          </TabsList>

          <TabsContent value="clinical">
            <PatientTimeline patientId={id!} />
          </TabsContent>

          <TabsContent value="vitals">{renderVitals()}</TabsContent>

          <TabsContent value="results">
            <div className="surface p-4">
              <LatestResults patientId={id!} limit={20} />
            </div>
          </TabsContent>

          <TabsContent value="documents">
            <EmptyState
              icon={FileText}
              className="surface"
              title="Documents are on the Documents page"
              description={`Search there for ${patient.mrn} to see what is on file for this patient.`}
              action={
                <Button variant="outline" asChild>
                  <Link to="/documents">Open documents</Link>
                </Button>
              }
            />
          </TabsContent>

          <TabsContent value="insurance">
            {patient.insurance_provider ? (
              <div className="surface p-4">
                <Facts
                  facts={[
                    { label: 'Insurer', value: patient.insurance_provider },
                    {
                      label: 'Policy number',
                      value: patient.insurance_policy_number && (
                        <span className="identifier">{patient.insurance_policy_number}</span>
                      ),
                    },
                    {
                      label: 'Group number',
                      value: patient.insurance_group_number && (
                        <span className="identifier">{patient.insurance_group_number}</span>
                      ),
                    },
                  ]}
                />
              </div>
            ) : (
              <EmptyState
                icon={ShieldCheck}
                className="surface"
                title="No insurance recorded"
                description="Add the insurer and policy number under Edit details."
                action={
                  canEditDemographics && (
                    <Button variant="outline" onClick={() => setIsEditing(true)}>
                      Edit details
                    </Button>
                  )
                }
              />
            )}
          </TabsContent>
        </Tabs>
      </div>

      <EditPatientModal open={isEditing} onOpenChange={setIsEditing} patient={patient} />
    </DashboardLayout>
  );
}
