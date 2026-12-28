import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { PageHeader } from '@/components/ui/page-header';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DataError } from '@/components/common/DataStatus';
import { FlaskConical } from 'lucide-react';
import { usePatientLabResults, usePatientProfile } from '@/lib/hooks/patients';
import { PatientStatusBadge } from '@/components/patient/PatientRecordRows';
import { formatDate } from '@/components/patient/patientFormat';
import { NoAccess } from '@/components/patient/NoAccess';
import { hasNoAccess } from '@/lib/hooks/patients/portalAccess';
import {
  ADULT_AGE,
  evaluateLabPanel,
  labPatientContext,
  matchLabPanel,
} from '@/modules/critical-lab-escalation';

type OwnRecord = ReturnType<typeof usePatientProfile>['profile'];
type LabResult = ReturnType<typeof usePatientLabResults>['labResults'][0];

function RangeBadge({ within }: { within: boolean }) {
  return within ? (
    <Badge variant="secondary">Within range</Badge>
  ) : (
    <Badge variant="destructive">Outside range</Badge>
  );
}

/**
 * Values and ranges come from the same panel evaluation the laboratory uses when it enters the
 * result. Tests without a known panel show the range and notes the laboratory typed, nothing more.
 */
function LabResultItem({ result, patient }: { result: LabResult; patient: OwnRecord }) {
  const isCompleted = result.status === 'completed';
  const panel = isCompleted && result.test_name ? matchLabPanel(result.test_name) : null;
  const entered = (result.results as { rawValues?: Parameters<typeof evaluateLabPanel>[1] } | null)
    ?.rawValues;
  const context = labPatientContext(patient, new Date(result.completed_at ?? result.ordered_at));
  const values = panel && entered ? evaluateLabPanel(panel, entered, context).results : [];
  // Most ranges are for adults. A child's value is shown without a verdict that could be wrong.
  const isAdult = (context.ageYears ?? 0) >= ADULT_AGE;

  return (
    <li className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 className="break-words text-base font-semibold">{result.test_name}</h2>
          <p className="text-sm text-muted-foreground">
            {result.test_category && `${result.test_category}. `}
            {result.completed_at
              ? `Result from ${formatDate(result.completed_at)}`
              : `Ordered ${formatDate(result.ordered_at)}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isCompleted && result.is_critical && values.length === 0 && (
            <RangeBadge within={false} />
          )}
          <PatientStatusBadge kind="lab" status={result.status} />
        </div>
      </div>

      {values.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {values.map((value) => (
            <li
              key={value.parameterId}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2"
            >
              <div className="min-w-0">
                <p>
                  {value.name}:{' '}
                  <span className="font-semibold tabular-nums">
                    {value.value} {value.unit}
                  </span>
                </p>
                {isAdult && (
                  <p className="text-sm tabular-nums text-muted-foreground">
                    Reference range: {value.referenceRange}
                  </p>
                )}
              </div>
              {isAdult && <RangeBadge within={value.status === 'normal'} />}
            </li>
          ))}
        </ul>
      )}

      {isCompleted && (result.normal_range || result.result_notes) && (
        <dl className="space-y-2">
          {result.normal_range && (
            <div>
              <dt className="text-sm text-muted-foreground">Reference range</dt>
              <dd className="break-words tabular-nums">{result.normal_range}</dd>
            </div>
          )}
          {result.result_notes && (
            <div>
              <dt className="text-sm text-muted-foreground">Notes from the laboratory</dt>
              <dd className="whitespace-pre-wrap break-words">{result.result_notes}</dd>
            </div>
          )}
        </dl>
      )}
    </li>
  );
}

function LabResultList({
  results,
  emptyTitle,
  emptyDescription,
}: {
  results: LabResult[];
  emptyTitle: string;
  emptyDescription: string;
}) {
  // Already loaded: the results are read with the id of this record.
  const { profile } = usePatientProfile();
  if (results.length === 0) {
    return (
      <div className="surface">
        <EmptyState icon={FlaskConical} title={emptyTitle} description={emptyDescription} />
      </div>
    );
  }
  return (
    <ul className="surface divide-y">
      {results.map((result) => (
        <LabResultItem key={result.id} result={result} patient={profile} />
      ))}
    </ul>
  );
}

export default function PatientLabResultsPage() {
  const { labResults = [], loading: isLoading, error, refetch } = usePatientLabResults();

  const pendingResults = labResults.filter((l) => l.status !== 'completed');
  const completedResults = labResults.filter((l) => l.status === 'completed');

  return (
    <DashboardLayout>
      <div className="space-y-6 text-base">
        <PageHeader
          title="My lab results"
          description="The reference range is the usual range for this test. Ask your doctor what a result means for you."
        />

        {hasNoAccess(error) ? (
          <NoAccess error={error} />
        ) : error ? (
          <DataError resource="your lab results" onRetry={() => void refetch()} />
        ) : isLoading ? (
          <div className="surface divide-y" role="status" aria-label="Loading your lab results">
            {['a', 'b', 'c'].map((key) => (
              <div key={key} className="space-y-3 p-4">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-16 w-full" />
              </div>
            ))}
          </div>
        ) : (
          <Tabs defaultValue="all">
            <TabsList>
              <TabsTrigger value="all">All ({labResults.length})</TabsTrigger>
              <TabsTrigger value="completed">Ready ({completedResults.length})</TabsTrigger>
              <TabsTrigger value="pending">Waiting ({pendingResults.length})</TabsTrigger>
            </TabsList>

            <TabsContent value="all">
              <LabResultList
                results={labResults}
                emptyTitle="No lab results"
                emptyDescription="When your doctor orders a test, it will appear here with its result."
              />
            </TabsContent>
            <TabsContent value="completed">
              <LabResultList
                results={completedResults}
                emptyTitle="No completed results"
                emptyDescription="Your completed lab results will appear here."
              />
            </TabsContent>
            <TabsContent value="pending">
              <LabResultList
                results={pendingResults}
                emptyTitle="No tests waiting"
                emptyDescription="Every test ordered for you has a result."
              />
            </TabsContent>
          </Tabs>
        )}
      </div>
    </DashboardLayout>
  );
}
