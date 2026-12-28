import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { DataError } from '@/components/common/DataStatus';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PhoneInput } from '@/components/ui/phone-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Stepper } from '@/components/ui/stepper';
import { Textarea } from '@/components/ui/textarea';
import { ChevronDown, ChevronRight, UserPlus } from 'lucide-react';
import { useSearchPatients, useCreatePatient } from '@/lib/hooks/patients';
import { useAddToQueue, PriorityLevel } from '@/hooks/useQueue';
import { SearchField } from '@/components/patients/SearchField';
import { QueueTokenResult } from './QueueTokenResult';

const STEPS = [
  { id: 'patient', label: 'Patient' },
  { id: 'visit', label: 'Visit' },
];

interface WalkInRegistrationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface SelectedPatient {
  id: string;
  first_name: string;
  last_name: string;
  mrn: string;
}

export function WalkInRegistrationModal({ open, onOpenChange }: WalkInRegistrationModalProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<SelectedPatient | null>(null);
  const [priority, setPriority] = useState<PriorityLevel>('normal');
  const [department, setDepartment] = useState('General');
  const [reason, setReason] = useState('');
  const [isComplete, setIsComplete] = useState(false);
  const [queueNumber, setQueueNumber] = useState<number | null>(null);
  const [registerMode, setRegisterMode] = useState(false);
  const [newPatient, setNewPatient] = useState({
    firstName: '',
    lastName: '',
    dob: '',
    phone: '',
    gender: 'other' as string,
  });

  const [showNameErrors, setShowNameErrors] = useState(false);

  const {
    data: searchResults = [],
    isLoading: isSearching,
    isError: searchFailed,
    refetch: retrySearch,
  } = useSearchPatients(searchTerm);
  const addToQueue = useAddToQueue();
  const createPatient = useCreatePatient();

  useEffect(() => {
    if (!open) {
      setSearchTerm('');
      setSelectedPatient(null);
      setPriority('normal');
      setDepartment('General');
      setReason('');
      setIsComplete(false);
      setQueueNumber(null);
      setRegisterMode(false);
      setShowNameErrors(false);
      setNewPatient({ firstName: '', lastName: '', dob: '', phone: '', gender: 'other' });
    }
  }, [open]);

  const handleSelectPatient = (patient: SelectedPatient) => {
    setSelectedPatient(patient);
  };

  const handleRegisterNewPatient = async () => {
    if (!newPatient.firstName || !newPatient.lastName) {
      setShowNameErrors(true);
      return;
    }
    try {
      const created = await createPatient.mutateAsync({
        first_name: newPatient.firstName,
        last_name: newPatient.lastName,
        date_of_birth: newPatient.dob || new Date('1990-01-01').toISOString().split('T')[0],
        phone: newPatient.phone || null,
        gender: (newPatient.gender as 'male' | 'female' | 'other') || 'other',
      } as any);
      setSelectedPatient({
        id: created.id,
        first_name: created.first_name,
        last_name: created.last_name,
        mrn: created.mrn,
      });
      setRegisterMode(false);
    } catch {
      // error handled by hook
    }
  };

  const handleRegister = async () => {
    if (!selectedPatient) return;

    try {
      const result = await addToQueue.mutateAsync({
        patientId: selectedPatient.id,
        priority,
        department,
      });
      setQueueNumber(result.queue_number);
      setIsComplete(true);
    } catch (error) {
      // Error handled by mutation
    }
  };

  const patientName = `${selectedPatient?.first_name ?? ''} ${selectedPatient?.last_name ?? ''}`;

  if (isComplete) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Walk-in registered</DialogTitle>
          </DialogHeader>
          <QueueTokenResult patientName={patientName} queueNumber={queueNumber} />
          <DialogFooter>
            <Button onClick={() => onOpenChange(false)} className="w-full">
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  const renderNameField = (key: 'firstName' | 'lastName', label: string) => {
    const id = `walk-in-${key}`;
    const missing = showNameErrors && !newPatient[key];
    return (
      <div className="space-y-2">
        <Label htmlFor={id}>{label}</Label>
        <Input
          id={id}
          value={newPatient[key]}
          autoComplete="off"
          aria-required
          aria-invalid={missing}
          aria-describedby={missing ? `${id}-error` : undefined}
          onChange={(e) => setNewPatient((p) => ({ ...p, [key]: e.target.value }))}
        />
        {missing && (
          <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
            {label} is required.
          </p>
        )}
      </div>
    );
  };

  const renderNewPatientForm = () => (
    <form
      id="walk-in-new-patient"
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void handleRegisterNewPatient();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {renderNameField('firstName', 'First name')}
        {renderNameField('lastName', 'Last name')}
      </div>
      <div className="space-y-2">
        <Label htmlFor="walk-in-dob">Date of birth</Label>
        <Input
          id="walk-in-dob"
          type="date"
          className="sm:w-1/2"
          value={newPatient.dob}
          aria-describedby="walk-in-dob-help"
          onChange={(e) => setNewPatient((p) => ({ ...p, dob: e.target.value }))}
        />
        <p id="walk-in-dob-help" className="text-sm text-muted-foreground">
          If left blank, the record says 1 Jan 1990 until someone corrects it.
        </p>
      </div>
      <Collapsible className="space-y-4">
        <CollapsibleTrigger asChild>
          <Button type="button" variant="ghost" size="sm" className="group -ml-3">
            <ChevronDown className="transition-transform group-data-[state=open]:rotate-180" />
            Phone and gender (optional)
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="walk-in-phone">Phone</Label>
            <PhoneInput
              id="walk-in-phone"
              autoComplete="off"
              placeholder="98400 12345"
              value={newPatient.phone}
              onChange={(phone) => setNewPatient((p) => ({ ...p, phone }))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="walk-in-gender">Gender</Label>
            <Select
              value={newPatient.gender}
              onValueChange={(v) => setNewPatient((p) => ({ ...p, gender: v }))}
            >
              <SelectTrigger id="walk-in-gender">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="male">Male</SelectItem>
                <SelectItem value="female">Female</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </form>
  );

  const renderSearch = () => (
    <div className="space-y-3">
      <SearchField
        label="Search patients by name, MRN or phone"
        placeholder="Name, MRN or phone"
        value={searchTerm}
        onChange={setSearchTerm}
      />
      {searchFailed ? (
        <DataError resource="matching patients" onRetry={() => void retrySearch()} />
      ) : isSearching ? (
        <div role="status" aria-label="Searching patients" className="space-y-2">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : searchResults.length > 0 ? (
        <ul className="max-h-64 divide-y overflow-y-auto rounded-xl border">
          {searchResults.map((patient) => (
            <li key={patient.id}>
              <button
                type="button"
                onClick={() => handleSelectPatient(patient)}
                className="flex w-full items-center gap-3 px-3 py-2 text-left transition-colors duration-press hover:bg-accent focus-visible:-outline-offset-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-medium">
                    {patient.first_name} {patient.last_name}
                  </span>
                  <span className="identifier block text-muted-foreground">{patient.mrn}</span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : searchTerm.length >= 2 ? (
        <EmptyState
          icon={UserPlus}
          size="sm"
          title={`No patient matches "${searchTerm}"`}
          description="Check the spelling or the phone number before you create a new record."
          action={
            <Button size="sm" variant="outline" onClick={() => setRegisterMode(true)}>
              Register new patient
            </Button>
          }
        />
      ) : (
        <p className="text-sm text-muted-foreground">
          Search first, so that a returning patient keeps one record.
        </p>
      )}
    </div>
  );

  const renderVisit = (patient: SelectedPatient) => (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 border-b pb-4">
        <div className="min-w-0">
          <p className="break-words font-medium">{patientName}</p>
          <p className="identifier text-muted-foreground">{patient.mrn}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setSelectedPatient(null)}>
          Change
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="walk-in-priority">Priority</Label>
          <Select value={priority} onValueChange={(v) => setPriority(v as PriorityLevel)}>
            <SelectTrigger id="walk-in-priority">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="low">Low</SelectItem>
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="urgent">Urgent</SelectItem>
              <SelectItem value="emergency">Emergency</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="walk-in-department">Department</Label>
          <Select value={department} onValueChange={setDepartment}>
            <SelectTrigger id="walk-in-department">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="General">General</SelectItem>
              <SelectItem value="Emergency">Emergency</SelectItem>
              <SelectItem value="Outpatient">Outpatient</SelectItem>
              <SelectItem value="Pediatrics">Pediatrics</SelectItem>
              <SelectItem value="Cardiology">Cardiology</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="walk-in-reason">Reason for visit (optional)</Label>
        <Textarea
          id="walk-in-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
        />
      </div>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Walk-in registration</DialogTitle>
          <DialogDescription>
            {selectedPatient
              ? 'Set the priority and department for this visit.'
              : registerMode
                ? 'Create a record. The rest can be filled in later.'
                : 'Find the patient, or register someone new.'}
          </DialogDescription>
        </DialogHeader>

        <Stepper label="Walk-in registration" steps={STEPS} current={selectedPatient ? 1 : 0} />

        {selectedPatient
          ? renderVisit(selectedPatient)
          : registerMode
            ? renderNewPatientForm()
            : renderSearch()}

        <DialogFooter>
          {selectedPatient ? (
            <>
              <Button variant="outline" onClick={() => setSelectedPatient(null)}>
                Back
              </Button>
              <Button onClick={handleRegister} loading={addToQueue.isPending}>
                Add to queue
              </Button>
            </>
          ) : registerMode ? (
            <>
              <Button variant="outline" onClick={() => setRegisterMode(false)}>
                Back to search
              </Button>
              <Button type="submit" form="walk-in-new-patient" loading={createPatient.isPending}>
                Register and continue
              </Button>
            </>
          ) : (
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
