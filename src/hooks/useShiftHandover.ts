import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, subDays, subHours } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import type { Tables, TablesInsert } from '@/integrations/supabase/types';
import { useAuth } from '@/contexts/AuthContext';
import { isForLine, isGivenStatus } from '@/components/nurse/medicationDoseGuard';
import { fullName } from '@/components/patients/patientFormat';
import { readBackRecorded } from '@/lib/clinical/criticalResultSafeguard';

export type ShiftType = 'day' | 'evening' | 'night';

/** A shift ends when it is handed over, so the hour before now decides which one it was. */
export function endingShift(now = new Date()): { type: ShiftType; date: string } {
  const during = subHours(now, 1);
  const hour = during.getHours();
  const type = hour >= 7 && hour < 15 ? 'day' : hour >= 15 && hour < 23 ? 'evening' : 'night';
  // The night shift belongs to the day it began, also after midnight.
  return { type, date: format(hour < 7 ? subDays(during, 1) : during, 'yyyy-MM-dd') };
}

export interface CriticalPatient {
  patient_id: string;
  patient_name: string;
  notes: string;
}

export interface HandoverStart {
  criticalPatients: CriticalPatient[];
  tasks: string[];
  /** What could not be read, in words. The nurse must add it by hand. */
  missing: string[];
}

interface Person {
  id: string;
  first_name: string;
  last_name: string;
}

const hour = (iso: string) => format(new Date(iso), 'HH:mm');
const HELD = ['held', 'withheld', 'refused', 'not_given'];
const QUEUE_STATUSES: Tables<'patient_queue'>['status'][] = [
  'waiting',
  'called',
  'in_prep',
  'in_service',
];

async function openTasks(nurseId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('task_assignments')
    .select('title, due_date, patient:patients(id, first_name, last_name)')
    .eq('assigned_to', nurseId)
    .in('status', ['pending', 'in_progress'])
    .order('created_at', { ascending: true })
    .limit(50);
  if (error) throw error;
  const rows = (data ?? []) as unknown as {
    title: string;
    due_date: string | null;
    patient: Person | null;
  }[];
  return rows.map(({ title, due_date, patient }) =>
    [
      title,
      patient && !title.includes(fullName(patient)) && `for ${fullName(patient)}`,
      due_date && `(due ${format(new Date(due_date), 'd MMM, HH:mm')})`,
    ]
      .filter(Boolean)
      .join(' ')
  );
}

/** Doses held or refused in the last 12 hours that nobody has given since. */
async function heldDoses(hospitalId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('medication_administrations')
    .select(
      'id, prescription_id, prescription_item_id, medication_name, dosage, status, notes, administered_at, patient:patients(id, first_name, last_name)'
    )
    .eq('hospital_id', hospitalId)
    .gte('administered_at', subHours(new Date(), 12).toISOString())
    .order('administered_at', { ascending: false })
    .limit(500);
  if (error) throw error;
  const rows = (data ?? []) as unknown as (Tables<'medication_administrations'> & {
    patient: Person | null;
  })[];

  const settled: typeof rows = [];
  const open: string[] = [];
  for (const row of rows) {
    const isSettled = settled.some((later) =>
      isForLine(later, {
        prescriptionId: row.prescription_id ?? '',
        prescriptionItemId: row.prescription_item_id,
        medicationName: row.medication_name,
      })
    );
    if (HELD.includes(row.status) && !isSettled)
      open.push(
        `${row.status === 'refused' ? 'Refused' : 'Held'} dose: ${row.medication_name} ${row.dosage}, ${
          row.patient ? fullName(row.patient) : 'patient not known'
        }, ${hour(row.administered_at)}. ${row.notes ?? ''}`.trim()
      );
    if (HELD.includes(row.status) || isGivenStatus(row.status)) settled.push(row);
  }
  return open;
}

async function criticalResults(hospitalId: string): Promise<CriticalPatient[]> {
  const { data, error } = await supabase
    .from('lab_orders')
    .select('id, test_name, results, patient:patients(id, first_name, last_name)')
    .eq('hospital_id', hospitalId)
    .eq('is_critical', true)
    .neq('status', 'cancelled')
    .gte('updated_at', subHours(new Date(), 72).toISOString())
    .limit(200);
  if (error) throw error;
  const rows = (data ?? []) as unknown as {
    test_name: string;
    results: unknown;
    patient: Person | null;
  }[];
  return rows
    .filter((row) => row.patient && !readBackRecorded(row.results))
    .map((row) => ({
      patient_id: row.patient!.id,
      patient_name: fullName(row.patient!),
      notes: `Critical result not acknowledged yet: ${row.test_name}`,
    }));
}

