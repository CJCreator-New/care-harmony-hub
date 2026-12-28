import React, { useState, useEffect } from 'react';
import { AIList, AIWorkspace, FigureList, SampleDataNotice } from './AIToolLayout';
import { describeConfidence } from './confidence';
import { DataError } from '@/components/common/DataStatus';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { formatCurrency } from '@/lib/format';
import { useAI, AIUnavailableError } from '@/hooks/useAI';
import { usePatients, type Patient } from '@/lib/hooks/patients';
import { toast } from 'sonner';

interface LengthOfStayPrediction {
  patientId: string;
  predictedDays: number;
  confidence: number;
  riskFactors: string[];
  recommendations: string[];
  modelMetrics: {
    accuracy: number;
    precision: number;
    recall: number;
    f1Score: number;
  };
}

interface ForecastingMetrics {
  averageStay: number;
  medianStay: number;
  outlierRate: number;
  predictionAccuracy: number;
  costSavings: number;
}

/** Sample shares, not measured. */
const STAY_SHARES = [
  { range: '1 to 3 days', share: 45 },
  { range: '4 to 7 days', share: 35 },
  { range: '8 to 14 days', share: 15 },
  { range: 'Over 14 days', share: 5 },
];

export const LengthOfStayForecastingEngine: React.FC = () => {
  const { predictLengthOfStay, isLoading, error, clearError } = useAI({
    purpose: 'length_of_stay',
  });
  const {
    data: patientsData,
    isLoading: patientsLoading,
    isError: patientsError,
    refetch: refetchPatients,
  } = usePatients();
  const patients = patientsData?.patients || [];

  const [selectedPatient, setSelectedPatient] = useState<string>('');
  const [customFactors, setCustomFactors] = useState('');
  const [prediction, setPrediction] = useState<LengthOfStayPrediction | null>(null);
  const [metrics, setMetrics] = useState<ForecastingMetrics | null>(null);
  const [activeTab, setActiveTab] = useState('prediction');

  // Mock data for demonstration - in production this would come from ML models
  const mockMetrics: ForecastingMetrics = {
    averageStay: 5.2,
    medianStay: 4.8,
    outlierRate: 12.5,
    predictionAccuracy: 87.3,
    costSavings: 245000,
  };

  useEffect(() => {
    // Load forecasting metrics on component mount
    setMetrics(mockMetrics);
  }, []);

  const handlePredictStay = async () => {
    if (!selectedPatient) {
      toast.error('Choose a patient');
      return;
    }

    try {
      const patient = patients.find((p: Patient) => p.id === selectedPatient);
      if (!patient) {
        toast.error('Patient not found');
        return;
      }

      const result = await predictLengthOfStay({
        patientData: patient,
        context: customFactors || 'Length of stay forecasting',
      });

      if (result.success && result.data?.forecast) {
        setPrediction(result.data.forecast);
        toast.success('Length of stay prediction completed');
      } else {
        toast.error('Failed to generate prediction');
      }
    } catch (error) {
      toast.error(
        error instanceof AIUnavailableError ? error.message : 'Failed to generate prediction'
      );
      console.error('Prediction error:', error);
    }
  };

  const assessedPatient = patients.find((p: Patient) => p.id === prediction?.patientId);

  // Access is decided by the route policy in @/modules/rbac (admin, doctor), not here.
  return (
    <Tabs value={activeTab} onValueChange={setActiveTab}>
      <TabsList>
        <TabsTrigger value="prediction">Stay prediction</TabsTrigger>
        <TabsTrigger value="analytics">Past stays</TabsTrigger>
        <TabsTrigger value="optimization">Beds and staffing</TabsTrigger>
      </TabsList>

      <TabsContent value="prediction">
        <AIWorkspace
          inputTitle="Choose a patient"
          input={
            <>
              {patientsError ? (
                <DataError resource="patients" onRetry={() => refetchPatients()} />
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="los-patient">Patient</Label>
                  {patientsLoading ? (
                    <Skeleton className="h-10 w-full" />
                  ) : (
                    <Combobox
                      id="los-patient"
                      placeholder="Choose a patient"
                      searchPlaceholder="Name or MRN"
                      emptyMessage="No patient matches. Check the spelling or search by MRN."
                      value={selectedPatient}
                      onValueChange={setSelectedPatient}
                      options={patients.map((patient: Patient) => ({
                        value: patient.id,
                        label: `${patient.first_name} ${patient.last_name}`,
                        detail: patient.mrn,
                      }))}
                    />
                  )}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="los-factors">Additional risk factors (optional)</Label>
                <Textarea
                  id="los-factors"
                  value={customFactors}
                  onChange={(e) => setCustomFactors(e.target.value)}
                  rows={3}
                />
              </div>
              <Button onClick={handlePredictStay} loading={isLoading} disabled={!selectedPatient}>
                Predict Length of Stay
              </Button>
            </>
          }
          resultTitle="Estimated length of stay"
          emptyDescription="The estimated number of days, the risk factors and next steps appear here."
          isLoading={isLoading}
          error={error}
          onDismissError={clearError}
          result={
            prediction && (
              <div className="space-y-5 text-sm">
                <div className="space-y-1">
                  <p className="text-muted-foreground">
                    {assessedPatient
                      ? `${assessedPatient.first_name} ${assessedPatient.last_name}, ${assessedPatient.mrn}`
                      : 'The result does not say which patient it is for.'}
                  </p>
                  <p className="text-lg font-semibold">
                    About {prediction.predictedDays.toFixed(1)} days
                  </p>
                  <p className="text-muted-foreground">
                    {describeConfidence(prediction.confidence)}
                  </p>
                </div>
                <AIList title="Risk factors" items={prediction.riskFactors} />
                <AIList title="Next steps to consider" items={prediction.recommendations} />
                <div>
                  <h3 className="text-sm font-medium">How well the model performs</h3>
                  <FigureList
                    rows={[
                      ['Accuracy', `${(prediction.modelMetrics.accuracy * 100).toFixed(1)}%`],
                      ['Precision', `${(prediction.modelMetrics.precision * 100).toFixed(1)}%`],
                      ['Recall', `${(prediction.modelMetrics.recall * 100).toFixed(1)}%`],
                      ['F1 score', `${(prediction.modelMetrics.f1Score * 100).toFixed(1)}%`],
                    ]}
                  />
                </div>
              </div>
            )
          }
        />
      </TabsContent>

      <TabsContent value="analytics" className="space-y-6">
        <SampleDataNotice>
          Every figure on this tab is a sample. None of them comes from this hospital&apos;s stays.
        </SampleDataNotice>
        {metrics && (
          <StatGroup>
            <Stat label="Average stay" value={metrics.averageStay.toFixed(1)} hint="days, sample" />
            <Stat label="Median stay" value={metrics.medianStay.toFixed(1)} hint="days, sample" />
            <Stat
              label="Prediction accuracy"
              value={`${metrics.predictionAccuracy.toFixed(1)}%`}
              hint="sample"
            />
            <Stat
              label="Annual savings"
              value={formatCurrency(metrics.costSavings, { fractionDigits: 0 })}
              hint="sample"
            />
          </StatGroup>
        )}
        <section aria-labelledby="los-distribution" className="surface p-5">
          <h2 id="los-distribution" className="text-base font-semibold">
            How long patients stay (sample)
          </h2>
          <dl className="mt-3 space-y-3 text-sm">
            {STAY_SHARES.map(({ range, share }) => (
              <div
                key={range}
                className="grid grid-cols-[6rem_minmax(0,1fr)_3rem] items-center gap-3"
              >
                <dt>{range}</dt>
                <dd className="contents">
                  <span aria-hidden="true" className="h-2 rounded-full bg-muted">
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${share}%`, backgroundColor: 'hsl(var(--chart-1))' }}
                    />
                  </span>
                  <span className="text-right tabular-nums">{share}%</span>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </TabsContent>

      <TabsContent value="optimization" className="space-y-6">
        <SampleDataNotice>
          These forecasts are samples. Do not plan beds or shifts with them.
        </SampleDataNotice>
        <div className="grid gap-6 md:grid-cols-2">
          <section aria-labelledby="los-beds" className="surface p-5">
            <h2 id="los-beds" className="text-base font-semibold">
              Bed use, next 7 days (sample)
            </h2>
            <FigureList
              rows={[
                ['Current occupancy', '78%'],
                ['Predicted peak, day 3', '92%'],
                ['Recommended buffer', '15 beds'],
              ]}
            />
          </section>
          <section aria-labelledby="los-staffing" className="surface p-5">
            <h2 id="los-staffing" className="text-base font-semibold">
              Staffing suggestions (sample)
            </h2>
            <FigureList
              rows={[
                ['Nurses, days', '2 more'],
                ['Nurses, nights', '1 more'],
                ['Physicians', 'No change'],
                ['Support staff', '3 more'],
              ]}
            />
          </section>
        </div>
      </TabsContent>
    </Tabs>
  );
};
