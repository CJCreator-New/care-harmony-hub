import { useState } from 'react';
import { format } from 'date-fns';
import { OctagonAlert, ShieldCheck } from 'lucide-react';

import { DataError, DATA_UNAVAILABLE, displayStat } from '@/components/common/DataStatus';
import { SampleTracking } from '@/components/lab/SampleTracking';
import { useQueryFailed } from '@/components/lab/useQueryFailed';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { SkeletonList, SkeletonTable } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/contexts/AuthContext';
import { useQualityControl } from '@/hooks/useQualityControl';
import { useSampleTracking } from '@/hooks/useSampleTracking';

const QC_RESULT: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  pass: { label: 'Passed', variant: 'success' },
  fail: { label: 'Failed', variant: 'destructive' },
  pending: { label: 'Pending', variant: 'secondary' },
};

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

export function LabAutomationPage() {
  const { hospital } = useAuth();
  const { samples, urgentSamples, overdueSamples, error: samplesError } = useSampleTracking();
  const samplesLoading = !samples && !samplesError;
  const {
    qcResults,
    criticalResults,
    qcStatistics,
    pendingCriticalResults,
    acknowledgedCriticalResults,
    isLoading: qualityLoading,
  } = useQualityControl();

  const { failed: qcError, retry: retryQc } = useQueryFailed(['quality-control', hospital?.id]);
  const { failed: criticalError, retry: retryCritical } = useQueryFailed([
    'critical-results',
    hospital?.id,
  ]);

  // Stays true: a later retry must not unmount the lists and the text typed in them.
  const [criticalAnswered, setCriticalAnswered] = useState(false);
  if (!criticalAnswered && (criticalResults || criticalError)) setCriticalAnswered(true);

  const completedSamples = samples?.filter((s) => s.status === 'completed').length;
  const processingSamples = samples?.filter((s) => s.status === 'processing').length;
  const sampleStat = (value: number | undefined) =>
    displayStat({ isLoading: samplesLoading, isError: !!samplesError, value });
  const qcStat = (value: number | undefined) =>
    displayStat({ isLoading: qualityLoading, isError: qcError, value });

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Lab automation"
          description={
            samplesError
              ? 'Sample counts unavailable'
              : samples
                ? `${plural(samples.length, 'sample')}, ${urgentSamples.length} urgent, ${overdueSamples.length} overdue`
                : 'Counting samples'
          }
        />

        <Tabs defaultValue="samples">
          <TabsList>
            <TabsTrigger value="samples">Sample tracking</TabsTrigger>
            <TabsTrigger value="quality">Quality control</TabsTrigger>
          </TabsList>

          {/* The lists wait for this read, so a critical result never pushes them down. */}
          {!criticalAnswered ? (
            <div role="status" aria-label="Loading critical results" className="mt-4">
              <SkeletonTable rows={6} columns={6} />
            </div>
          ) : (
            <>
              {criticalError && (
                <DataError resource="critical results" onRetry={retryCritical} className="mt-4" />
              )}
              {pendingCriticalResults.length > 0 && (
                <Alert variant="destructive" className="mt-4">
                  <OctagonAlert aria-hidden="true" />
                  <AlertDescription>
                    <p className="font-semibold">
                      {plural(pendingCriticalResults.length, 'critical result')}{' '}
                      {pendingCriticalResults.length === 1 ? 'requires' : 'require'} immediate
                      review.
                    </p>
                    <ul className="mt-1 space-y-1">
                      {pendingCriticalResults.map((result) => (
                        <li key={result.id}>
                          {result.test_name}: {result.result_value} {result.unit}
                        </li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}

              <TabsContent value="samples" className="space-y-6">
                <SampleTracking />
                {!samplesLoading && (
                  <StatGroup aria-label="Sample figures">
                    <Stat label="Samples" value={sampleStat(samples?.length)} />
                    <Stat label="In processing" value={sampleStat(processingSamples)} />
                    <Stat label="Completed" value={sampleStat(completedSamples)} />
                    <Stat
                      label="Critical results"
                      value={displayStat({
                        isLoading: qualityLoading,
                        isError: criticalError,
                        value: pendingCriticalResults.length,
                      })}
                      hint={
                        criticalError || qualityLoading
                          ? 'Awaiting review'
                          : `Awaiting review, ${acknowledgedCriticalResults.length} acknowledged`
                      }
                      tone={pendingCriticalResults.length > 0 ? 'critical' : 'neutral'}
                    />
                  </StatGroup>
                )}
              </TabsContent>

              <TabsContent value="quality" className="space-y-6">
                <section aria-labelledby="qc-heading" className="space-y-3">
                  <h2 id="qc-heading" className="text-base font-semibold">
                    Recent control runs
                  </h2>
                  {qcError ? (
                    <DataError resource="control runs" onRetry={retryQc} />
                  ) : !qcResults ? (
                    <SkeletonList />
                  ) : qcResults.length > 0 ? (
                    <ul className="surface divide-y">
                      {qcResults.slice(0, 10).map((qc) => {
                        const technician = (qc as any).technician;
                        const result = QC_RESULT[qc.result] ?? {
                          label: qc.result,
                          variant: 'secondary',
                        };
                        return (
                          <li
                            key={qc.id}
                            className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm"
                          >
                            <div className="min-w-0">
                              <p className="break-words font-medium">{qc.test_type}</p>
                              <p className="text-muted-foreground">
                                Lot <span className="identifier">{qc.control_lot}</span>,{' '}
                                {format(new Date(qc.performed_at), 'd MMM yyyy')}
                                {technician && `, ${technician.first_name} ${technician.last_name}`}
                              </p>
                            </div>
                            <Badge variant={result.variant}>{result.label}</Badge>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div className="surface">
                      <EmptyState
                        icon={ShieldCheck}
                        title="No control runs yet"
                        description="Runs appear here with their lot, date and result."
                      />
                    </div>
                  )}
                </section>

                <StatGroup aria-label="Quality control figures">
                  <Stat
                    label="Pass rate"
                    value={
                      qcStatistics?.totalTests
                        ? `${qcStatistics.passRate.toFixed(1)}%`
                        : DATA_UNAVAILABLE
                    }
                    hint={qcStatistics?.totalTests === 0 ? 'No runs yet' : undefined}
                  />
                  <Stat label="Passed" value={qcStat(qcStatistics?.passedTests)} />
                  <Stat
                    label="Failed"
                    value={qcStat(qcStatistics?.failedTests)}
                    tone={qcStatistics?.failedTests ? 'critical' : 'neutral'}
                  />
                  <Stat label="Pending" value={qcStat(qcStatistics?.pendingTests)} />
                </StatGroup>
              </TabsContent>
            </>
          )}
        </Tabs>
      </div>
    </DashboardLayout>
  );
}

export default LabAutomationPage;
