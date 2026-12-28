import { useRef, useState } from 'react';
import { CircleAlert, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { DataError } from '@/components/common/DataStatus';
import { PatientSearch } from '@/components/patients/PatientSearch';
import { fullName } from '@/components/patients/patientFormat';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useNurseColleagues } from '@/hooks/useNurseColleagues';
import {
  endingShift,
  useCreateHandover,
  useHandoverStart,
  type HandoverStart,
  type ShiftType,
} from '@/hooks/useShiftHandover';
import { focusFirstInvalid } from './focusFirstInvalid';

export function ShiftHandoverModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const hasInput = useRef(false);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        className="sm:max-w-2xl"
        // A stray tap beside the form must not throw away the notes.
        onInteractOutside={(event) => hasInput.current && event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Hand over your shift</DialogTitle>
          <DialogDescription>
            The receiving nurse sees it on the dashboard and acknowledges it.
          </DialogDescription>
        </DialogHeader>
        <HandoverLoader
          onInput={(typed) => {
            hasInput.current = typed;
          }}
          onClose={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}

interface FormProps {
  onInput: (typed: boolean) => void;
  onClose: () => void;
}

/** Reads the start once. The form is mounted with it and owns its text from then on. */
function HandoverLoader(props: FormProps) {
  const [openingId] = useState(() => crypto.randomUUID());
  const { data: start } = useHandoverStart(openingId);
  if (!start)
    return (
      <div role="status" aria-label="Collecting open work" className="space-y-4">
        <Skeleton className="h-16" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
        <Skeleton className="h-24" />
      </div>
    );
  return <HandoverForm id={openingId} start={start} {...props} />;
}

function HandoverForm({
  id,
  start,
  onInput,
  onClose,
}: FormProps & { id: string; start: HandoverStart }) {
  const colleagues = useNurseColleagues();
  const createHandover = useCreateHandover();

  const [shift, setShift] = useState(endingShift);
  const [nurseId, setNurseId] = useState('');
  const [critical, setCritical] = useState(start.criticalPatients);
  const [tasks, setTasks] = useState(start.tasks);
  const [newTask, setNewTask] = useState('');
  const [notes, setNotes] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [term, setTerm] = useState('');
  const [errors, setErrors] = useState<{ nurse?: string; content?: string }>({});
  const [problem, setProblem] = useState<string | null>(null);

  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      setErrors({});
      setProblem(null);
      onInput(true);
    };

  const addTask = () => {
    if (!newTask.trim()) return;
    change(setTasks)([...tasks, newTask.trim()]);
    setNewTask('');
  };

  const save = async () => {
    // A task that was typed but not added is still work for the next nurse.
    const allTasks = newTask.trim() ? [...tasks, newTask.trim()] : tasks;
    const isEmpty = !notes.trim() && critical.length === 0 && allTasks.length === 0;
    const next = {
      nurse: nurseId ? undefined : 'Choose the receiving nurse.',
      content: isEmpty ? 'Write a note. "Nothing to hand over" is a note too.' : undefined,
    };
    setErrors(next);
    if (next.nurse || next.content) {
      focusFirstInvalid();
      return;
    }
    setProblem(null);
    try {
      await createHandover.mutateAsync({
        id,
        incomingNurseId: nurseId,
        shift,
        criticalPatients: critical,
        tasks: allTasks,
        notes,
      });
    } catch {
      setProblem('Not saved. Your notes are still here: check the connection and try again.');
      return;
    }
    const nurse = colleagues.data?.find((one) => one.id === nurseId)?.name;
    toast.success(`Handover saved for ${nurse ?? 'the next nurse'}`, {
      description: 'It waits on their dashboard until they acknowledge it.',
    });
    onInput(false);
    onClose();
  };

  return (
    <>
      {start.missing.length > 0 && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>
            Could not load {start.missing.join(', ')}. Add them yourself.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="handover-nurse">Receiving nurse *</Label>
          <Combobox
            id="handover-nurse"
            options={(colleagues.data ?? []).map((nurse) => ({
              value: nurse.id,
              label: nurse.name,
            }))}
            value={nurseId}
            onValueChange={change(setNurseId)}
            placeholder={colleagues.isLoading ? 'Loading the nurses' : 'Choose a nurse'}
            emptyMessage="No other nurse has an account here"
            aria-busy={colleagues.isLoading}
            aria-required
            aria-invalid={!!errors.nurse}
            aria-describedby={errors.nurse ? 'handover-nurse-error' : undefined}
          />
          {errors.nurse && (
            <p id="handover-nurse-error" className="text-sm text-destructive">
              {errors.nurse}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="handover-shift">Shift that ends</Label>
          <Select
            value={shift.type}
            onValueChange={(type) => change(setShift)({ ...shift, type: type as ShiftType })}
          >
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
      </div>
      {colleagues.isError && (
        <DataError resource="the list of nurses" onRetry={() => void colleagues.refetch()} />
      )}

      <section aria-labelledby="handover-critical" className="space-y-3 border-t pt-6">
        <div>
          <h3 id="handover-critical" className="text-base font-semibold">
            Patients to watch
          </h3>
          <p className="text-sm text-muted-foreground">
            Urgent patients in the queue and critical results that nobody has acknowledged are
            already here.
          </p>
        </div>
        {critical.length > 0 && (
          <ul className="divide-y rounded-xl border">
            {critical.map((patient) => (
              <li key={patient.patient_id} className="space-y-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <Label
                    htmlFor={`watch-${patient.patient_id}`}
                    className="min-w-0 break-words text-sm font-medium"
                  >
                    {patient.patient_name}
                  </Label>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${patient.patient_name}`}
                    onClick={() => change(setCritical)(critical.filter((one) => one !== patient))}
                  >
                    <X />
                  </Button>
                </div>
                <Textarea
                  id={`watch-${patient.patient_id}`}
                  value={patient.notes}
                  onChange={(event) =>
                    change(setCritical)(
                      critical.map((one) =>
                        one === patient ? { ...one, notes: event.target.value } : one
                      )
                    )
                  }
                  placeholder="What the next nurse must know"
                  rows={2}
                  maxLength={1000}
                />
              </li>
            ))}
          </ul>
        )}
        {isAdding ? (
          <PatientSearch
            term={term}
            onTermChange={setTerm}
            onChoose={(patient) => {
              if (!critical.some((one) => one.patient_id === patient.id))
                change(setCritical)([
                  ...critical,
                  { patient_id: patient.id, patient_name: fullName(patient), notes: '' },
                ]);
              setIsAdding(false);
              setTerm('');
            }}
          />
        ) : (
          <Button variant="outline" onClick={() => setIsAdding(true)}>
            <Plus aria-hidden="true" />
            Add a patient
          </Button>
        )}
      </section>

      <section aria-labelledby="handover-tasks" className="space-y-3 border-t pt-6">
        <div>
          <h3 id="handover-tasks" className="text-base font-semibold">
            Still to do
          </h3>
          <p className="text-sm text-muted-foreground">
            Your open tasks and the doses held or refused in the last 12 hours are already here.
          </p>
        </div>
        {tasks.length > 0 && (
          <ul className="divide-y rounded-xl border">
            {tasks.map((task, index) => (
              <li key={`${task}-${index}`} className="flex items-center gap-2 py-1 pl-4 pr-2">
                <span className="min-w-0 flex-1 break-words text-sm">{task}</span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${task}`}
                  onClick={() => change(setTasks)(tasks.filter((_, i) => i !== index))}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="space-y-2">
          <Label htmlFor="handover-task">Add something to do</Label>
          <div className="flex gap-2">
            <Input
              id="handover-task"
              value={newTask}
              onChange={(event) => change(setNewTask)(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                addTask();
              }}
              maxLength={500}
            />
            <Button variant="outline" onClick={addTask} disabled={!newTask.trim()}>
              Add
            </Button>
          </div>
        </div>
      </section>

      <div className="space-y-2 border-t pt-6">
        <Label htmlFor="handover-notes">General notes</Label>
        <Textarea
          id="handover-notes"
          value={notes}
          onChange={(event) => change(setNotes)(event.target.value)}
          rows={4}
          maxLength={4000}
          aria-invalid={!!errors.content}
          aria-describedby={errors.content ? 'handover-notes-error' : undefined}
        />
        {errors.content && (
          <p id="handover-notes-error" className="text-sm text-destructive">
            {errors.content}
          </p>
        )}
      </div>

      {problem && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={createHandover.isPending}>
          Cancel
        </Button>
        <Button onClick={() => void save()} loading={createHandover.isPending}>
          Save handover
        </Button>
      </DialogFooter>
    </>
  );
}
