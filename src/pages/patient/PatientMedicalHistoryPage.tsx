// @ts-nocheck
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { PageHeader } from '@/components/ui/page-header';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { DataError } from '@/components/common/DataStatus';
import { formatDate, isUnlinked } from '@/components/patient/patientFormat';
import { UnlinkedSignIn } from '@/components/patient/UnlinkedSignIn';
import { formatPhone } from '@/lib/format/phone';
import { temperatureLabel } from '@/lib/temperatureLabel';
import { User } from 'lucide-react';
import { usePatientProfile, usePatientVitals } from '@/lib/hooks/patients';
import { parseISO, differenceInYears } from 'date-fns';

function Section({ title, note, children }) {
  return (
    <section className="surface min-w-0">
      <div className="border-b px-4 py-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {note && <p className="text-sm text-muted-foreground">{note}</p>}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function Facts({ items }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-x-4 gap-y-3">
      {items
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

function VitalValue({ value, unit }) {
  return (
    <>
      <span className="text-lg font-semibold tabular-nums">{value}</span>{' '}
      <span className="text-muted-foreground">{unit}</span>
    </>
  );
}

export default function PatientMedicalHistoryPage() {
  const { profile, loading: profileLoading, error: profileError, refetch } = usePatientProfile();
  const {
    vitals = [],
    loading: vitalsLoading,
    error: vitalsError,
    refetch: refetchVitals,
  } = usePatientVitals();

  const latestVitals = vitals[0];
  const vitalFacts = latestVitals
    ? [
        [
          'Blood pressure',
          latestVitals.blood_pressure_systolic && latestVitals.blood_pressure_diastolic && (
            <VitalValue
              value={`${latestVitals.blood_pressure_systolic}/${latestVitals.blood_pressure_diastolic}`}
              unit="mmHg"
            />
          ),
        ],
        [
          'Heart rate',
          latestVitals.heart_rate && <VitalValue value={latestVitals.heart_rate} unit="bpm" />,
        ],
        [
          'Temperature',
          latestVitals.temperature && (
            <VitalValue
              value={latestVitals.temperature}
              unit={temperatureLabel(latestVitals.temperature)}
            />
          ),
        ],
        [
          'Oxygen in the blood (O₂ saturation)',
          latestVitals.oxygen_saturation && (
            <VitalValue value={latestVitals.oxygen_saturation} unit="%" />
          ),
        ],
        ['Weight', latestVitals.weight && <VitalValue value={latestVitals.weight} unit="kg" />],
        ['Height', latestVitals.height && <VitalValue value={latestVitals.height} unit="cm" />],
      ]
    : [];

  return (
    <DashboardLayout>
      <div className="space-y-6 text-base">
        <PageHeader
          title="Medical history"
          description="What the hospital has on record for you. Tell the front desk if something is wrong."
          meta={
            profile?.mrn && <span className="identifier text-muted-foreground">{profile.mrn}</span>
          }
        />

        {isUnlinked(vitalsError) ? (
          <UnlinkedSignIn />
        ) : profileLoading ? (
          <div
            className="grid grid-cols-1 gap-4 lg:grid-cols-2"
            role="status"
            aria-label="Loading your medical history"
          >
            <Skeleton className="h-40" />
            <Skeleton className="h-40" />
            <Skeleton className="h-64" />
            <Skeleton className="h-64" />
          </div>
        ) : profile ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Section title="Allergies and conditions">
              <h3 className="text-sm font-normal text-muted-foreground">Known allergies</h3>
              {profile.allergies && profile.allergies.length > 0 ? (
                <ul className="mt-1 flex flex-wrap gap-2">
                  {profile.allergies.map((allergy) => (
                    <li key={allergy} className="max-w-full">
                      <Badge
                        variant="destructive"
                        className="whitespace-normal text-base font-semibold"
                      >
                        {allergy}
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No allergies recorded</p>
              )}

              <h3 className="mt-4 text-sm font-normal text-muted-foreground">
                Long-term (chronic) conditions
              </h3>
              {profile.chronic_conditions && profile.chronic_conditions.length > 0 ? (
                <ul>
                  {profile.chronic_conditions.map((condition) => (
                    <li key={condition} className="break-words">
                      {condition}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No chronic conditions</p>
              )}
            </Section>

            <Section
              title="Latest vital signs"
              note={latestVitals && `Recorded on ${formatDate(latestVitals.recorded_at)}`}
            >
              {vitalsError ? (
                <DataError resource="your vital signs" onRetry={() => void refetchVitals()} />
              ) : vitalsLoading ? (
                <Skeleton className="h-32" role="status" aria-label="Loading your vital signs" />
              ) : latestVitals ? (
                <Facts items={vitalFacts} />
              ) : (
                <p className="text-muted-foreground">No vital signs recorded</p>
              )}
            </Section>

            <Section title="Personal information">
              <Facts
                items={[
                  ['Full name', `${profile.first_name} ${profile.last_name}`],
                  ['Date of birth', formatDate(profile.date_of_birth)],
                  [
                    'Age',
                    `${differenceInYears(new Date(), parseISO(profile.date_of_birth))} years`,
                  ],
                  [
                    'Gender',
                    profile.gender && (
                      <span className="inline-block first-letter:uppercase">
                        {profile.gender.replace(/_/g, ' ')}
                      </span>
                    ),
                  ],
                  ['Blood type', profile.blood_type || 'Not recorded'],
                  ['Phone', formatPhone(profile.phone) || 'No phone'],
                  ['Email', profile.email || 'No email'],
                  [
                    'Address',
                    [profile.address, profile.city, profile.state, profile.zip]
                      .filter(Boolean)
                      .join(', '),
                  ],
                ]}
              />
            </Section>

            <Section title="Emergency contact and insurance">
              <h3 className="text-sm font-semibold">Emergency contact</h3>
              {profile.emergency_contact_name ? (
                <div className="mt-2">
                  <Facts
                    items={[
                      ['Name', profile.emergency_contact_name],
                      ['Relationship', profile.emergency_contact_relationship],
                      ['Phone', formatPhone(profile.emergency_contact_phone)],
                    ]}
                  />
                </div>
              ) : (
                <p className="text-muted-foreground">No emergency contact on file</p>
              )}

              <h3 className="mt-5 text-sm font-semibold">Insurance</h3>
              {profile.insurance_provider ? (
                <div className="mt-2">
                  <Facts
                    items={[
                      ['Provider', profile.insurance_provider],
                      [
                        'Policy number',
                        profile.insurance_policy_number && (
                          <span className="identifier">{profile.insurance_policy_number}</span>
                        ),
                      ],
                      [
                        'Group number',
                        profile.insurance_group_number && (
                          <span className="identifier">{profile.insurance_group_number}</span>
                        ),
                      ],
                    ]}
                  />
                </div>
              ) : (
                <p className="text-muted-foreground">No insurance on file</p>
              )}
            </Section>
          </div>
        ) : profileError ? (
          <div className="space-y-3">
            <DataError resource="your medical history" onRetry={() => void refetch()} />
            <p className="text-muted-foreground">
              If this keeps happening, contact the hospital. Your patient profile may not have been
              created yet.
            </p>
          </div>
        ) : (
          <div className="surface">
            <EmptyState
              icon={User}
              title="No patient profile found"
              description="Your patient profile has not been created yet. Contact the hospital."
            />
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
