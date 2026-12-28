import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useWorkflowOrchestrator, WORKFLOW_EVENT_TYPES } from '@/hooks/useWorkflowOrchestrator';
import { toast } from 'sonner';
import { useEffect } from 'react';
import { subHours } from 'date-fns';

export type QueueStatus = 'waiting' | 'called' | 'in_prep' | 'in_service' | 'completed';
export type PriorityLevel = 'low' | 'normal' | 'high' | 'urgent' | 'emergency';

export interface QueueEntry {
  id: string;
  hospital_id: string;
  patient_id: string;
  appointment_id: string | null;
  queue_number: number;
  priority: PriorityLevel;
  status: QueueStatus;
  department: string | null;
  assigned_to: string | null;
  check_in_time: string;
  called_time: string | null;
  service_start_time: string | null;
  service_end_time: string | null;
  notes: string | null;
  created_at: string;
  // ADR-0012: hybrid orchestration (doctor pull / nurse push).
  // Absent until supabase/migrations/20261113000001 is applied.
  claimed_by_doctor_id?: string | null;
  claimed_at?: string | null;
  assigned_room?: string | null;
  triage_acuity?: 'red' | 'amber' | 'green' | null;
  emergency_bypass?: boolean;
  bypass_rationale?: string | null;
  routed_by?: string | null;
  routed_at?: string | null;
  // Joined data
  patient?: {
    id: string;
    first_name: string;
    last_name: string;
    mrn: string;
    date_of_birth?: string | null;
    gender?: string | null;
    allergies?: string[] | null;
  };
  assigned_staff?: {
    id: string;
    first_name: string;
    last_name: string;
  } | null;
  appointment?: { reason_for_visit: string | null } | null;
  /** Nurse preparation for this visit. A visit has one row; older data may have more. */
  prep?: QueuePrep[] | null;
}

export interface QueuePrep {
  id: string;
  ready_for_doctor: boolean | null;
  vitals_completed: boolean | null;
  completed_at: string | null;
  created_at: string;
  notes: string | null;
}

const isWaitingForDoctor = (status: string | null) => status === 'waiting' || status === 'called';

/**
 * The one rule for "a doctor can see this patient now", for entries from `useActiveQueue`.
 *
 * The patient is still in the waiting room (`waiting` or `called`, not in a consultation or gone)
 * and either the nurse finished preparation for THIS visit, or triage recorded an emergency bypass
 * (ADR-0012: routine intake is skipped). A checklist from an earlier visit never counts.
 */
export function isReadyForDoctor(
  entry: Pick<QueueEntry, 'status' | 'prep' | 'emergency_bypass'> & { notes?: string | null }
): boolean {
  if (!isWaitingForDoctor(entry.status)) return false;
  return isEmergencyBypass(entry) || !!entry.prep?.some((prep) => prep.ready_for_doctor);
}

const PRIORITY_RANK: Record<PriorityLevel, number> = {
  emergency: 4,
  urgent: 3,
  high: 2,
  normal: 1,
  low: 0,
};

/** A patient who must be isolated goes just before "high": they should not sit with others. */
const rankOf = (entry: QueueOrder) =>
  Math.max(PRIORITY_RANK[entry.priority ?? 'normal'], needsIsolation(entry) ? 2.5 : 0);

/** The order patients are seen in: emergency bypass, then priority, then token (ADR-0012 §3). */
export function compareQueueOrder(a: QueueOrder, b: QueueOrder): number {
  return (
    Number(isEmergencyBypass(b)) - Number(isEmergencyBypass(a)) ||
    rankOf(b) - rankOf(a) ||
    a.queue_number - b.queue_number
  );
}

type QueueOrder = Pick<QueueEntry, 'queue_number' | 'emergency_bypass'> & {
  priority: PriorityLevel | null;
  notes?: string | null;
};

const isInWaitingRoom = (status: string | null) =>
  isWaitingForDoctor(status) || status === 'in_prep';

const inSameLine = (a: PeopleAheadEntry, b: PeopleAheadEntry) =>
  a.assigned_to && b.assigned_to
    ? a.assigned_to === b.assigned_to
    : !a.department || !b.department || a.department === b.department;

