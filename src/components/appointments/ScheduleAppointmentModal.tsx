import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format } from 'date-fns';
import { CalendarIcon } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Form, FormField as RHFFormField, FormItem, FormMessage } from '@/components/ui/form';
import { DataError } from '@/components/common/DataStatus';
import { FormField } from '@/components/common/FormField';
import { SearchField } from '@/components/patients/SearchField';
import { Button } from '@/components/ui/button';
import { Combobox } from '@/components/ui/combobox';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { useSearchPatients, usePatients } from '@/lib/hooks/patients';
import { useCreateAppointment } from '@/lib/hooks/appointments';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useQuery } from '@tanstack/react-query';

const formSchema = z.object({
  patient_id: z.string().min(1, 'Patient is required'),
  doctor_id: z.string().optional(),
  scheduled_date: z.date({ error: 'Please select a date' }),
  scheduled_time: z.string().min(1, 'Please select a time'),
  appointment_type: z.string().min(1, 'Please select appointment type'),
  duration_minutes: z.number().min(15).max(240),
  priority: z.enum(['low', 'normal', 'high', 'urgent', 'emergency']),
  reason_for_visit: z.string().optional(),
  notes: z.string().optional(),
});

type FormData = z.infer<typeof formSchema>;

interface ScheduleAppointmentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedDate?: Date;
}

const APPOINTMENT_TYPES = [
  'Check-up',
  'Follow-up',
  'Consultation',
  'Emergency',
  'Lab Work',
  'Vaccination',
  'Physical Exam',
  'Specialist Referral',
  'Other',
];

/** Half-hour slots from 07:00 up to, not including, 20:00. */
const TIME_GROUPS = [
  { label: 'Morning', from: 7, to: 12 },
  { label: 'Afternoon', from: 12, to: 17 },
  { label: 'Evening', from: 17, to: 20 },
].map(({ label, from, to }) => ({
  label,
  slots: Array.from({ length: to - from }, (_, index) =>
    String(from + index).padStart(2, '0')
  ).flatMap((hour) => [`${hour}:00`, `${hour}:30`]),
}));

