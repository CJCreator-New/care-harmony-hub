import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { PriorityLevel } from '@/hooks/useQueue';
import { useUnifiedCheckIn } from '@/hooks/useUnifiedCheckIn';
import { DataError } from '@/components/common/DataStatus';
import { SearchField } from '@/components/patients/SearchField';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { PhoneInput } from '@/components/ui/phone-input';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { UserPlus } from 'lucide-react';

/** Search and check in on one line, for a patient who is standing at the desk. */
export function EnhancedCheckIn() {
  const [searchTerm, setSearchTerm] = useState('');
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInData, setWalkInData] = useState({ firstName: '', lastName: '', phone: '', dob: '' });
  const { hospital } = useAuth();
  const { checkIn, isPending: isCheckingIn } = useUnifiedCheckIn();

  const {
    data: patients,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['patients-search', searchTerm, hospital?.id],
    queryFn: async () => {
      if (!hospital?.id || !searchTerm || searchTerm.length < 2) return [];

      const { data, error } = await supabase
        .from('patients')
        .select(
          `
          id, mrn, first_name, last_name, phone, date_of_birth,
          insurance_provider, insurance_policy_number
        `
        )
        .eq('hospital_id', hospital.id)
        .or(
          `mrn.ilike.%${searchTerm}%,first_name.ilike.%${searchTerm}%,last_name.ilike.%${searchTerm}%,phone.ilike.%${searchTerm}%`
        )
        .limit(10);

      if (error) throw error;
      return data;
    },
    enabled: !!hospital?.id && searchTerm.length >= 2,
  });

  const createWalkInMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase
        .from('patients')
        .insert({
          hospital_id: hospital?.id,
          first_name: walkInData.firstName,
          last_name: walkInData.lastName,
          phone: walkInData.phone,
          date_of_birth: walkInData.dob,
          mrn: `WI-${Date.now()}`,
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: async (patient) => {
      await handleCheckIn(patient);
      setWalkInOpen(false);
      setWalkInData({ firstName: '', lastName: '', phone: '', dob: '' });
    },
  });

  const handleCheckIn = async (patient: any, priority: PriorityLevel = 'normal') => {
    try {
      await checkIn({
        patient: {
          id: patient.id,
          first_name: patient.first_name,
          last_name: patient.last_name,
          mrn: patient.mrn,
        },
        priority,
        isWalkIn: true,
      });

      toast.success(`${patient.first_name} ${patient.last_name} checked in`);
      setSearchTerm('');
    } catch (error) {
      toast.error('Check-in failed');
    }
  };

  return (
    <section aria-labelledby="quick-check-in" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="quick-check-in" className="text-base font-semibold">
          Patient check-in
        </h2>
        <Dialog
          open={walkInOpen}
          onOpenChange={(open) => {
            setWalkInOpen(open);
            createWalkInMutation.reset();
          }}
        >
          <DialogTrigger asChild>
            <Button variant="ghost" size="sm">
              <UserPlus />
              New patient
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Register a walk-in patient</DialogTitle>
              <DialogDescription>
                Creates the record and adds the patient to the queue with normal priority.
              </DialogDescription>
            </DialogHeader>
            <form
              id="quick-walk-in"
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                createWalkInMutation.mutate();
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="quick-first-name">First name</Label>
                  <Input
                    id="quick-first-name"
                    autoComplete="off"
                    aria-required
                    value={walkInData.firstName}
                    onChange={(e) => setWalkInData({ ...walkInData, firstName: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="quick-last-name">Last name</Label>
                  <Input
                    id="quick-last-name"
                    autoComplete="off"
                    aria-required
                    value={walkInData.lastName}
                    onChange={(e) => setWalkInData({ ...walkInData, lastName: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="quick-dob">Date of birth</Label>
                  <Input
                    id="quick-dob"
                    type="date"
                    value={walkInData.dob}
                    onChange={(e) => setWalkInData({ ...walkInData, dob: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="quick-phone">Phone (optional)</Label>
                  <PhoneInput
                    id="quick-phone"
                    autoComplete="off"
                    placeholder="98400 12345"
                    value={walkInData.phone}
                    onChange={(phone) => setWalkInData((data) => ({ ...data, phone }))}
                  />
                </div>
              </div>
              {createWalkInMutation.isError && (
                <p role="alert" className="text-sm text-destructive">
                  Could not register the patient. Check the date of birth, then try again.
                </p>
              )}
            </form>
            <DialogFooter>
              <Button variant="outline" onClick={() => setWalkInOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                form="quick-walk-in"
                loading={createWalkInMutation.isPending}
                disabled={!walkInData.firstName || !walkInData.lastName}
              >
                Register and check in
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <SearchField
        label="Search patients by MRN, name or phone"
        placeholder="MRN, name or phone"
        value={searchTerm}
        onChange={setSearchTerm}
      />

      {isError ? (
        <DataError resource="matching patients" onRetry={() => void refetch()} />
      ) : isLoading ? (
        <div role="status" aria-label="Searching patients" className="space-y-2">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : patients && patients.length > 0 ? (
        <ul className="surface divide-y">
          {patients.map((patient) => {
            const name = `${patient.first_name} ${patient.last_name}`;
            return (
              <li
                key={patient.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm"
              >
                <div className="min-w-0 flex-1 basis-48">
                  <p className="break-words font-medium">{name}</p>
                  <p className="break-words text-muted-foreground">
                    <span className="identifier">{patient.mrn}</span>
                    {patient.phone && `, ${patient.phone}`}
                    {patient.insurance_provider && `, ${patient.insurance_provider}`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isCheckingIn}
                    onClick={() => handleCheckIn(patient, 'urgent')}
                  >
                    Check in as urgent<span className="sr-only"> for {name}</span>
                  </Button>
                  <Button size="sm" disabled={isCheckingIn} onClick={() => handleCheckIn(patient)}>
                    Check in<span className="sr-only"> for {name}</span>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : searchTerm.length >= 2 ? (
        <p role="status" className="text-sm text-muted-foreground">
          No patient matches &quot;{searchTerm}&quot;.
        </p>
      ) : null}
    </section>
  );
}
