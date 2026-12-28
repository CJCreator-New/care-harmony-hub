import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { PageHeader } from '@/components/ui/page-header';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Progress } from '@/components/ui/progress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { DataError } from '@/components/common/DataStatus';
import { AlertTriangle, Bell, ChevronRight, Plus, Target } from 'lucide-react';
import { SymptomChecker } from '@/components/patient/SymptomChecker';
import { AllergyRecords } from '@/components/patient/AllergyRecords';
import { ImmunizationRecords } from '@/components/patient/ImmunizationRecords';
import { formatDate } from '@/components/patient/patientFormat';
import { UnlinkedSignIn } from '@/components/patient/UnlinkedSignIn';
import {
  useHealthMonitoring,
  VitalSign,
  HealthMetric,
  HealthGoal,
} from '@/hooks/useHealthMonitoring';
import { useAuth } from '@/contexts/AuthContext';
import { resolvePatientIdByAuthUserId } from '@/services/identityResolver';
import { format } from 'date-fns';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';

const VITAL_SIGNS_CONFIG = [
  { type: 'blood_pressure', name: 'Blood pressure', unit: 'mmHg' },
  { type: 'heart_rate', name: 'Heart rate', unit: 'bpm' },
  { type: 'temperature', name: 'Temperature', unit: '°F' },
  { type: 'weight', name: 'Weight', unit: 'lbs' },
  { type: 'blood_glucose', name: 'Blood glucose (sugar)', unit: 'mg/dL' },
  { type: 'oxygen_saturation', name: 'Oxygen saturation', unit: '%' },
];

const HEALTH_METRICS_CONFIG = [
  { type: 'steps', name: 'Daily steps', unit: 'steps' },
  { type: 'sleep_hours', name: 'Sleep hours', unit: 'hours' },
  { type: 'water_intake', name: 'Water intake', unit: 'oz' },
  { type: 'calories_burned', name: 'Calories burned', unit: 'cal' },
  { type: 'mood', name: 'Mood', unit: '/10' },
  { type: 'pain_level', name: 'Pain level', unit: '/10' },
  { type: 'energy_level', name: 'Energy level', unit: '/10' },
];

const ALERT_VARIANT = { high: 'destructive', medium: 'warning', low: 'info' } as const;