type PeopleAheadEntry = QueueOrder &
  Pick<QueueEntry, 'id' | 'department' | 'assigned_to'> & { status: QueueStatus | null };

/**
 * How many people will be seen before this patient: those still in the waiting room, in the same
 * line, with an earlier place. The same line is the same doctor when both have one, otherwise the
 * same department. A person whose department or doctor is not known yet is counted, so the number
 * is never too low. It is a count of people, not a promise of time.
 */
export function peopleAhead(entry: PeopleAheadEntry, queue: readonly PeopleAheadEntry[]): number {
  if (!isInWaitingRoom(entry.status)) return 0;
  return queue.filter(
    (other) =>
      other.id !== entry.id &&
      isInWaitingRoom(other.status) &&
      inSameLine(entry, other) &&
      compareQueueOrder(other, entry) < 0
  ).length;
}

/**
 * Start of the queue's day, in the hospital's own time. The six hours before now always count, so
 * a patient who came at 23:50 does not vanish from every screen at midnight.
 */
export function queueDayStart(now = new Date()): string {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  return new Date(Math.min(midnight.getTime(), subHours(now, 6).getTime())).toISOString();
}

export function useQueue(status?: QueueStatus[]) {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['queue', hospital?.id, status],
    queryFn: async () => {
      if (!hospital?.id) return [];

      let query = supabase
        .from('patient_queue')
        .select(
          `
          *,
          patient:patients(id, first_name, last_name, mrn, date_of_birth, gender, allergies),
          appointment:appointments(reason_for_visit),
          assigned_staff:profiles!patient_queue_assigned_to_fkey(id, first_name, last_name),
          prep:patient_prep_checklists!patient_prep_checklists_queue_entry_id_fkey(id, ready_for_doctor, vitals_completed, completed_at, created_at, notes)
        `
        )
        .eq('hospital_id', hospital.id)
        .order('priority', { ascending: false })
        .order('queue_number', { ascending: true });

      if (status && status.length > 0) {
        query = query.in('status', status);
      }

      // Only get today's queue
      query = query.gte('created_at', queueDayStart());

      // Limit to prevent unbounded queries
      query = query.limit(100);

      const { data, error } = await query;

      if (error) throw error;
      // Bypass is sorted here: asking the database to sort on a column it may not have yet
      // would fail the whole queue.
      return ([...(data ?? [])] as unknown as QueueEntry[]).sort(compareQueueOrder);
    },
    enabled: !!hospital?.id,
    staleTime: 30 * 1000, // 30 seconds - queue updates via realtime
    refetchInterval: 30 * 1000, // and still updates when realtime is down
  });
}

export function useActiveQueue() {
  return useQueue(['waiting', 'called', 'in_prep', 'in_service']);
}

export function useAddToQueue() {
  const queryClient = useQueryClient();
  const { hospital, user } = useAuth();

  return useMutation({
    mutationFn: async ({
      patientId,
      appointmentId,
      priority = 'normal',
      department,
      notes,
    }: {
      patientId: string;
      appointmentId?: string;
      priority?: PriorityLevel;
      department?: string;
      notes?: string;
    }) => {
      if (!hospital?.id) throw new Error('No hospital context');

      // Check if patient already has an active queue entry today
      const { data: existingEntry, error: existingError } = await supabase
        .from('patient_queue')
        .select('id, status, queue_number')
        .eq('hospital_id', hospital.id)
        .eq('patient_id', patientId)
        .in('status', ['waiting', 'called', 'in_prep', 'in_service'])
        .gte('created_at', queueDayStart())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingError) throw existingError;
      if (existingEntry) {
        // Patient already in queue, return existing entry
        toast.info(`Patient already in queue - #${existingEntry.queue_number}`);
        return existingEntry as QueueEntry;
      }

      // Get next queue number
      const { data: queueNumber, error: queueError } = await supabase.rpc('get_next_queue_number', {
        p_hospital_id: hospital.id,
      });

      if (queueError) throw queueError;

      const { data, error } = await supabase
        .from('patient_queue')
        .insert({
          hospital_id: hospital.id,
          patient_id: patientId,
          appointment_id: appointmentId,
          queue_number: queueNumber,
          priority: priority,
          department: department,
          notes: notes ?? null,
          status: 'waiting',
        })
        .select()
        .single();

      if (error) throw error;

      // T-89: Audit marker — queue entry created during check-in. `then` is what sends the
      // request; a failed log must not undo the check-in.
      if (user?.id) {
        supabase
          .from('activity_logs')
          .insert({
            user_id: user.id,
            hospital_id: hospital.id,
            action_type: 'checkin_queue_created',
            entity_type: 'patient_queue',
            entity_id: data.id,
            details: {
              patient_id: patientId,
              appointment_id: appointmentId ?? null,
              queue_number: data.queue_number,
              priority,
              department: department ?? null,
            },
          })
          .then(({ error: logError }) => {
            if (logError) console.error('Queue audit entry was not saved');
          });
      }

      return data as QueueEntry;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['queue'] });
      toast.success(`Patient added to queue - #${data.queue_number}`);
    },
    onError: (error: Error) => {
      toast.error(`Failed to add to queue: ${error.message}`);
    },
  });
}

