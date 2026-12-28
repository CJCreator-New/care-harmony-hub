import { useState } from 'react';
import { format } from 'date-fns';
import { ClipboardCheck, TriangleAlert } from 'lucide-react';

import { DataError, displayStat } from '@/components/common/DataStatus';
import { useQueryFailed } from '@/components/lab/useQueryFailed';
import { PrescriptionItemLines } from '@/components/pharmacy/PrescriptionSummary';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/label';
import { SkeletonList } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useClinicalPharmacy } from '@/hooks/useClinicalPharmacy';
import { useDrugUtilizationReview } from '@/hooks/useDrugUtilizationReview';
import { formatCurrency } from '@/lib/currency';

const SEVERITY: Record<string, { label: string; variant: BadgeProps['variant']; rank: number }> = {
  critical: { label: 'Critical', variant: 'destructive', rank: 0 },
  high: { label: 'High severity', variant: 'destructive', rank: 1 },
  medium: { label: 'Medium severity', variant: 'warning', rank: 2 },
  low: { label: 'Low severity', variant: 'secondary', rank: 3 },
};

const words = (value: string) => {
  const text = value.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const nameOf = (patient?: { first_name: string; last_name: string } | null) =>
  patient ? `${patient.first_name} ${patient.last_name}` : 'Name not recorded';

/** Open and most severe first. The rest keep the order they arrived in. */
const byNeed = <T extends { resolved: boolean; severity: string }>(rows: readonly T[]) =>
  [...rows].sort(
    (a, b) =>
      Number(a.resolved) - Number(b.resolved) ||
      (SEVERITY[a.severity]?.rank ?? 4) - (SEVERITY[b.severity]?.rank ?? 4)
  );

function ServiceList({
  resource,
  queryKey,
  rows,
  emptyTitle,
  emptyDescription,
}: {
  resource: string;
  queryKey: string;
  rows: React.ReactNode[] | undefined;
  emptyTitle: string;
  emptyDescription: string;
}) {
  const { profile } = useAuth();
  const { failed, retry } = useQueryFailed([queryKey, profile?.hospital_id]);
  if (failed) return <DataError resource={resource} onRetry={retry} />;
  if (!rows)
    return (
      <div role="status" aria-label={`Loading ${resource}`}>
        <SkeletonList items={5} />
      </div>
    );
  if (!rows.length)
    return (
      <div className="surface">
        <EmptyState icon={ClipboardCheck} title={emptyTitle} description={emptyDescription} />
      </div>
    );
  return <ul className="surface divide-y text-sm">{rows}</ul>;
}

function PatientAndDrug({ patient, prescription }: { patient: any; prescription: any }) {
  const items = prescription?.items?.length
    ? prescription.items
    : prescription?.medication_name
      ? [prescription]
      : [];
  return (
    <div className="min-w-0 flex-1 basis-52">
      <p className="break-words font-medium">{nameOf(patient)}</p>
      <PrescriptionItemLines items={items} />
    </div>
  );
}

/** One row for an intervention or a drug utilisation finding. */
function FindingRow({
  row,
  type,
  onResolve,
  disabled,
}: {
  row: any;
  type: string;
  onResolve: () => void;
  disabled: boolean;
}) {
  const severity = SEVERITY[row.severity];
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 p-4">
      <span className="w-32">
        <Badge variant={severity?.variant ?? 'outline'}>{severity?.label ?? row.severity}</Badge>
      </span>
      <PatientAndDrug patient={row.patients} prescription={row.prescriptions} />
      <div className="min-w-0 flex-1 basis-64 break-words">
        <p className="font-medium">{type}</p>
        {row.description && <p>{row.description}</p>}
        {row.recommendation && (
          <p className="text-muted-foreground">Recommendation: {row.recommendation}</p>
        )}
        <p className="text-muted-foreground">{format(new Date(row.created_at), 'd MMM yyyy')}</p>
      </div>
      <div className="flex w-full sm:w-28 sm:justify-end">
        {row.resolved ? (
          <Badge variant="success">Resolved</Badge>
        ) : (
          <Button variant="outline" size="sm" onClick={onResolve} disabled={disabled}>
            Resolve
            <span className="sr-only">
              {' '}
              {type} for {nameOf(row.patients)}
            </span>
          </Button>
        )}
      </div>
    </li>
  );
}