async function urgentInQueue(hospitalId: string): Promise<CriticalPatient[]> {
  const { data, error } = await supabase
    .from('patient_queue')
    .select('queue_number, priority, status, patient:patients(id, first_name, last_name)')
    .eq('hospital_id', hospitalId)
    .in('priority', ['emergency', 'urgent'])
    .in('status', QUEUE_STATUSES)
    .gte('created_at', subHours(new Date(), 12).toISOString())
    .limit(100);
  if (error) throw error;
  const rows = (data ?? []) as unknown as {
    queue_number: number;
    priority: string;
    status: string;
    patient: Person | null;
  }[];
  return rows
    .filter((row) => row.patient)
    .map((row) => ({
      patient_id: row.patient!.id,
      patient_name: fullName(row.patient!),
      notes: `${row.priority === 'emergency' ? 'Emergency' : 'Urgent'}, token #${row.queue_number}, ${
        row.status === 'in_service' ? 'with the doctor' : 'waiting'
      }`,
    }));
}

/** One line for each patient, however many reasons there are. */
const oneLineEach = (patients: CriticalPatient[]) => {
  const byId = new Map<string, CriticalPatient>();
  for (const patient of patients) {
    const earlier = byId.get(patient.patient_id);
    byId.set(patient.patient_id, {
      ...patient,
      notes: earlier ? `${earlier.notes}. ${patient.notes}` : patient.notes,
    });
  }
  return [...byId.values()];
};

/**
 * What the handover starts with. It is read once for each opening and never again, so that nothing
 * the nurse has typed since can be overwritten.
 */
export function useHandoverStart(openingId: string) {
  const { hospital, profile } = useAuth();
  return useQuery({
    queryKey: ['handover-start', openingId],
    enabled: !!hospital?.id && !!profile?.id,
    staleTime: Infinity,
    gcTime: 0,
    queryFn: async (): Promise<HandoverStart> => {
      const [tasks, held, results, queue] = await Promise.allSettled([
        openTasks(profile!.id),
        heldDoses(hospital!.id),
        criticalResults(hospital!.id),
        urgentInQueue(hospital!.id),
      ]);
      const valueOf = <T>(part: PromiseSettledResult<T[]>) =>
        part.status === 'fulfilled' ? part.value : [];
      return {
        criticalPatients: oneLineEach([...valueOf(results), ...valueOf(queue)]),
        tasks: [...valueOf(held), ...valueOf(tasks)],
        missing: [
          results.status === 'rejected' && 'critical results',
          queue.status === 'rejected' && 'urgent patients in the queue',
          held.status === 'rejected' && 'held doses',
          tasks.status === 'rejected' && 'your open tasks',
        ].filter((part): part is string => !!part),
      };
    },
  });
}

export type Handover = Tables<'shift_handovers'> & {
  outgoing: { first_name: string; last_name: string } | null;
};

/** Handovers that this nurse has not acknowledged yet. */
export function useMyHandovers() {
  const { hospital, profile } = useAuth();
  return useQuery({
    queryKey: ['pending-handovers', profile?.id],
    enabled: !!hospital?.id && !!profile?.id,
    refetchInterval: 30_000,
    queryFn: async (): Promise<Handover[]> => {
      const { data, error } = await supabase
        .from('shift_handovers')
        .select(
          '*, outgoing:profiles!shift_handovers_outgoing_nurse_id_fkey(first_name, last_name)'
        )
        .eq('hospital_id', hospital!.id)
        .eq('incoming_nurse_id', profile!.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as Handover[];
    },
  });
}

export interface NewHandover {
  /** Made when the form opens, so that trying again cannot hand over twice. */
  id: string;
  incomingNurseId: string;
  shift: { type: ShiftType; date: string };
  criticalPatients: CriticalPatient[];
  tasks: string[];
  notes: string;
}

export function useCreateHandover() {
  const { hospital, profile } = useAuth();
  return useMutation({
    mutationFn: async (handover: NewHandover) => {
      if (!hospital?.id || !profile?.id) throw new Error('The profile has not loaded.');
      const row: TablesInsert<'shift_handovers'> = {
        id: handover.id,
        hospital_id: hospital.id,
        outgoing_nurse_id: profile.id,
        incoming_nurse_id: handover.incomingNurseId,
        shift_date: handover.shift.date,
        shift_type: handover.shift.type,
        handover_time: new Date().toISOString(),
        critical_patients: handover.criticalPatients.map((patient) => ({ ...patient })),
        pending_tasks: handover.tasks,
        notes: handover.notes.trim() || null,
        status: 'pending',
      };
      const { error } = await supabase.from('shift_handovers').insert(row);
      if (error && error.code !== '23505') throw error;
    },
  });
}

export function useAcknowledgeHandover() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (handoverId: string) => {
      if (!profile?.id) throw new Error('The profile has not loaded.');
      const { data, error } = await supabase
        .from('shift_handovers')
        .update({ status: 'acknowledged', acknowledged_at: new Date().toISOString() })
        .eq('id', handoverId)
        .eq('incoming_nurse_id', profile.id)
        .eq('status', 'pending')
        .select('id');
      if (error) throw error;
      // The database refuses an update silently: no error, and no row back.
      if (!data?.length) throw new Error('No handover was changed.');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['pending-handovers'] }),
  });
}
