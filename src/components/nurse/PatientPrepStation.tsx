import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { DataError } from '@/components/common/DataStatus';
import { CircleAlert, TriangleAlert, Users } from 'lucide-react';
import { TriageChecklist } from './TriageChecklist';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

interface PrepPatient {
  id: string;
  patient_name: string;
  patient_id: string;
  appointment_id: string;
  doctor_name: string;
  wait_time: number;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  checklist_progress: number;
  room_number?: string;
}

export function PatientPrepStation() {
  const { hospital } = useAuth();
  const [patients, setPatients] = useState<PrepPatient[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    fetchPrepPatients();

    // Subscribe to changes in active queue and prep checklists
    const channel = supabase
      .channel('prep-updates')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'patient_prep_checklists',
        },
        () => fetchPrepPatients()
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'appointments',
          filter: `status=eq.checked_in`,
        },
        () => fetchPrepPatients()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const fetchPrepPatients = async () => {
    try {
      // Logic to fetch patients who are checked-in but not yet with a doctor
      const { data, error } = await supabase
        .from('appointments')
        .select(
          `
          id,
          patient_id,
          priority,
          room_number,
          check_in_time,
          patients (first_name, last_name),
          profiles:doctor_id (first_name, last_name),
          patient_prep_checklists (items)
        `
        )
        .eq('status', 'checked_in')
        .eq('hospital_id', hospital?.id);

      if (error) throw error;

      const formatted = data.map((app) => {
        const items = (app.patient_prep_checklists as any)?.[0]?.items || [];
        const completed = items.filter((i: any) => i.completed).length;
        const total = items.length || 10; // default 10 if not started

        return {
          id: app.id,
          appointment_id: app.id,
          patient_id: app.patient_id,
          patient_name: `${(app.patients as any).first_name} ${(app.patients as any).last_name}`,
          doctor_name: app.profiles ? `Dr. ${(app.profiles as any).last_name}` : 'Unassigned',
          wait_time: Math.floor(
            (new Date().getTime() - new Date(app.check_in_time).getTime()) / 60000
          ),
          priority: app.priority as any,
          checklist_progress: Math.round((completed / total) * 100),
          room_number: app.room_number,
        };
      });

      setPatients(formatted);
      setLoadError(false);
    } catch (error) {
      console.error('Error fetching prep patients:', error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  const isOverdue = (patient: PrepPatient) =>
    patient.wait_time > 20 && patient.checklist_progress < 50;
  // Overdue first, then the longest wait; finished checklists last.
  const rank = (patient: PrepPatient) =>
    isOverdue(patient) ? 0 : patient.checklist_progress === 100 ? 2 : 1;
  const sortedPatients = [...patients].sort(
    (a, b) => rank(a) - rank(b) || b.wait_time - a.wait_time
  );

  return (
    <section aria-labelledby="prep-station-title" className="space-y-4">
      <div>
        <h2 id="prep-station-title" className="text-base font-semibold">
          Checked in, prep not finished
        </h2>
        <p className="text-sm text-muted-foreground">
          Work through each checklist, then mark the patient ready for the doctor.
        </p>
      </div>

      {patients.some(isOverdue) && (
        <Alert variant="warning" role="status">
          <TriangleAlert />
          <AlertDescription>
            <strong>Protocol alert:</strong> Some patients have been waiting over 20 minutes with
            minimal triage progress. Consider re-prioritizing prep stations.
          </AlertDescription>
        </Alert>
      )}

      {loadError && (
        <DataError
          resource="the patients in prep"
          onRetry={() => {
            setLoading(true);
            void fetchPrepPatients();
          }}
        />
      )}

      {loading ? (
        <div role="status" aria-label="Loading patients in prep" className="surface divide-y">
          {[0, 1, 2].map((row) => (
            <div key={row} className="space-y-2 p-4">
              <Skeleton className="h-5 w-48 max-w-full" />
              <Skeleton className="h-4 w-64 max-w-full" />
            </div>
          ))}
        </div>
      ) : patients.length === 0 ? (
        !loadError && (
          <div className="surface">
            <EmptyState
              icon={Users}
              title="No patients in the prep station"
              description="New check-ins will appear here."
            />
          </div>
        )
      ) : (
        <ul className="surface divide-y">
          {sortedPatients.map((patient) => (
            <li
              key={patient.id}
              className="grid gap-x-6 gap-y-3 p-4 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-center"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="min-w-0 break-words text-base font-semibold">
                    {patient.patient_name}
                  </h3>
                  {patient.priority === 'urgent' && <Badge variant="urgent">Urgent</Badge>}
                  {patient.priority === 'high' && <Badge variant="outline">High</Badge>}
                </div>
                <p className="text-sm text-muted-foreground">
                  {patient.doctor_name},{' '}
                  {patient.room_number ? `room ${patient.room_number}` : 'no room yet'}
                </p>
                <p
                  className={
                    isOverdue(patient)
                      ? 'flex items-center gap-1 text-sm font-medium text-destructive'
                      : 'text-sm text-muted-foreground'
                  }
                >
                  {isOverdue(patient) && <CircleAlert className="size-4" aria-hidden="true" />}
                  Waiting {patient.wait_time} min
                  {isOverdue(patient) && ', over 20 min'}
                </p>
              </div>

              <div className="space-y-1.5">
                <p className="text-sm tabular-nums">{patient.checklist_progress}% of prep done</p>
                <Progress
                  value={patient.checklist_progress}
                  className="h-1.5"
                  aria-label={`Prep progress for ${patient.patient_name}`}
                />
              </div>

              <Dialog>
                <DialogTrigger asChild>
                  <Button
                    variant="outline"
                    aria-label={`Open checklist for ${patient.patient_name}`}
                  >
                    Open checklist
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Triage checklist</DialogTitle>
                    <DialogDescription>
                      <span className="font-semibold text-foreground">{patient.patient_name}</span>,{' '}
                      {patient.doctor_name}
                    </DialogDescription>
                  </DialogHeader>
                  <TriageChecklist
                    patientId={patient.patient_id}
                    appointmentId={patient.appointment_id}
                    onComplete={() => fetchPrepPatients()}
                  />
                </DialogContent>
              </Dialog>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
