import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Progress } from '@/components/ui/progress';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { AlertTriangle, Info, TestTube2 } from 'lucide-react';
import { toast } from 'sonner';
import { usePendingLabOrders } from '@/hooks/usePharmacyLabStats';

interface AutomationJob {
  id: string;
  test_name: string;
  patient_name: string;
  progress: number;
  status: 'initializing' | 'processing' | 'verifying' | 'flagged' | 'completed';
  is_critical?: boolean;
}

const STATUS_LABEL: Record<AutomationJob['status'], string> = {
  initializing: 'Waiting',
  processing: 'Processing',
  verifying: 'Verifying',
  flagged: 'Flagged',
  completed: 'Completed',
};

export function LabAutomationPanel() {
  const { hospital, user } = useAuth();
  const navigate = useNavigate();
  const { data: pendingOrders = [] } = usePendingLabOrders();
  const [jobs, setJobs] = useState<AutomationJob[]>([]);
  const [activeSensors, setActiveSensors] = useState({
    temperature: 4.2,
    purity: 99.8,
    throughput: 42,
  });

  useEffect(() => {
    const mappedJobs = pendingOrders.slice(0, 4).map((order: any) => ({
      id: order.id,
      test_name: order.test_name || 'Unknown Test',
      patient_name:
        `${order.patient?.first_name || ''} ${order.patient?.last_name || ''}`.trim() ||
        'Unknown Patient',
      progress:
        order.status === 'pending'
          ? 20
          : order.status === 'collected'
            ? 45
            : order.status === 'in_progress'
              ? 75
              : 100,
      status:
        order.status === 'pending'
          ? 'initializing'
          : order.status === 'collected'
            ? 'processing'
            : order.status === 'in_progress'
              ? 'verifying'
              : 'completed',
      is_critical: Boolean(order.is_critical),
    })) as AutomationJob[];
    setJobs(mappedJobs);

    // Simulate progress updates
    const interval = setInterval(() => {
      setJobs((prev) =>
        prev.map((job) => {
          if (job.status === 'completed') return job;
          if (job.status === 'flagged') return job;

          const newProgress = job.progress + Math.random() * 5;
          let newStatus: AutomationJob['status'] = job.status;

          if (newProgress >= 100) {
            newStatus = 'completed';
            toast.success(`Simulated run finished: ${job.test_name} for ${job.patient_name}`);
          } else if (newProgress > 60) {
            newStatus = 'verifying';
          } else if (newProgress > 10) {
            newStatus = 'processing';
          }

          return {
            ...job,
            progress: Math.min(newProgress, 100),
            status: newStatus,
          };
        })
      );

      // Simulate sensor fluctuations
      setActiveSensors((prev) => ({
        temperature: +(prev.temperature + (Math.random() - 0.5) * 0.1).toFixed(2),
        purity: +(prev.purity + (Math.random() - 0.5) * 0.05).toFixed(2),
        throughput: prev.throughput,
      }));
    }, 3000);

    return () => clearInterval(interval);
  }, [pendingOrders]);

  const handleEscalateCritical = async (job: AutomationJob) => {
    toast.error(`CRITICAL ALERT ESCALATED: ${job.test_name} for ${job.patient_name}`, {
      description: 'Medical Director and Primary Care Physician notified.',
      duration: 8000,
    });

    if (user?.id && hospital?.id) {
      await supabase.from('notifications').insert({
        hospital_id: hospital.id,
        recipient_id: user.id,
        type: 'emergency',
        title: `Critical Lab Alert Escalated: ${job.test_name}`,
        message: `${job.patient_name} requires immediate review.`,
        priority: 'urgent',
        is_read: false,
      });
    }
  };

  return (
    <section aria-labelledby="analyser-heading" className="space-y-4">
      <h2 id="analyser-heading" className="text-base font-semibold">
        Analyser simulation
      </h2>
      <Alert variant="info">
        <Info aria-hidden="true" />
        <AlertDescription>
          No analyser is connected. The progress and readings below are simulated; use the lab
          worklist for the real state of an order.
        </AlertDescription>
      </Alert>

      <div className="surface">
        {jobs.length === 0 ? (
          <EmptyState
            icon={TestTube2}
            title="No open lab orders"
            description="Up to four open orders appear here."
          />
        ) : (
          <ul className="divide-y">
            {jobs.map((job) => (
              <li key={job.id} className="space-y-3 p-4 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words font-medium">{job.test_name}</p>
                    <p className="break-words text-muted-foreground">{job.patient_name}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {job.is_critical && <Badge variant="emergency">Critical</Badge>}
                    <Badge variant="secondary">{STATUS_LABEL[job.status]}</Badge>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <Progress
                    value={job.progress}
                    aria-label={`Simulated progress of ${job.test_name}`}
                    className="h-1.5"
                  />
                  <span className="w-10 shrink-0 text-right tabular-nums text-muted-foreground">
                    {Math.round(job.progress)}%
                  </span>
                </div>

                {job.status === 'flagged' && (
                  <Alert variant="destructive">
                    <AlertTriangle aria-hidden="true" />
                    <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                      Potential critical value detected. Requires manual verification.
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => handleEscalateCritical(job)}
                      >
                        Escalate
                      </Button>
                    </AlertDescription>
                  </Alert>
                )}

                {job.status === 'completed' && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate('/laboratory?tab=results')}
                  >
                    Review results
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <StatGroup aria-label="Simulated readings">
        <Stat label="Cooling system" value={`${activeSensors.temperature} °C`} hint="Simulated" />
        <Stat label="Reagent purity" value={`${activeSensors.purity}%`} hint="Simulated" />
        <Stat
          label="Active load"
          value={jobs.filter((j) => j.status !== 'completed').length}
          hint="Open jobs"
        />
      </StatGroup>
    </section>
  );
}
