import { useEffect, useMemo, type ReactNode } from 'react';
import { differenceInYears, format } from 'date-fns';
import { TriangleAlert } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useActivityLog } from '@/hooks/useActivityLog';
import { useDataMasking } from '@/hooks/useDataProtection';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  evaluateVitalSigns,
  fromVitalsRecord,
  hasNews2Parameters,
  type VitalSignsEvaluationResult,
} from '@/modules/vital-signs';
import { LatestResults } from './LabResults';
import { describeVitals, news2Variant } from './vitalsSummary';

interface PatientSidebarProps {
  patient?: {
    id: string;
    first_name: string;
    last_name: string;
    mrn: string;
    date_of_birth: string;
    gender: string;
    allergies?: string[];
    chronic_conditions?: string[];
    current_medications?: any[];
    blood_type?: string;
    phone?: string;
    email?: string;
  };
  vitals?: Record<string, any>;
}

export function PatientSidebar({ patient, vitals }: PatientSidebarProps) {
  const { logActivity } = useActivityLog();
  const { maskData } = useDataMasking();

  const vitalEval: VitalSignsEvaluationResult | null = useMemo(() => {
    const input = fromVitalsRecord(vitals);
    if (!hasNews2Parameters(input)) return null;
    return evaluateVitalSigns(input);
  }, [vitals]);

  useEffect(() => {
    if (patient) {
      // Log patient record access with masked data for audit purposes
      const maskedPatientData = maskData({
        patient_name: `${patient.first_name} ${patient.last_name}`,
        mrn: patient.mrn,
        age: differenceInYears(new Date(), new Date(patient.date_of_birth)),
        gender: patient.gender,
        blood_type: patient.blood_type,
        allergies_count: patient.allergies?.length || 0,
        chronic_conditions_count: patient.chronic_conditions?.length || 0,
        medications_count: patient.current_medications?.length || 0,
      });

      logActivity({
        actionType: 'patient_record_view',
        entityType: 'patient',
        entityId: patient.id,
        details: maskedPatientData,
      });
    }
  }, [patient, logActivity, maskData]);

  // Get task summary for this patient
  const { data: taskSummary, isError: tasksFailed } = useQuery({
    queryKey: ['patient-task-summary', patient?.id],
    queryFn: async () => {
      if (!patient?.id) return null;

      const { data, error } = await supabase
        .from('task_assignments')
        .select('status')
        .eq('patient_id', patient.id);

      if (error) throw error;

      const summary = {
        pending: data.filter((task) => task.status === 'pending').length,
        in_progress: data.filter((task) => task.status === 'in_progress').length,
        completed: data.filter((task) => task.status === 'completed').length,
        total: data.length,
      };

      return summary;
    },
    enabled: !!patient?.id,
  });

  if (!patient) return null;

  const age = differenceInYears(new Date(), new Date(patient.date_of_birth));

  return (
    <section aria-labelledby="patient-details-heading" className="surface divide-y">
      <div className="space-y-2 p-5">
        <h2 id="patient-details-heading" className="text-base font-semibold">
          Patient details
        </h2>
        <dl className="space-y-1 text-sm">
          <Fact label="Born">
            {format(new Date(patient.date_of_birth), 'd MMM yyyy')} ({age} yrs)
          </Fact>
          {patient.phone && <Fact label="Phone">{patient.phone}</Fact>}
          {patient.email && <Fact label="Email">{patient.email}</Fact>}
        </dl>
      </div>

      {vitalEval && (
        <div className="space-y-2 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Triage Vitals & NEWS2</h3>
            <Badge variant={news2Variant(vitalEval.news2.riskLevel)}>
              Score: {vitalEval.news2.totalScore} ({vitalEval.news2.riskLevel.toUpperCase()})
            </Badge>
          </div>

          {(vitalEval.news2.totalScore >= 5 || vitalEval.news2.hasRedFlag) && (
            <p
              role={vitalEval.news2.riskLevel === 'high' ? 'alert' : 'status'}
              className="text-sm text-destructive"
            >
              <span className="font-semibold">NEWS2 {vitalEval.news2.totalScore} response: </span>
              {vitalEval.news2.clinicalResponse}
            </p>
          )}

          {vitalEval.criticalAlert.criticalFlags.length > 0 && (
            <ul className="space-y-1">
              {vitalEval.criticalAlert.criticalFlags.map((flag) => (
                <li
                  key={flag}
                  className="flex items-start gap-1.5 text-sm font-medium text-destructive"
                >
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  {flag}
                </li>
              ))}
            </ul>
          )}

          <dl className="space-y-1 text-sm">
            {describeVitals(vitals, vitalEval).map((reading) => (
              <Fact key={reading.label} label={reading.label}>
                {reading.value}
              </Fact>
            ))}
          </dl>
        </div>
      )}

      <Detail title="Allergies">
        {patient.allergies && patient.allergies.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {patient.allergies.map((allergy) => (
              <Badge key={allergy} variant="destructive">
                {allergy}
              </Badge>
            ))}
          </div>
        ) : (
          'No allergies recorded'
        )}
      </Detail>

      <Detail title="Chronic conditions">
        {patient.chronic_conditions && patient.chronic_conditions.length > 0
          ? patient.chronic_conditions.join(', ')
          : 'None recorded'}
      </Detail>

      <Detail title="Current medications">
        {patient.current_medications && patient.current_medications.length > 0 ? (
          <ul className="space-y-1">
            {patient.current_medications.map((med: any) => (
              <li key={med?.id ?? med?.name ?? String(med)}>
                {typeof med === 'string' ? med : med.name || 'Unknown'}
              </li>
            ))}
          </ul>
        ) : (
          'None recorded'
        )}
      </Detail>

      <div className="space-y-2 p-5">
        <h3 className="text-sm font-semibold">Latest lab results</h3>
        <LatestResults patientId={patient.id} />
      </div>

      <Detail title="Tasks for this patient">
        {taskSummary ? (
          `${taskSummary.pending} pending, ${taskSummary.in_progress} in progress, ${taskSummary.completed} completed`
        ) : tasksFailed ? (
          'Could not load tasks'
        ) : (
          <Skeleton role="status" aria-label="Loading tasks" className="h-5 w-40" />
        )}
      </Detail>
    </section>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-12 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

function Detail({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-1 p-5 text-sm">
      <h3 className="text-sm font-semibold">{title}</h3>
      <div>{children}</div>
    </div>
  );
}