export function useUpdateQueueEntry() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<QueueEntry> & { id: string }) => {
      const { data, error } = await supabase
        .from('patient_queue')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;
      return data as QueueEntry;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['queue'] });
    },
    onError: (error: Error) => {
      toast.error(`Failed to update queue: ${error.message}`);
    },
  });
}

export function useCallNextPatient() {
  const updateQueue = useUpdateQueueEntry();
  const { profile, primaryRole } = useAuth();

  return useMutation({
    mutationFn: async (queueEntryId: string) => {
      return updateQueue.mutateAsync({
        id: queueEntryId,
        status: 'called' as QueueStatus,
        called_time: new Date().toISOString(),
        // Only a doctor takes the patient. A nurse or receptionist calling out a token must not
        // replace the doctor the patient is waiting for.
        ...(primaryRole === 'doctor' && profile?.id ? { assigned_to: profile.id } : {}),
      });
    },
    onSuccess: (data) => {
      toast.success(`Calling patient #${data.queue_number}`);
    },
  });
}

export function useStartService() {
  const updateQueue = useUpdateQueueEntry();

  return useMutation({
    mutationFn: async (queueEntryId: string) => {
      return updateQueue.mutateAsync({
        id: queueEntryId,
        status: 'in_service' as QueueStatus,
        service_start_time: new Date().toISOString(),
      });
    },
    onSuccess: () => {
      toast.success('Service started');
    },
  });
}

export function useCompleteService() {
  const updateQueue = useUpdateQueueEntry();

  return useMutation({
    mutationFn: async (queueEntryId: string) => {
      const entry = await updateQueue.mutateAsync({
        id: queueEntryId,
        status: 'completed' as QueueStatus,
        service_end_time: new Date().toISOString(),
      });

      if (!entry.appointment_id) return { appointmentClosed: true };
      const { data, error } = await supabase
        .from('appointments')
        .update({ status: 'completed' })
        .eq('id', entry.appointment_id)
        .select('id');
      return { appointmentClosed: !error && data.length > 0 };
    },
    onSuccess: ({ appointmentClosed }) => {
      if (appointmentClosed) toast.success('Service completed');
      else toast.warning('Service completed, but the appointment is still open. Close it by hand.');
    },
  });
}

const messageOf = (error: unknown) => (error as { message?: string } | null)?.message ?? '';

/**
 * The claim and route functions come with supabase/migrations/20261113000001. Until it is
 * installed, the same step is done with one conditional update on the live columns. The route
 * function also fails on its `routed_by` reference for a user whose profile id is not the user id.
 */
const isFunctionUnusable = (error: { code?: string; message?: string }) =>
  error.code === 'PGRST202' ||
  error.code === '42883' ||
  (error.code === '23503' && messageOf(error).includes('routed_by'));

/** Marks an emergency bypass in the notes, as check-in does for isolation. */
const BYPASS_NOTE = '[EMERGENCY BYPASS';
const ISOLATION_NOTE = '[ISOLATION REQUIRED]';

export const isEmergencyBypass = (
  entry: Pick<QueueEntry, 'emergency_bypass'> & { notes?: string | null }
) => !!entry.emergency_bypass || !!entry.notes?.includes(BYPASS_NOTE);

export const needsIsolation = (entry: { notes?: string | null }) =>
  !!entry.notes?.includes(ISOLATION_NOTE);

