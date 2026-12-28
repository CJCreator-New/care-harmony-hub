import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Combobox } from '@/components/ui/combobox';
import { EmptyState } from '@/components/ui/empty-state';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DataError } from '@/components/common/DataStatus';
import { CircleCheck, Plus, X } from 'lucide-react';
import {
  useCreateHandover,
  usePendingHandovers,
  useAcknowledgeHandover,
} from '@/hooks/useNurseWorkflow';
import { useActiveQueue } from '@/hooks/useQueue';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { focusFirstInvalid } from './focusFirstInvalid';

interface ShiftHandoverModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: 'create' | 'view';
}

interface CriticalPatient {
  patient_id: string;
  patient_name: string;
  notes: string;
}

interface PendingTask {
  task: string;
  priority: 'low' | 'normal' | 'high' | 'urgent';
}

/** A stable empty list: a new one on every render would restart the effect below without end. */
const NO_QUEUE: never[] = [];

export function ShiftHandoverModal({ open, onOpenChange, mode }: ShiftHandoverModalProps) {
  const { profile, hospital } = useAuth();
  const [shiftType, setShiftType] = useState<string>('day');
  const [criticalPatients, setCriticalPatients] = useState<CriticalPatient[]>([]);
  const [pendingTasks, setPendingTasks] = useState<PendingTask[]>([]);
  const [notes, setNotes] = useState('');
  const [incomingNurseId, setIncomingNurseId] = useState('');
  const [newPatientId, setNewPatientId] = useState('');
  const [newPatientNotes, setNewPatientNotes] = useState('');
  const [newTask, setNewTask] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<'low' | 'normal' | 'high' | 'urgent'>(
    'normal'
  );
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const { data: queue = NO_QUEUE, isError: queueError } = useActiveQueue();
  const {
    handovers: pendingHandovers = [],
    error: handoversError,
    refetch: refetchHandovers,
  } = usePendingHandovers();
  const createHandover = useCreateHandover();
  const acknowledgeHandover = useAcknowledgeHandover();
  const { data: nurses = [], isError: nursesError } = useQuery({
    queryKey: ['handover-nurses', hospital?.id],
    queryFn: async () => {
      if (!hospital?.id) return [];
      const { data: roles, error: rolesError } = await supabase
        .from('user_roles')
        .select('user_id')
        .eq('hospital_id', hospital.id)
        .eq('role', 'nurse');
      if (rolesError) throw rolesError;
      const userIds = (roles || []).map((role) => role.user_id).filter(Boolean);
      if (userIds.length === 0) return [];
      const { data, error } = await supabase
        .from('profiles')
        .select('id, user_id, first_name, last_name')
        .eq('hospital_id', hospital.id as any)
        .in('user_id', userIds);
      if (error) throw error;
      return (data || []).filter((nurse: any) => nurse.id !== profile?.id);
    },
    enabled: !!hospital?.id,
  });

  useEffect(() => {
    if (!open) {
      setCriticalPatients([]);
      setPendingTasks([]);
      setNotes('');
      setIncomingNurseId('');
      setNewPatientId('');
      setNewPatientNotes('');
      setNewTask('');
      setFormErrors({});
      return;
    }

    if (mode === 'create' && queue.length > 0) {
      const criticalFromQueue = queue
        .filter((entry) => entry.priority === 'emergency' || entry.priority === 'urgent')
        .map((entry) => ({
          patient_id: entry.patient?.id || '',
          patient_name:
            `${entry.patient?.first_name || ''} ${entry.patient?.last_name || ''}`.trim() ||
            'Unknown Patient',
          notes: `Priority: ${entry.priority}, Status: ${entry.status}`,
        }));

      setCriticalPatients(criticalFromQueue);

      const queueSummary = `Current queue: ${queue.length} patients. ${queue.filter((p) => p.status === 'waiting').length} waiting, ${queue.filter((p) => p.status === 'called').length} called, ${queue.filter((p) => p.status === 'in_service').length} in service.`;
      const criticalSummary =
        criticalFromQueue.length > 0
          ? `Critical patients: ${criticalFromQueue.map((p) => p.patient_name).join(', ')}.`
          : '';
      setNotes(`${queueSummary}${criticalSummary ? ` ${criticalSummary}` : ''}`);
    }
  }, [open, mode, queue]);

  const handleAddCriticalPatient = () => {
    const queuePatient = queue.find((entry) => entry.patient?.id === newPatientId)?.patient;
    if (!queuePatient) {
      setFormErrors((prev) => ({
        ...prev,
        criticalPatient: 'Select a patient from the active queue.',
      }));
      return;
    }
    setCriticalPatients([
      ...criticalPatients,
      {
        patient_id: queuePatient.id,
        patient_name: `${queuePatient.first_name} ${queuePatient.last_name}`.trim(),
        notes: newPatientNotes.trim(),
      },
    ]);
    setNewPatientId('');
    setNewPatientNotes('');
    setFormErrors((prev) => ({ ...prev, criticalPatient: '' }));
  };

  const handleAddTask = () => {
    if (!newTask.trim()) {
      toast.error('Task description is required');
      return;
    }
    setPendingTasks([...pendingTasks, { task: newTask.trim(), priority: newTaskPriority }]);
    setNewTask('');
    setNewTaskPriority('normal');
  };

  const handleSubmit = async () => {
    if (!profile?.id || !hospital?.id) {
      toast.error('Missing user or hospital context');
      return;
    }

    const nextErrors: Record<string, string> = {};
    if (!incomingNurseId) nextErrors.incomingNurseId = 'Select the receiving nurse.';
    if (!notes.trim() && criticalPatients.length === 0 && pendingTasks.length === 0) {
      nextErrors.content = 'Add notes, critical patients, or pending tasks before submitting.';
    }
    setFormErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      focusFirstInvalid();
      return;
    }

    const handoverNotes = [
      notes.trim(),
      criticalPatients.length
        ? `Critical: ${criticalPatients.map((cp) => `${cp.patient_name}${cp.notes ? ` (${cp.notes})` : ''}`).join('; ')}`
        : '',
      pendingTasks.length
        ? `Pending tasks: ${pendingTasks.map((task) => `${task.task} [${task.priority}]`).join('; ')}`
        : '',
      `Shift: ${shiftType}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      await createHandover.mutateAsync({
        outgoing_nurse_id: profile.id,
        incoming_nurse_id: incomingNurseId,
        shift_date: new Date().toISOString().slice(0, 10),
        shift_type: shiftType,
        notes: handoverNotes,
        pending_tasks: pendingTasks.map((task) => task.task),
        critical_patients: criticalPatients,
        status: 'pending',
        hospital_id: hospital.id,
      } as any);
      toast.success('Handover submitted');
      onOpenChange(false);
    } catch (error: any) {
      toast.error(
        error?.message ? `Failed to submit handover: ${error.message}` : 'Failed to submit handover'
      );
    }
  };

  const handleAcknowledge = async (handoverId: string) => {
    try {
      await acknowledgeHandover.mutateAsync(handoverId);
      toast.success('Handover acknowledged');
    } catch (error: any) {
      toast.error(
        error?.message
          ? `Failed to acknowledge handover: ${error.message}`
          : 'Failed to acknowledge handover'
      );
    }
  };

  if (mode === 'view') {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Pending handovers</DialogTitle>
            <DialogDescription>
              Read each handover, then acknowledge it to take over the shift.
            </DialogDescription>
          </DialogHeader>

          {handoversError ? (
            <DataError resource="your pending handovers" onRetry={() => void refetchHandovers()} />
          ) : pendingHandovers.length === 0 ? (
            <EmptyState icon={CircleCheck} size="sm" title="No pending handovers" />
          ) : (
            <ul className="divide-y">
              {pendingHandovers.map((handover) => (
                <li key={handover.id} className="space-y-4 py-5 first:pt-0 last:pb-0">
                  <h3 className="text-base font-semibold">
                    {handover.shift_date
                      ? format(new Date(handover.shift_date), 'd MMM yyyy')
                      : 'No date'}
                    {handover.shift_type && (
                      <span className="font-normal text-muted-foreground">
                        , {handover.shift_type} shift
                      </span>
                    )}
                  </h3>
                  {(handover as any).pending_tasks?.length > 0 && (
                    <div>
                      <h4 className="mb-1 text-sm font-semibold">Tasks still to do</h4>
                      <ul className="list-disc space-y-1 pl-5 text-sm">
                        {(handover as any).pending_tasks.map((task: string) => (
                          <li key={task}>{task}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {handover.notes && (
                    <div>
                      <h4 className="mb-1 text-sm font-semibold">Notes</h4>
                      <p className="whitespace-pre-wrap break-words text-sm">{handover.notes}</p>
                    </div>
                  )}

                  <Button
                    onClick={() => handleAcknowledge(handover.id)}
                    loading={acknowledgeHandover.isPending}
                  >
                    Acknowledge handover
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Create shift handover</DialogTitle>
          <DialogDescription>
            The receiving nurse sees it on their dashboard and acknowledges it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="handover-shift">Shift</Label>
              <Select value={shiftType} onValueChange={setShiftType}>
                <SelectTrigger id="handover-shift">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="day">Day, 07:00 to 15:00</SelectItem>
                  <SelectItem value="evening">Evening, 15:00 to 23:00</SelectItem>
                  <SelectItem value="night">Night, 23:00 to 07:00</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="handover-nurse">Receiving nurse *</Label>
              <Combobox
                id="handover-nurse"
                options={nurses.map((nurse: any) => ({
                  value: nurse.id,
                  label: `${nurse.first_name} ${nurse.last_name}`,
                }))}
                value={incomingNurseId}
                onValueChange={(value) => {
                  setIncomingNurseId(value);
                  setFormErrors((prev) => ({ ...prev, incomingNurseId: '' }));
                }}
                placeholder="Choose a nurse"
                emptyMessage="No nurse matches"
                aria-required
                aria-invalid={!!formErrors.incomingNurseId}
                aria-describedby="handover-nurse-error"
              />
              {(formErrors.incomingNurseId || nursesError) && (
                <p id="handover-nurse-error" className="text-sm text-destructive">
                  {formErrors.incomingNurseId ||
                    'The list of nurses could not be loaded. Close this and try again.'}
                </p>
              )}
            </div>
          </div>

          <section aria-labelledby="handover-critical" className="space-y-3 border-t pt-6">
            <div>
              <h3 id="handover-critical" className="text-base font-semibold">
                Critical patients
              </h3>
              <p className="text-sm text-muted-foreground">
                Emergency and urgent patients in the queue are added for you.
              </p>
            </div>

            {queueError && (
              <p className="text-sm font-medium text-destructive">
                The queue could not be loaded, so critical patients were not added. Write them in
                the notes.
              </p>
            )}

            {criticalPatients.length > 0 && (
              <ul className="divide-y rounded-xl border">
                {criticalPatients.map((cp, index) => (
                  <li
                    key={`${cp.patient_name}-${cp.notes}-${index}`}
                    className="flex items-start justify-between gap-2 py-2 pl-4 pr-2"
                  >
                    <div className="min-w-0 py-1">
                      <p className="break-words text-sm font-medium">{cp.patient_name}</p>
                      <p className="break-words text-sm text-muted-foreground">{cp.notes}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${cp.patient_name}`}
                      onClick={() =>
                        setCriticalPatients(criticalPatients.filter((_, i) => i !== index))
                      }
                    >
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-2">
              <Label htmlFor="handover-patient">Add a patient from the queue</Label>
              <Combobox
                id="handover-patient"
                options={queue.map((entry) => ({
                  value: entry.patient?.id || entry.patient_id,
                  label: `${entry.patient?.first_name} ${entry.patient?.last_name}`,
                  detail: `Queue #${entry.queue_number}`,
                }))}
                value={newPatientId}
                onValueChange={(value) => {
                  setNewPatientId(value);
                  setFormErrors((prev) => ({ ...prev, criticalPatient: '' }));
                }}
                placeholder="Choose a patient"
                emptyMessage="No patient in the queue matches"
                aria-invalid={!!formErrors.criticalPatient}
                aria-describedby="handover-patient-error"
              />
              {formErrors.criticalPatient && (
                <p id="handover-patient-error" className="text-sm text-destructive">
                  {formErrors.criticalPatient}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="handover-patient-notes">What the next nurse must know</Label>
              <Textarea
                id="handover-patient-notes"
                value={newPatientNotes}
                onChange={(e) => setNewPatientNotes(e.target.value)}
                rows={2}
              />
            </div>
            <Button variant="outline" onClick={handleAddCriticalPatient}>
              <Plus aria-hidden="true" />
              Add critical patient
            </Button>
          </section>

          <section aria-labelledby="handover-tasks" className="space-y-3 border-t pt-6">
            <h3 id="handover-tasks" className="text-base font-semibold">
              Tasks still to do
            </h3>

            {pendingTasks.length > 0 && (
              <ul className="divide-y rounded-xl border">
                {pendingTasks.map((task, index) => (
                  <li
                    key={`${task.task}-${task.priority}-${index}`}
                    className="flex items-center gap-2 py-2 pl-4 pr-2"
                  >
                    <span className="min-w-0 flex-1 break-words text-sm">{task.task}</span>
                    <Badge
                      variant={task.priority === 'high' ? 'outline' : task.priority}
                      className="capitalize"
                    >
                      {task.priority}
                    </Badge>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${task.task}`}
                      onClick={() => setPendingTasks(pendingTasks.filter((_, i) => i !== index))}
                    >
                      <X />
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_auto] sm:items-end">
              <div className="space-y-2">
                <Label htmlFor="handover-task">Task</Label>
                <Input
                  id="handover-task"
                  value={newTask}
                  onChange={(e) => setNewTask(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="handover-task-priority">Priority</Label>
                <Select
                  value={newTaskPriority}
                  onValueChange={(v) =>
                    setNewTaskPriority(v as 'low' | 'normal' | 'high' | 'urgent')
                  }
                >
                  <SelectTrigger id="handover-task-priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="normal">Normal</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button variant="outline" onClick={handleAddTask}>
                <Plus aria-hidden="true" />
                Add task
              </Button>
            </div>
          </section>

          <div className="space-y-2 border-t pt-6">
            <Label htmlFor="handover-notes">General notes</Label>
            <Textarea
              id="handover-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={4}
              aria-invalid={formErrors.content ? true : undefined}
              aria-describedby={formErrors.content ? 'handover-notes-error' : undefined}
            />
            {formErrors.content && (
              <p id="handover-notes-error" className="text-sm text-destructive">
                {formErrors.content}
              </p>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} loading={createHandover.isPending}>
            Submit handover
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
