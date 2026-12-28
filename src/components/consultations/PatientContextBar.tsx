import { differenceInYears } from 'date-fns';
import { TriangleAlert } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import type { VitalSignsEvaluationResult } from '@/modules/vital-signs';
import { describeVitals, news2Variant } from './vitalsSummary';

interface PatientContextBarProps {
  patient?: {
    first_name: string;
    last_name: string;
    mrn: string;
    date_of_birth: string;
    gender: string;
    blood_type?: string | null;
    allergies?: string[] | null;
  };
  vitals?: Record<string, any>;
  evaluation: VitalSignsEvaluationResult | null;
}

/**
 * Who this is, what they react to and how they are now, in view while the doctor writes. It follows
 * the scroll only in a window tall enough to leave room for the form. On a phone the critical flags
 * scroll away with the page: identity, allergies, vitals and NEWS2 take all the height to spare.
 */
export function PatientContextBar({ patient, vitals, evaluation }: PatientContextBarProps) {
  if (!patient) return null;
  const readings = describeVitals(vitals, evaluation);
  const flags = evaluation?.criticalAlert.criticalFlags ?? [];

  return (
    <section
      aria-label="Patient at a glance"
      className="text-sm max-md:contents md:-mx-6 md:space-y-2 md:border-y md:bg-card md:px-6 md:py-2.5 [@media(min-width:48rem)_and_(min-height:44rem)]:sticky [@media(min-width:48rem)_and_(min-height:44rem)]:top-[--header-height] [@media(min-width:48rem)_and_(min-height:44rem)]:z-20"
    >
      <div className="flex flex-wrap items-center gap-x-8 gap-y-1.5 text-sm max-md:-mx-4 max-md:border-y max-md:bg-card max-md:px-4 max-md:py-2.5 max-md:sm:-mx-6 max-md:sm:px-6 [@media(max-width:47.99rem)_and_(min-height:44rem)]:sticky [@media(max-width:47.99rem)_and_(min-height:44rem)]:top-[--header-height] [@media(max-width:47.99rem)_and_(min-height:44rem)]:z-20">
        <p className="min-w-0">
          <span className="text-base font-semibold">
            {patient.first_name} {patient.last_name}
          </span>{' '}
          <span className="text-muted-foreground">
            {differenceInYears(new Date(), new Date(patient.date_of_birth))} y, {patient.gender}
            {patient.blood_type ? `, ${patient.blood_type}` : ''}{' '}
            <span className="identifier">{patient.mrn}</span>
          </span>
        </p>
        {patient.allergies && patient.allergies.length > 0 ? (
          <p className="flex items-start gap-1.5 font-semibold text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>Allergies: {patient.allergies.join(', ')}</span>
          </p>
        ) : (
          <p className="text-muted-foreground">No allergies recorded</p>
        )}
        {readings.length > 0 ? (
          <dl className="flex flex-wrap gap-x-3 gap-y-1 sm:gap-x-4">
            {readings.map((reading) => (
              <div key={reading.label} className="flex items-baseline gap-1">
                <dt className="text-xs text-muted-foreground">{reading.label}</dt>
                <dd className="font-medium tabular-nums">{reading.value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-muted-foreground">No vitals recorded</p>
        )}
        {evaluation && (
          <Badge variant={news2Variant(evaluation.news2.riskLevel)}>
            NEWS2: {evaluation.news2.totalScore} ({evaluation.news2.riskLevel.toUpperCase()})
          </Badge>
        )}
      </div>
      {flags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Critical vital signs">
          {flags.map((flag) => (
            <li key={flag}>
              <Badge variant="destructive">{flag}</Badge>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