/** What a person wrote at check-in, without the markers. */
export const queueReason = (entry: { notes?: string | null }) =>
  (entry.notes ?? '').replace(/\[(ISOLATION REQUIRED|EMERGENCY BYPASS)[^\]]*\]/g, '').trim();

function queueErrorMessage(error: unknown): string {
  const message = messageOf(error);
  if (message.includes('QUEUE_ENTRY_ALREADY_CLAIMED')) {
    return 'Another clinician just claimed this patient.';
  }
  if (message.includes('QUEUE_ENTRY_NOT_CLAIMABLE')) {
    return 'This patient is no longer free to claim. Refresh the queue.';
  }
  if (message.includes('QUEUE_ENTRY_NOT_ROUTABLE')) {
    return 'This patient has already moved past the waiting queue.';
  }
  if (message.includes('BYPASS_RATIONALE_REQUIRED')) {
    return 'An emergency triage bypass needs a clinical rationale (at least 5 characters).';
  }
  if (message.includes('FORBIDDEN_ROLE')) {
    return 'Your role cannot perform this queue action.';
  }
  return message || 'Queue action failed';
}

/** On-duty doctors in the hospital, for the triage nurse routing selector. */
export function useAvailableDoctors() {
  const { hospital } = useAuth();

  return useQuery({
    queryKey: ['queue-doctors', hospital?.id],
    queryFn: async () => {
      if (!hospital?.id) return [];

      const { data: doctorRoles, error: roleError } = await supabase
        .from('user_roles')
        .select('user_id')
        .eq('hospital_id', hospital.id)
        .eq('role', 'doctor');

      if (roleError) throw roleError;
      const doctorUserIds = (doctorRoles ?? []).map((entry) => entry.user_id);
      if (doctorUserIds.length === 0) return [];

      const { data, error } = await supabase
        .from('profiles')
        .select('id, user_id, first_name, last_name, is_active')
        .eq('hospital_id', hospital.id)
        .eq('is_active', true)
        .in('user_id', doctorUserIds)
        .order('last_name', { ascending: true });

      if (error) throw error;
      return data ?? [];
    },
    enabled: !!hospital?.id,
    staleTime: 60 * 1000,
  });
}

/** ADR-0012: atomic doctor self-claim of the next waiting patient. */
export function useClaimQueuePatient() {
  const queryClient = useQueryClient();
  const { profile } = useAuth();

  return useMutation({
    mutationFn: async (queueEntryId: string) => {
      const { data, error } = await supabase.rpc('claim_queue_patient', {
        p_entry_id: queueEntryId,
      });

      if (!error) return data as unknown as QueueEntry;
      if (!isFunctionUnusable(error) || !profile?.id) throw error;

      // One update with the status in its condition: of two doctors, only one gets a row back.
      const { data: claimed, error: claimError } = await supabase
        .from('patient_queue')
        .update({
          status: 'in_service',
          assigned_to: profile.id,
          service_start_time: new Date().toISOString(),
        })
        .eq('id', queueEntryId)
        .in('status', ['waiting', 'called'])
        .select()
        .maybeSingle();
      if (claimError) throw claimError;
      if (!claimed) throw new Error('QUEUE_ENTRY_ALREADY_CLAIMED');
      return claimed as QueueEntry;
    },
    onSuccess: (entry) => {
      queryClient.invalidateQueries({ queryKey: ['queue'] });
      toast.success(`Patient #${entry.queue_number} claimed`);
    },
    onError: (error: Error) => {
      toast.error(queueErrorMessage(error));
      queryClient.invalidateQueries({ queryKey: ['queue'] });
    },
  });
}

export interface RouteOutcome {
  entry: QueueEntry;
  /** Whether the doctor has a notice now. */
  doctorTold: boolean;
  /** Details that this database cannot keep yet. */
  notSaved: string[];
}