export function ClinicalServices() {
  const { profile } = useAuth();
  const [interventionToResolve, setInterventionToResolve] = useState<any>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');

  const {
    interventions,
    therapyReviews,
    pendingReviews,
    clinicalStats,
    statsLoading,
    resolveIntervention,
    resolvingIntervention,
  } = useClinicalPharmacy();

  const {
    durFindings,
    durStats,
    statsLoading: durStatsLoading,
    runDURAnalysis,
    resolveDURFinding,
    runningAnalysis,
    resolvingFinding,
  } = useDrugUtilizationReview();
  const { failed: statsFailed } = useQueryFailed(['clinical-pharmacy-stats', profile?.hospital_id]);
  const { failed: pendingFailed } = useQueryFailed([
    'pending-clinical-reviews',
    profile?.hospital_id,
  ]);
  const { failed: durStatsFailed } = useQueryFailed(['dur-statistics', profile?.hospital_id]);

  const closeResolve = () => {
    setInterventionToResolve(null);
    setResolutionNotes('');
  };
  const clinicalStat = (value: number | undefined) =>
    displayStat({ isLoading: statsLoading, isError: statsFailed, value: value ?? 0 });
  const durStat = (value: number | undefined) =>
    displayStat({ isLoading: durStatsLoading, isError: durStatsFailed, value: value ?? 0 });

  return (
    <div className="space-y-6">
      <Tabs defaultValue="pending" className="space-y-4">
        <TabsList>
          <TabsTrigger value="pending">Pending reviews</TabsTrigger>
          <TabsTrigger value="interventions">Interventions</TabsTrigger>
          <TabsTrigger value="dur">Drug utilisation</TabsTrigger>
          <TabsTrigger value="reviews">Therapy reviews</TabsTrigger>
        </TabsList>

        <TabsContent value="pending">
          <ServiceList
            resource="pending reviews"
            queryKey="pending-clinical-reviews"
            emptyTitle="No pending reviews"
            emptyDescription="Prescriptions that still need a drug utilisation review (DUR) show here."
            rows={pendingReviews?.map((review) => (
              <li key={review.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 p-4">
                <PatientAndDrug patient={review.patients} prescription={review} />
                <div className="flex min-w-0 flex-1 basis-44 flex-wrap gap-1">
                  {review.patients?.allergies?.length > 0 && (
                    <Badge variant="destructive">
                      <TriangleAlert aria-hidden="true" />
                      Allergies: {review.patients.allergies.join(', ')}
                    </Badge>
                  )}
                </div>
                <Badge variant="secondary">{words(review.status)}</Badge>
                <div className="flex w-full sm:w-28 sm:justify-end">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => runDURAnalysis(review.id)}
                    disabled={runningAnalysis}
                  >
                    Run DUR
                    <span className="sr-only">
                      {' '}
                      for {nameOf(review.patients)}, {review.medication_name}
                    </span>
                  </Button>
                </div>
              </li>
            ))}
          />
        </TabsContent>

        <TabsContent value="interventions">
          <ServiceList
            resource="clinical interventions"
            queryKey="clinical-interventions"
            emptyTitle="No clinical interventions"
            emptyDescription="Interventions show here once a pharmacist records one."
            rows={
              interventions &&
              byNeed(interventions).map((row) => (
                <FindingRow
                  key={row.id}
                  row={row}
                  type={words(row.intervention_type)}
                  onResolve={() => setInterventionToResolve(row)}
                  disabled={resolvingIntervention}
                />
              ))
            }
          />
        </TabsContent>

        <TabsContent value="dur">
          <ServiceList
            resource="drug utilisation findings"
            queryKey="dur-findings"
            emptyTitle="No drug utilisation findings"
            emptyDescription="Findings show here after a review is run on a prescription."
            rows={
              durFindings &&
              byNeed(durFindings).map((row) => (
                <FindingRow
                  key={row.id}
                  row={row}
                  type={words(row.finding_type)}
                  onResolve={() => resolveDURFinding({ id: row.id })}
                  disabled={resolvingFinding}
                />
              ))
            }
          />
        </TabsContent>

        <TabsContent value="reviews">
          <ServiceList
            resource="therapy reviews"
            queryKey="medication-therapy-reviews"
            emptyTitle="No therapy reviews"
            emptyDescription="Completed medication therapy reviews show here."
            rows={therapyReviews?.map((review) => (
              <li key={review.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 p-4">
                <PatientAndDrug patient={review.patients} prescription={review.prescriptions} />
                <div className="min-w-0 flex-1 basis-52">
                  <p className="font-medium">{words(review.review_type)} review</p>
                  <p className="text-muted-foreground">
                    {format(new Date(review.created_at), 'd MMM yyyy')}
                  </p>
                </div>
                <div className="min-w-0 flex-1 basis-52 break-words">
                  <p>
                    Assessed:{' '}
                    {[
                      review.effectiveness_evaluated && 'effectiveness',
                      review.safety_assessed && 'safety',
                      review.adherence_evaluated && 'adherence',
                    ]
                      .filter(Boolean)
                      .join(', ') || 'nothing recorded'}
                  </p>
                  <p className="text-muted-foreground">
                    {review.recommendations?.length
                      ? `Recommendations: ${review.recommendations.join('; ')}`
                      : 'No recommendations'}
                  </p>
                </div>
              </li>
            ))}
          />
        </TabsContent>
      </Tabs>

      {/* Below a list of unknown length: shown once the list has its height. */}
      {(pendingReviews || pendingFailed) && (
        <StatGroup aria-label="Clinical pharmacy this month">
          <Stat
            label="Interventions"
            value={clinicalStat(clinicalStats?.total_interventions)}
            hint="This month"
          />
          <Stat
            label="Therapy reviews"
            value={clinicalStat(clinicalStats?.therapy_reviews)}
            hint="This month"
          />
          <Stat
            label="Drug utilisation findings"
            value={durStat(durStats?.total_findings)}
            hint={durStats ? `${durStats.unresolved_findings || 0} unresolved` : undefined}
            tone={durStats?.unresolved_findings ? 'warning' : 'neutral'}
          />
          <Stat
            label="Cost savings"
            value={
              durStatsLoading || durStatsFailed
                ? durStat(undefined)
                : formatCurrency(durStats?.cost_savings || 0)
            }
            hint="This month"
          />
        </StatGroup>
      )}

      <Dialog open={!!interventionToResolve} onOpenChange={(open) => !open && closeResolve()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resolve intervention</DialogTitle>
            <DialogDescription>
              {interventionToResolve &&
                `${words(interventionToResolve.intervention_type)} for ${nameOf(interventionToResolve.patients)}. ${interventionToResolve.description ?? ''}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="resolution-notes">Resolution notes</Label>
            <Textarea
              id="resolution-notes"
              placeholder="What was done, and with whom"
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeResolve}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                resolveIntervention({ id: interventionToResolve.id, notes: resolutionNotes });
                closeResolve();
              }}
              loading={resolvingIntervention}
            >
              Mark as resolved
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