const inWords = (value: string) => {
  const text = value.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const dateTime = (iso: string) => format(new Date(iso), 'd MMM yyyy, HH:mm');

const goalPercent = (goal: HealthGoal) =>
  Math.min((goal.current_value / goal.target_value) * 100, 100);

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="surface min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-3">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function GoalList({
  goals,
  onProgress,
}: {
  goals: HealthGoal[];
  onProgress?: (goal: HealthGoal, value: number) => void;
}) {
  return (
    <ul className="divide-y">
      {goals.map((goal) => {
        const name = inWords(goal.goal_type);
        const percent = Math.round(goalPercent(goal));
        return (
          <li key={goal.id} className="space-y-3 p-4">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <h3 className="text-base font-semibold">{name}</h3>
                <p className="text-sm text-muted-foreground">
                  Target {goal.target_value} {goal.unit} by {formatDate(goal.deadline)}
                </p>
              </div>
              <Badge variant={goal.status === 'completed' ? 'success' : 'secondary'}>
                {inWords(goal.status)}
              </Badge>
            </div>
            <Progress value={goalPercent(goal)} className="h-2" aria-label={`${name} progress`} />
            <p className="flex flex-wrap justify-between gap-x-4 tabular-nums">
              <span>
                Now {goal.current_value} {goal.unit}
              </span>
              <span>{percent}% complete</span>
            </p>
            {onProgress && goal.status !== 'completed' && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Add 1 to ${name}`}
                  onClick={() => onProgress(goal, goal.current_value + 1)}
                >
                  Add 1
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Mark ${name} complete`}
                  onClick={() => onProgress(goal, goal.target_value)}
                >
                  Mark complete
                </Button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function EnhancedPortalPage() {
  const { profile, hospital } = useAuth();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('overview');
  const [recordVitalOpen, setRecordVitalOpen] = useState(false);
  const [recordMetricOpen, setRecordMetricOpen] = useState(false);
  const [addGoalOpen, setAddGoalOpen] = useState(false);
  const [addAllergyOpen, setAddAllergyOpen] = useState(false);
  const [addImmunizationOpen, setAddImmunizationOpen] = useState(false);
  const [selectedVitalType, setSelectedVitalType] = useState<string>('');
  const [vitalValue, setVitalValue] = useState('');
  const [selectedMetricType, setSelectedMetricType] = useState<string>('');
  const [metricValue, setMetricValue] = useState('');
  const [metricNotes, setMetricNotes] = useState('');
  const [newGoalType, setNewGoalType] = useState<string>('exercise');
  const [newGoalTarget, setNewGoalTarget] = useState('');
  const [newGoalUnit, setNewGoalUnit] = useState('');
  const [newGoalDeadline, setNewGoalDeadline] = useState('');
  const [allergyInput, setAllergyInput] = useState('');
  const [immunizationInput, setImmunizationInput] = useState('');

  const {
    vitalSigns,
    healthMetrics,
    healthGoals,
    healthAlerts,
    isLoading,
    recordVitalSign,
    recordHealthMetric,
    updateGoalProgress,
    resolveAlert,
    getHealthTrendsQueryOptions,
    getVitalSignRanges,
    isVitalSignAbnormal,
    isRecordingVital,
    isRecordingMetric,
  } = useHealthMonitoring();

  const { data: trends30d } = useQuery(getHealthTrendsQueryOptions('30d'));
  const { data: patientRecordId } = useQuery({
    queryKey: ['enhanced-portal-patient-id', profile?.user_id],
    queryFn: async () => {
      if (!profile?.user_id) return null;
      return resolvePatientIdByAuthUserId(profile.user_id);
    },
    enabled: !!profile?.user_id,
  });

  const {
    data: patientMedicalRecords = [],
    isLoading: recordsLoading,
    isError: recordsError,
    refetch: refetchRecords,
  } = useQuery({
    queryKey: ['patient-medical-records', patientRecordId],
    queryFn: async () => {
      if (!patientRecordId) return [];
      const { data, error } = await supabase
        .from('medical_records')
        .select('*')
        .eq('patient_id', patientRecordId)
        .in('record_type', ['allergy', 'immunization'])
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: !!patientRecordId,
  });

  const allergyRecords = useMemo(
    () =>
      patientMedicalRecords
        .filter((r: any) => r.record_type === 'allergy')
        .map((r: any) => ({
          id: r.id,
          allergen: r.title,
          type: (r.data as any)?.type || 'other',
          severity: r.severity || 'moderate',
          reaction: r.description || 'Not specified',
          diagnosed_date: r.onset_date || r.created_at,
        })),
    [patientMedicalRecords]
  );

  const immunizationRecords = useMemo(
    () =>
      patientMedicalRecords
        .filter((r: any) => r.record_type === 'immunization')
        .map((r: any) => ({
          id: r.id,
          vaccine_name: r.title,
          date_administered: r.onset_date || r.created_at,
          dose_number: (r.data as any)?.dose_number || 1,
          total_doses: (r.data as any)?.total_doses || 1,
          next_dose_due: (r.data as any)?.next_dose_due,
          administered_by: (r.data as any)?.administered_by || 'Patient reported',
          notes: r.description || '',
        })),
    [patientMedicalRecords]
  );

  const createGoalMutation = useMutation({
    mutationFn: async () => {
      if (!patientRecordId || !newGoalType || !newGoalTarget || !newGoalUnit || !newGoalDeadline) {
        throw new Error('Fill in every goal field');
      }
      const target = Number(newGoalTarget);
      if (!Number.isFinite(target) || target <= 0) {
        throw new Error('Target value must be greater than zero');
      }
      const { error } = await supabase.from('health_goals').insert({
        patient_id: patientRecordId,
        goal_type: newGoalType as any,
        target_value: target,
        current_value: 0,
        unit: newGoalUnit,
        deadline: newGoalDeadline,
        status: 'active',
        progress_percentage: 0,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['health-goals'] });
      setAddGoalOpen(false);
      setNewGoalTarget('');
      setNewGoalUnit('');
      setNewGoalDeadline('');
      toast.success('Health goal created');
    },
    onError: (error: any) => toast.error(error.message || 'Could not create the goal'),
  });

  const createMedicalRecordMutation = useMutation({
    mutationFn: async ({ type, title }: { type: 'allergy' | 'immunization'; title: string }) => {
      if (!patientRecordId || !hospital?.id) throw new Error('Patient context unavailable');
      const { error } = await supabase.from('medical_records').insert({
        hospital_id: hospital.id,
        patient_id: patientRecordId,
        record_type: type,
        title,
        description:
          type === 'allergy' ? 'Patient-reported allergy' : 'Patient-reported immunization',
        status: 'active',
        source: 'patient_portal',
        recorded_by: profile?.id || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['patient-medical-records'] });
      setAllergyInput('');
      setImmunizationInput('');
      setAddAllergyOpen(false);
      setAddImmunizationOpen(false);
      toast.success('Record added');
    },
    onError: (error: any) => toast.error(error.message || 'Could not add the record'),
  });

  const selectedVitalConfig = VITAL_SIGNS_CONFIG.find((c) => c.type === selectedVitalType);
  const selectedMetricConfig = HEALTH_METRICS_CONFIG.find((c) => c.type === selectedMetricType);

  const validateVitalInput = () => {
    if (!selectedVitalType) {
      toast.error('Choose which vital sign you measured');
      return null;
    }
    if (!vitalValue.trim()) {
      toast.error('Enter the value you measured');
      return null;
    }

    if (selectedVitalType === 'blood_pressure') {
      const match = vitalValue.trim().match(/^(\d{2,3})\s*\/\s*(\d{2,3})$/);
      if (!match) {
        toast.error('Use format: systolic/diastolic (e.g. 120/80)');
        return null;
      }
      const systolic = Number(match[1]);
      const diastolic = Number(match[2]);
      if (systolic < 70 || systolic > 220 || diastolic < 40 || diastolic > 140) {
        toast.error('Blood pressure value is out of expected range');
        return null;
      }
      return { numericValue: systolic, note: `BP reading: ${systolic}/${diastolic}` };
    }

    const numeric = Number(vitalValue);
    if (!Number.isFinite(numeric)) {
      toast.error('Enter a number');
      return null;
    }
    if (selectedVitalType === 'heart_rate' && (numeric < 30 || numeric > 230)) {
      toast.error('Heart rate should be between 30 and 230 bpm');
      return null;
    }
    if (selectedVitalType === 'temperature' && (numeric < 90 || numeric > 110)) {
      toast.error('Temperature should be between 90 and 110 °F');
      return null;
    }
    if (selectedVitalType === 'weight' && (numeric <= 0 || numeric > 1500)) {
      toast.error('Enter a valid weight');
      return null;
    }
    return { numericValue: numeric, note: undefined };
  };

  const handleRecordVital = () => {
    if (!patientRecordId) {
      toast.error('Could not record the vital sign', {
        description: 'Your patient record was not found. Refresh the page and try again.',
      });
      return;
    }
    const parsed = validateVitalInput();
    if (!parsed) return;

    recordVitalSign({
      patient_id: patientRecordId,
      type: selectedVitalType as VitalSign['type'],
      value: parsed.numericValue,
      unit: VITAL_SIGNS_CONFIG.find((c) => c.type === selectedVitalType)?.unit || '',
      recorded_by: profile?.id || '',
      notes: parsed.note,
    });

    setSelectedVitalType('');
    setVitalValue('');
    setRecordVitalOpen(false);
  };

  const handleRecordMetric = () => {
    if (!patientRecordId) {
      toast.error('Could not log the entry', {
        description: 'Your patient record was not found. Refresh the page and try again.',
      });
      return;
    }
    if (!selectedMetricType) {
      toast.error('Choose what you want to log');
      return;
    }
    if (!metricValue.trim()) {
      toast.error('Enter a value');
      return;
    }
    const numericMetric = Number(metricValue);
    if (!Number.isFinite(numericMetric)) {
      toast.error('Enter a number');
      return;
    }

    recordHealthMetric({
      patient_id: patientRecordId,
      metric_type: selectedMetricType as HealthMetric['metric_type'],
      value: numericMetric,
      unit: HEALTH_METRICS_CONFIG.find((c) => c.type === selectedMetricType)?.unit || '',
      date: new Date().toISOString().split('T')[0],
      notes: metricNotes,
    });

    setSelectedMetricType('');
    setMetricValue('');
    setMetricNotes('');
    setRecordMetricOpen(false);
  };

  const getLatestVital = (type: string) => {
    return vitalSigns?.find((v) => v.type === type);
  };

  const renderVitalValue = (vital: VitalSign | undefined) => {
    if (!vital) return '--';
    if (vital.type === 'blood_pressure' && vital.notes?.includes('/')) {
      const match = vital.notes.match(/(\d{2,3}\s*\/\s*\d{2,3})/);
      if (match) return `${match[1]} mmHg`;
    }
    return `${vital.value} ${vital.unit}`;
  };

  const getLatestMetric = (type: string) => {
    return healthMetrics?.find((m) => m.metric_type === type);
  };

  // The hook returns no data at all for a query that failed, so a failure is never shown as "none".
  const failed = {
    vitals: !vitalSigns,
    metrics: !healthMetrics,
    goals: !healthGoals,
    alerts: !healthAlerts,
  };
  const retryHealthData = () => {
    for (const key of ['vital-signs', 'health-metrics', 'health-goals', 'health-alerts']) {
      void queryClient.refetchQueries({ queryKey: [key] });
    }
  };

  const openRecordVital = (type = '') => {
    setSelectedVitalType(type);
    setRecordVitalOpen(true);
  };

  /** Only vital signs with a configured range can be judged. Weight has none. */
  const isOutsideRange = (vital: VitalSign) =>
    vital.type in getVitalSignRanges() && isVitalSignAbnormal(vital.type, vital.value);

  const knownVitals = (vitalSigns ?? []).filter((vital) =>
    VITAL_SIGNS_CONFIG.some((config) => config.type === vital.type)
  );

  const vitalRows = (configs: typeof VITAL_SIGNS_CONFIG) => (
    <ul className="divide-y">
      {configs.map((config) => {
        const latest = getLatestVital(config.type);
        return (
          <li key={config.type} className="space-y-2 px-4 py-3">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm text-muted-foreground">{config.name}</p>
                <p className={latest ? 'font-semibold tabular-nums' : 'text-muted-foreground'}>
                  {latest ? renderVitalValue(latest) : 'No recent readings'}
                </p>
                {latest && (
                  <p className="text-sm text-muted-foreground">{dateTime(latest.recorded_at)}</p>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                className="shrink-0"
                aria-label={`Record ${config.name.toLowerCase()}`}
                onClick={() => openRecordVital(config.type)}
              >
                Record
              </Button>
            </div>
            {latest && isOutsideRange(latest) && (
              <Alert variant="destructive">
                <AlertTriangle aria-hidden="true" />
                <AlertDescription className="font-medium">
                  This value is outside normal range. Please consult your healthcare provider.
                </AlertDescription>
              </Alert>
            )}
          </li>
        );
      })}
    </ul>
  );

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="space-y-6" role="status" aria-label="Loading your health data">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-10 w-full max-w-lg" />
          <Skeleton className="h-64 w-full" />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6 text-base">
        <PageHeader
          title="My health portal"
          description="Record your readings, check symptoms and follow your goals"
          actions={
            <>
              <Button variant="outline" onClick={() => setRecordMetricOpen(true)}>
                Log health metric
              </Button>
              <Button onClick={() => openRecordVital()}>
                <Plus aria-hidden="true" />
                Record vital signs
              </Button>
            </>
          }
        />

        {patientRecordId === null && <UnlinkedSignIn />}
        {failed.alerts && <DataError resource="your health alerts" onRetry={retryHealthData} />}
        {healthAlerts && healthAlerts.length > 0 && (
          <div className="space-y-2">
            {healthAlerts.map((alert) => (
              <Alert key={alert.id} variant={ALERT_VARIANT[alert.severity] ?? 'default'}>
                <Bell aria-hidden="true" />
                <AlertTitle className="text-base">{inWords(alert.alert_type)}</AlertTitle>
                <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-base">
                  <span className="min-w-0 basis-60 grow whitespace-pre-wrap break-words">
                    {alert.message || ''}
                  </span>
                  <Button variant="outline" size="sm" onClick={() => resolveAlert(alert.id)}>
                    Mark as read
                  </Button>
                </AlertDescription>
              </Alert>
            ))}
          </div>
        )}

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="vitals">Vital signs</TabsTrigger>
            <TabsTrigger value="records">Medical records</TabsTrigger>
            <TabsTrigger value="symptoms">Symptom checker</TabsTrigger>
            <TabsTrigger value="goals">Health goals</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Section title="Latest vital signs">
              {failed.vitals ? (
                <div className="p-4">
                  <DataError resource="your vital signs" onRetry={retryHealthData} />
                </div>
              ) : (
                vitalRows(VITAL_SIGNS_CONFIG.slice(0, 4))
              )}
            </Section>

            <div className="min-w-0 space-y-4">
              {(failed.goals || (healthGoals && healthGoals.length > 0)) && (
                <Section title="Health goals">
                  {healthGoals ? (
                    <GoalList goals={healthGoals} />
                  ) : (
                    <div className="p-4">
                      <DataError resource="your health goals" onRetry={retryHealthData} />
                    </div>
                  )}
                </Section>
              )}

              <Section title="Daily tracking">
                {failed.metrics ? (
                  <div className="p-4">
                    <DataError resource="your health metrics" onRetry={retryHealthData} />
                  </div>
                ) : (
                  <dl className="divide-y">
                    {HEALTH_METRICS_CONFIG.map((config) => {
                      const latest = getLatestMetric(config.type);
                      return (
                        <div
                          key={config.type}
                          className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-2.5"
                        >
                          <dt>{config.name}</dt>
                          <dd className={latest ? 'tabular-nums' : 'text-muted-foreground'}>
                            {latest ? (
                              <>
                                <span className="font-semibold">
                                  {latest.value} {latest.unit}
                                </span>{' '}
                                <span className="text-sm text-muted-foreground">
                                  {format(new Date(latest.date), 'd MMM')}
                                </span>
                              </>
                            ) : (
                              'Not recorded'
                            )}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                )}
              </Section>
            </div>
          </TabsContent>

          <TabsContent value="vitals" className="space-y-4">
            {failed.vitals ? (
              <DataError resource="your vital signs" onRetry={retryHealthData} />
            ) : (
              <>
                <Section title="Latest readings">{vitalRows(VITAL_SIGNS_CONFIG)}</Section>
                {knownVitals.length > 0 && (
                  <Section title="Earlier readings">
                    <ul className="divide-y">
                      {knownVitals.slice(0, 10).map((vital) => (
                        <li
                          key={vital.id}
                          className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-3"
                        >
                          <div className="min-w-0">
                            <p>{VITAL_SIGNS_CONFIG.find((c) => c.type === vital.type)?.name}</p>
                            <p className="text-sm text-muted-foreground">
                              {dateTime(vital.recorded_at)}
                            </p>
                          </div>
                          <div className="min-w-0 text-right">
                            <p className="font-semibold tabular-nums">{renderVitalValue(vital)}</p>
                            {vital.notes && vital.type !== 'blood_pressure' && (
                              <p className="break-words text-sm text-muted-foreground">
                                {vital.notes}
                              </p>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </Section>
                )}
              </>
            )}
          </TabsContent>

          <TabsContent value="records" className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setAddAllergyOpen(true)}>
                Add allergy
              </Button>
              <Button variant="outline" onClick={() => setAddImmunizationOpen(true)}>
                Add immunization
              </Button>
            </div>
            {recordsError ? (
              <DataError
                resource="your allergy and immunization records"
                onRetry={() => void refetchRecords()}
              />
            ) : recordsLoading ? (
              <Skeleton
                className="h-48 w-full"
                role="status"
                aria-label="Loading your medical records"
              />
            ) : (
              <>
                <AllergyRecords allergies={allergyRecords as any} />
                <ImmunizationRecords immunizations={immunizationRecords as any} />
              </>
            )}
            <Section
              title="Medicines"
              action={
                <Button variant="link" asChild className="-mr-3 px-3">
                  <Link to="/patient/prescriptions">
                    My prescriptions
                    <ChevronRight aria-hidden="true" />
                  </Link>
                </Button>
              }
            >
              <p className="p-4 text-muted-foreground">
                Your medicines, and how to take them, are listed under My prescriptions.
              </p>
            </Section>
          </TabsContent>

          <TabsContent value="symptoms">
            <SymptomChecker />
          </TabsContent>

          <TabsContent value="goals" className="space-y-4">
            <Section
              title="Health goals"
              action={
                <Button variant="outline" size="sm" onClick={() => setAddGoalOpen(true)}>
                  Add goal
                </Button>
              }
            >
              {!healthGoals ? (
                <div className="p-4">
                  <DataError resource="your health goals" onRetry={retryHealthData} />
                </div>
              ) : healthGoals.length > 0 ? (
                <GoalList
                  goals={healthGoals}
                  onProgress={(goal, currentValue) =>
                    updateGoalProgress({ goalId: goal.id, currentValue })
                  }
                />
              ) : (
                <EmptyState
                  icon={Target}
                  title="No health goals yet"
                  description="Add your own goal, or ask your doctor about one at your next visit. Goals set by your care team during consultations will appear here."
                  action={
                    <Button variant="outline" size="sm" asChild>
                      <Link to="/patient/appointments">Book an appointment</Link>
                    </Button>
                  }
                />
              )}
            </Section>

            {trends30d && trends30d.length > 0 && (
              <Section title="Health trends, last 30 days">
                <ul className="divide-y">
                  {trends30d.map((trend) => (
                    <li
                      key={trend.metric}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3"
                    >
                      <span className="min-w-0 break-words">{trend.metric}</span>
                      <span className="flex flex-wrap items-center gap-3 tabular-nums">
                        <span className="font-semibold">{trend.current_value}</span>
                        <span className="text-muted-foreground">
                          {trend.change_percentage > 0 ? '+' : ''}
                          {trend.change_percentage.toFixed(1)}%
                        </span>
                        <Badge
                          variant={
                            trend.trend === 'improving'
                              ? 'success'
                              : trend.trend === 'declining'
                                ? 'destructive'
                                : 'secondary'
                          }
                        >
                          {inWords(trend.trend)}
                        </Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={recordVitalOpen} onOpenChange={setRecordVitalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record vital signs</DialogTitle>
            <DialogDescription>Enter a reading you took yourself.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="vital-type">Vital sign</Label>
              <Select value={selectedVitalType} onValueChange={setSelectedVitalType}>
                <SelectTrigger id="vital-type">
                  <SelectValue placeholder="Choose what you measured" />
                </SelectTrigger>
                <SelectContent>
                  {VITAL_SIGNS_CONFIG.map((config) => (
                    <SelectItem key={config.type} value={config.type}>
                      {config.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="vital-value">
                Value{selectedVitalConfig && ` in ${selectedVitalConfig.unit}`}
              </Label>
              <Input
                id="vital-value"
                type={selectedVitalType === 'blood_pressure' ? 'text' : 'number'}
                inputMode={selectedVitalType === 'blood_pressure' ? 'text' : 'decimal'}
                aria-describedby="vital-value-help"
                value={vitalValue}
                onChange={(e) => setVitalValue(e.target.value)}
              />
              <p id="vital-value-help" className="text-sm text-muted-foreground">
                {selectedVitalType === 'blood_pressure'
                  ? 'Write both numbers, for example 120/80.'
                  : selectedVitalType === 'temperature'
                    ? 'For example 98.6.'
                    : 'Write the number shown on your device.'}
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecordVitalOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleRecordVital}
              disabled={!selectedVitalType || !vitalValue || !patientRecordId}
              loading={isRecordingVital}
            >
              Record vital sign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={recordMetricOpen} onOpenChange={setRecordMetricOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Log health metric</DialogTitle>
            <DialogDescription>Track sleep, steps, pain and other daily numbers.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="metric-type">What to log</Label>
              <Select value={selectedMetricType} onValueChange={setSelectedMetricType}>
                <SelectTrigger id="metric-type">
                  <SelectValue placeholder="Choose one" />
                </SelectTrigger>
                <SelectContent>
                  {HEALTH_METRICS_CONFIG.map((config) => (
                    <SelectItem key={config.type} value={config.type}>
                      {config.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="metric-value">
                Value
                {selectedMetricConfig &&
                  (selectedMetricConfig.unit === '/10'
                    ? ' out of 10'
                    : ` in ${selectedMetricConfig.unit}`)}
              </Label>
              <Input
                id="metric-value"
                type="number"
                inputMode="decimal"
                value={metricValue}
                onChange={(e) => setMetricValue(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="metric-notes">Notes (optional)</Label>
              <Textarea
                id="metric-notes"
                value={metricNotes}
                onChange={(e) => setMetricNotes(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecordMetricOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleRecordMetric}
              disabled={!selectedMetricType || !metricValue || !patientRecordId}
              loading={isRecordingMetric}
            >
              Log metric
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addAllergyOpen} onOpenChange={setAddAllergyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add allergy</DialogTitle>
            <DialogDescription>Enter allergy name to add to your records.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="allergy-name">Allergy</Label>
            <Input
              id="allergy-name"
              value={allergyInput}
              onChange={(e) => setAllergyInput(e.target.value)}
              aria-describedby="allergy-help"
            />
            <p id="allergy-help" className="text-sm text-muted-foreground">
              For example Penicillin.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddAllergyOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!allergyInput.trim()) return toast.error('Enter an allergy first');
                createMedicalRecordMutation.mutate({
                  type: 'allergy',
                  title: allergyInput.trim(),
                });
              }}
              loading={createMedicalRecordMutation.isPending}
            >
              Save allergy
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addImmunizationOpen} onOpenChange={setAddImmunizationOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add immunization</DialogTitle>
            <DialogDescription>
              Enter the vaccine (immunization) name to add to your records.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="immunization-name">Vaccine</Label>
            <Input
              id="immunization-name"
              value={immunizationInput}
              onChange={(e) => setImmunizationInput(e.target.value)}
              aria-describedby="immunization-help"
            />
            <p id="immunization-help" className="text-sm text-muted-foreground">
              For example Influenza vaccine.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddImmunizationOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (!immunizationInput.trim()) return toast.error('Enter an immunization first');
                createMedicalRecordMutation.mutate({
                  type: 'immunization',
                  title: immunizationInput.trim(),
                });
              }}
              loading={createMedicalRecordMutation.isPending}
            >
              Save immunization
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addGoalOpen} onOpenChange={setAddGoalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create health goal</DialogTitle>
            <DialogDescription>Set a personal goal you can track in this portal.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="goal-type">Goal</Label>
              <Select value={newGoalType} onValueChange={setNewGoalType}>
                <SelectTrigger id="goal-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="exercise">Exercise</SelectItem>
                  <SelectItem value="weight_loss">Weight loss</SelectItem>
                  <SelectItem value="blood_pressure">Blood pressure</SelectItem>
                  <SelectItem value="blood_glucose">Blood glucose</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="goal-target">Target value</Label>
                <Input
                  id="goal-target"
                  type="number"
                  inputMode="decimal"
                  value={newGoalTarget}
                  onChange={(e) => setNewGoalTarget(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="goal-unit">Unit</Label>
                <Input
                  id="goal-unit"
                  value={newGoalUnit}
                  onChange={(e) => setNewGoalUnit(e.target.value)}
                  placeholder="mins/day"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="goal-deadline">Deadline</Label>
              <Input
                id="goal-deadline"
                type="date"
                value={newGoalDeadline}
                onChange={(e) => setNewGoalDeadline(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddGoalOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => createGoalMutation.mutate()}
              loading={createGoalMutation.isPending}
            >
              Create goal
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}

export default EnhancedPortalPage;