/** ADR-0012: triage nurse push — assign doctor, room, acuity and audited bypass. */
export function useRouteQueuePatient() {
  const queryClient = useQueryClient();
  const { user, hospital } = useAuth();
  const { triggerWorkflow } = useWorkflowOrchestrator();

  return useMutation({
    mutationFn: async (params: {
      queueEntryId: string;
      doctorId: string;
      patientId: string;
      queueNumber?: number;
      /** The notes as they are now, so that a bypass is added to them. */
      notes?: string | null;
      room?: string;
      acuity?: 'red' | 'amber' | 'green';
      emergencyBypass?: boolean;
      bypassRationale?: string;
    }): Promise<RouteOutcome> => {
      const rationale = params.bypassRationale?.trim();
      if (params.emergencyBypass && (rationale?.length ?? 0) < 5)
        throw new Error('BYPASS_RATIONALE_REQUIRED');

      const { data, error } = await supabase.rpc('route_queue_patient', {
        p_entry_id: params.queueEntryId,
        p_doctor_id: params.doctorId,
        p_room: params.room ?? null,
        p_acuity: params.acuity ?? null,
        p_emergency_bypass: params.emergencyBypass ?? false,
        p_bypass_rationale: rationale ?? null,
      });

      let entry = data as unknown as QueueEntry;
      const notSaved: string[] = [];
      if (error) {
        if (!isFunctionUnusable(error)) throw error;
        const { data: routed, error: routeError } = await supabase
          .from('patient_queue')
          .update({
            status: 'called',
            assigned_to: params.doctorId,
            called_time: new Date().toISOString(),
            ...(params.emergencyBypass
              ? {
                  priority: 'emergency' as const,
                  notes: [params.notes, `${BYPASS_NOTE}: ${rationale}]`].filter(Boolean).join(' '),
                }
              : {}),
          })
          .eq('id', params.queueEntryId)
          .in('status', ['waiting', 'called'])
          .select()
          .maybeSingle();
        if (routeError) throw routeError;
        if (!routed) throw new Error('QUEUE_ENTRY_NOT_ROUTABLE');
        entry = routed as QueueEntry;
        if (params.room) notSaved.push('room');
        if (params.acuity) notSaved.push('triage colour');
      }

      if (params.emergencyBypass && user?.id && hospital?.id) {
        const { error: logError } = await supabase.from('activity_logs').insert({
          user_id: user.id,
          hospital_id: hospital.id,
          action_type: 'emergency_triage_bypass',
          entity_type: 'patient_queue',
          entity_id: params.queueEntryId,
          severity: 'warning',
          details: { rationale, doctor_id: params.doctorId, patient_id: params.patientId },
        });
        if (logError) notSaved.push('audit entry for the bypass');
      }

      const { told } = await triggerWorkflow({
        type: WORKFLOW_EVENT_TYPES.PATIENT_READY_FOR_DOCTOR,
        sourceRole: 'nurse',
        patientId: params.patientId,
        data: { doctorId: params.doctorId, queueNumber: params.queueNumber },
        priority: params.emergencyBypass ? 'urgent' : 'high',
      });
      return { entry, doctorTold: told > 0, notSaved };
    },
    onSuccess: ({ entry, doctorTold, notSaved }) => {
      queryClient.invalidateQueries({ queryKey: ['queue'] });
      const missing =
        notSaved.length > 0 ? ` Not saved: ${notSaved.join(', ')}. Tell the doctor yourself.` : '';
      if (doctorTold && !missing)
        toast.success(`#${entry.queue_number} sent to the doctor, who has a notice`);
      else
        toast.warning(
          `#${entry.queue_number} is with the doctor now.${doctorTold ? '' : ' The notice was not sent. Call the doctor.'}${missing}`
        );
    },
    onError: (error: Error) => {
      toast.error(queueErrorMessage(error));
      queryClient.invalidateQueries({ queryKey: ['queue'] });
    },
  });
}

export function useQueueRealtime() {
  const queryClient = useQueryClient();
  const { hospital } = useAuth();

  useEffect(() => {
    if (!hospital?.id) return;

    // One channel per screen: a channel that is already joined takes no more listeners.
    const refresh = () => void queryClient.invalidateQueries({ queryKey: ['queue'] });
    const channel = supabase
      .channel(`queue-changes-${crypto.randomUUID()}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'patient_queue',
          filter: `hospital_id=eq.${hospital.id}`,
        },
        refresh
      )
      // Finished preparation changes the checklist, not the queue row.
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'patient_prep_checklists',
          filter: `hospital_id=eq.${hospital.id}`,
        },
        refresh
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [hospital?.id, queryClient]);
}
