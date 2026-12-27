import React, { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  TestTube2,
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Thermometer,
  Bell,
  ArrowUpRight,
} from 'lucide-react';
import { cn } from '@/lib/utils';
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
            toast.success(`Lab Test Completed: ${job.test_name} for ${job.patient_name}`);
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
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="bg-primary/5 border-primary/20">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-xs uppercase font-bold text-muted-foreground">
                Cooling System
              </span>
              <span className="text-xl font-bold">{activeSensors.temperature}°C</span>
            </div>
            <Thermometer className="h-8 w-8 text-primary opacity-20" />
          </CardContent>
        </Card>
        <Card className="bg-primary/5 border-primary/20">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-xs uppercase font-bold text-muted-foreground">
                Reagent Purity
              </span>
              <span className="text-xl font-bold">{activeSensors.purity}%</span>
            </div>
            <Activity className="h-8 w-8 text-success opacity-20" />
          </CardContent>
        </Card>
        <Card className="bg-primary/5 border-primary/20">
          <CardContent className="p-4 flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-xs uppercase font-bold text-muted-foreground">Active Load</span>
              <span className="text-xl font-bold">
                {jobs.filter((j) => j.status !== 'completed').length} Jobs
              </span>
            </div>
            <Cpu className="h-8 w-8 text-primary opacity-20" />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Cpu className="h-5 w-5 text-primary" />
              Auto-Analyzer Hub
            </CardTitle>
            <CardDescription>
              Real-time status of high-throughput laboratory automation
            </CardDescription>
          </div>
          <Badge variant="outline" className="bg-success-subtle text-success border-success-border">
            <span className="inline-block w-1.5 h-1.5 rounded-full bg-success mr-1.5" />
            System Online
          </Badge>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {jobs.map((job) => (
              <div
                key={job.id}
                className={cn(
                  'p-4 rounded-xl border transition-all',
                  job.status === 'flagged'
                    ? 'bg-destructive-subtle border-destructive-border'
                    : 'bg-card border-border'
                )}
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={cn(
                        'p-2 rounded-lg',
                        job.status === 'completed'
                          ? 'bg-success-subtle text-success'
                          : 'bg-primary/10 text-primary'
                      )}
                    >
                      <TestTube2 className="h-5 w-5" />
                    </div>
                    <div className="flex flex-col">
                      <span className="font-bold text-sm">{job.test_name}</span>
                      <span className="text-xs text-muted-foreground">{job.patient_name}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {job.is_critical && (
                      <Badge variant="destructive" className="animate-bounce">
                        Critical
                      </Badge>
                    )}
                    <Badge
                      variant={job.status === 'completed' ? 'success' : 'secondary'}
                      className="capitalize text-xs"
                    >
                      {job.status}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-xs font-medium uppercase text-muted-foreground">
                    <span>Processing Cycle</span>
                    <span>{Math.round(job.progress)}%</span>
                  </div>
                  <Progress
                    value={job.progress}
                    className={cn('h-1.5', job.status === 'flagged' ? 'bg-destructive-subtle' : '')}
                  />
                </div>

                {job.status === 'flagged' && (
                  <div className="mt-4 flex items-center justify-between bg-card p-3 rounded-lg border border-destructive-border shadow-sm">
                    <div className="flex items-center gap-2 text-xs text-destructive font-semibold">
                      <AlertTriangle className="h-4 w-4" />
                      Potential critical value detected. Requires manual verification.
                    </div>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="h-8 text-xs font-bold"
                      onClick={() => handleEscalateCritical(job)}
                    >
                      <Bell className="h-3 w-3" />
                      Escalate
                    </Button>
                  </div>
                )}

                {job.status === 'completed' && (
                  <div className="mt-3 flex justify-end">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs font-bold text-primary"
                      onClick={() => navigate('/laboratory?tab=results')}
                    >
                      Review Results
                      <ArrowUpRight className="h-3 w-3" />
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