export function ScheduleAppointmentModal({
  open,
  onOpenChange,
  selectedDate,
}: ScheduleAppointmentModalProps) {
  const { hospital } = useAuth();
  // Declare state BEFORE hooks that depend on it to avoid temporal dead zone
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedPatient, setSelectedPatient] = useState<{
    id: string;
    name: string;
    mrn: string;
  } | null>(null);

  // Load all active patients for initial display
  const {
    data: allPatientsData,
    isLoading: allPatientsLoading,
    isError: allPatientsFailed,
    refetch: retryAllPatients,
  } = usePatients({ limit: 100 });
  // Search patients when user types
  const {
    data: searchResults,
    isLoading: searchLoading,
    isError: searchFailed,
    refetch: retrySearch,
  } = useSearchPatients(patientSearch);

  // Use search results when searching (≥2 chars), otherwise show all patients
  const filteredPatients =
    patientSearch.length >= 2 ? searchResults || [] : allPatientsData?.patients || [];
  // Also show loading when hospital context isn't ready yet (prevents false "no patients" flash)
  const patientsLoading =
    !hospital?.id || (patientSearch.length >= 2 ? searchLoading : allPatientsLoading);

  const patientsFailed = patientSearch.length >= 2 ? searchFailed : allPatientsFailed;

  const createAppointment = useCreateAppointment();

  // Fetch doctors
  const {
    data: doctors,
    isError: doctorsFailed,
    refetch: retryDoctors,
  } = useQuery({
    queryKey: ['doctors', hospital?.id],
    queryFn: async () => {
      if (!hospital?.id) return [];

      const { data: doctorRoles, error: rolesError } = await supabase
        .from('user_roles')
        .select('user_id')
        .eq('hospital_id', hospital.id)
        .eq('role', 'doctor');

      if (rolesError) throw rolesError;

      const doctorUserIds = (doctorRoles || []).map((role) => role.user_id).filter(Boolean);
      if (doctorUserIds.length === 0) return [];

      const { data, error } = await supabase
        .from('profiles')
        .select('id, user_id, first_name, last_name')
        .eq('hospital_id', hospital.id as any)
        .in('user_id', doctorUserIds);

      if (error) throw error;
      return (data || []) as Array<{ id: string; first_name: string; last_name: string }>;
    },
    enabled: !!hospital?.id,
  });

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      patient_id: '',
      doctor_id: '',
      scheduled_date: selectedDate || new Date(),
      scheduled_time: '09:00',
      appointment_type: '',
      duration_minutes: 30,
      priority: 'normal',
      reason_for_visit: '',
      notes: '',
    },
  });

  const handlePatientSelect = (patient: (typeof filteredPatients)[number]) => {
    setSelectedPatient({
      id: patient.id,
      name: `${patient.first_name} ${patient.last_name}`,
      mrn: patient.mrn,
    });
    form.setValue('patient_id', patient.id, { shouldValidate: true });
    setPatientSearch('');
  };

  const onSubmit = async (data: FormData) => {
    try {
      await createAppointment.mutateAsync({
        patient_id: data.patient_id,
        doctor_id: data.doctor_id || null,
        scheduled_date: format(data.scheduled_date, 'yyyy-MM-dd'),
        scheduled_time: data.scheduled_time,
        appointment_type: data.appointment_type,
        duration_minutes: data.duration_minutes,
        priority: data.priority,
        reason_for_visit: data.reason_for_visit,
        notes: data.notes,
      });

      // Reset form and close modal
      form.reset();
      setSelectedPatient(null);
      onOpenChange(false);
    } catch (error) {
      // Error is already handled by the mutation hook
      console.error('Appointment creation failed:', error);
    }
  };

  const renderPatientPicker = () => {
    if (selectedPatient)
      return (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted px-4 py-3 text-sm">
          <div className="min-w-0">
            <p className="break-words font-medium">{selectedPatient.name}</p>
            <p className="identifier text-muted-foreground">{selectedPatient.mrn}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelectedPatient(null);
              form.setValue('patient_id', '');
            }}
          >
            Change patient
          </Button>
        </div>
      );
    return (
      <div className="space-y-2">
        <SearchField
          label="Patient"
          placeholder="Search patient by name or MRN"
          aria-required
          aria-invalid={!!form.formState.errors.patient_id}
          value={patientSearch}
          onChange={setPatientSearch}
        />
        {patientsFailed ? (
          <DataError
            resource="patients"
            onRetry={() => void (patientSearch.length >= 2 ? retrySearch() : retryAllPatients())}
          />
        ) : patientsLoading ? (
          <div role="status" aria-label="Loading patients" className="space-y-2">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : filteredPatients.length === 0 ? (
          <p role="status" className="py-2 text-sm text-muted-foreground">
            {patientSearch
              ? `No patient matches "${patientSearch}".`
              : 'No patients on record yet.'}
          </p>
        ) : (
          <div className="max-h-48 overflow-y-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="sr-only">
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">MRN</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredPatients.slice(0, 10).map((patient) => (
                  <tr
                    key={patient.id}
                    className="cursor-pointer transition-colors duration-press hover:bg-accent"
                    onClick={() => handlePatientSelect(patient)}
                  >
                    <td className="px-3 py-2">
                      <button type="button" className="break-words text-left font-medium">
                        {patient.first_name} {patient.last_name}
                      </button>
                    </td>
                    <td className="identifier px-3 py-2 text-right text-muted-foreground">
                      {patient.mrn}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Schedule an appointment</DialogTitle>
          <DialogDescription>Who it is for, what it is, then when.</DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            <RHFFormField
              control={form.control}
              name="patient_id"
              render={() => (
                <FormItem>
                  <p className="text-sm font-medium" aria-hidden="true">
                    Patient
                  </p>
                  {renderPatientPicker()}
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="appointment_type"
                label="Appointment type"
                required
              >
                {(field, controlProps) => (
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger {...controlProps}>
                      <SelectValue placeholder="Choose a type" />
                    </SelectTrigger>
                    <SelectContent>
                      {APPOINTMENT_TYPES.map((type) => (
                        <SelectItem key={type} value={type.toLowerCase()}>
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>

              <FormField control={form.control} name="doctor_id" label="Doctor (optional)">
                {(field, controlProps) => (
                  <Combobox
                    {...controlProps}
                    value={field.value ?? ''}
                    onValueChange={field.onChange}
                    placeholder="Choose a doctor"
                    searchPlaceholder="Type a name"
                    options={[
                      { value: '', label: 'No doctor yet' },
                      ...(doctors ?? []).map((doctor) => ({
                        value: doctor.id,
                        label: `Dr. ${doctor.first_name} ${doctor.last_name}`,
                      })),
                    ]}
                  />
                )}
              </FormField>
            </div>
            {doctorsFailed && (
              <DataError resource="the list of doctors" onRetry={() => void retryDoctors()} />
            )}

            <div className="grid gap-4 sm:grid-cols-3">
              <FormField control={form.control} name="scheduled_date" label="Date" required>
                {(field, controlProps) => (
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button
                        id={controlProps.id}
                        aria-describedby={controlProps['aria-describedby']}
                        aria-invalid={controlProps['aria-invalid']}
                        variant="outline"
                        className="w-full justify-between font-normal"
                      >
                        {field.value ? format(field.value, 'd MMM yyyy') : 'Choose a date'}
                        <CalendarIcon className="text-muted-foreground" />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={field.value}
                        onSelect={field.onChange}
                        disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                )}
              </FormField>

              <FormField control={form.control} name="scheduled_time" label="Time" required>
                {(field, controlProps) => (
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger {...controlProps}>
                      <SelectValue placeholder="Choose a time" />
                    </SelectTrigger>
                    <SelectContent className="max-h-60">
                      {TIME_GROUPS.map(({ label, slots }) => (
                        <SelectGroup key={label}>
                          <SelectLabel>{label}</SelectLabel>
                          {slots.map((time) => (
                            <SelectItem key={time} value={time}>
                              {time}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>

              <FormField control={form.control} name="duration_minutes" label="Duration">
                {(field, controlProps) => (
                  <Select
                    onValueChange={(v) => field.onChange(parseInt(v))}
                    value={String(field.value)}
                  >
                    <SelectTrigger {...controlProps}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="15">15 min</SelectItem>
                      <SelectItem value="30">30 min</SelectItem>
                      <SelectItem value="45">45 min</SelectItem>
                      <SelectItem value="60">1 hour</SelectItem>
                      <SelectItem value="90">1.5 hours</SelectItem>
                      <SelectItem value="120">2 hours</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              </FormField>
            </div>

            <FormField control={form.control} name="priority" label="Priority">
              {(field, controlProps) => (
                <Select onValueChange={field.onChange} value={field.value}>
                  <SelectTrigger {...controlProps}>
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
              )}
            </FormField>

            <FormField
              control={form.control}
              name="reason_for_visit"
              label="Reason for visit (optional)"
            >
              {(field, controlProps) => <Textarea rows={2} {...field} {...controlProps} />}
            </FormField>

            <FormField control={form.control} name="notes" label="Additional notes (optional)">
              {(field, controlProps) => <Textarea rows={2} {...field} {...controlProps} />}
            </FormField>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={createAppointment.isPending}>
                Schedule appointment
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
