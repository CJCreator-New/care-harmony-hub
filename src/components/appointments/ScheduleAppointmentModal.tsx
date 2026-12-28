import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { format, parseISO } from 'date-fns';
import { AlertTriangle, ChevronDown } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';

import { TimeChoice } from '@/components/appointments/TimeChoice';
import { DataError } from '@/components/common/DataStatus';
import { FormField } from '@/components/common/FormField';
import { PRIORITIES } from '@/components/patients/PatientRegistrationRules';
import { PatientFacts, PatientSearch } from '@/components/patients/PatientSearch';
import { formatClock, formatDay, fullName } from '@/components/patients/patientFormat';
import { VIDEO_VISIT } from '@/components/telemedicine/videoVisit';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Combobox } from '@/components/ui/combobox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Form } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  localDay,
  noticeText,
  useBookAppointment,
  useDoctors,
  useFreeTimes,
  type PriorityLevel,
} from '@/lib/hooks/appointments';
import type { Patient } from '@/lib/hooks/patients';

export type BookingPatient = Pick<
  Patient,
  'id' | 'first_name' | 'last_name' | 'mrn' | 'date_of_birth' | 'gender' | 'phone'
>;

const VISIT_TYPES = [
  'Consultation',
  'Follow-up',
  'Check-up',
  VIDEO_VISIT,
  'Vaccination',
  'Lab work',
  'Specialist referral',
  'Other',
];

/** A portal request says "Vaccination" where this list saves "vaccination": one choice, not two. */
const listedKind = (kind: string): string =>
  VISIT_TYPES.some((label) => label.toLowerCase() === kind.toLowerCase())
    ? kind.toLowerCase()
    : kind;

const LENGTHS = [10, 15, 20, 30, 45, 60, 90, 120];

const schema = z
  .object({
    patientId: z.string().min(1, 'Choose the patient'),
    doctorId: z.string(),
    day: z.string().min(1, 'Choose a day'),
    time: z.string(),
    reason: z.string().trim(),
    type: z.string().min(1),
    minutes: z.number(),
    priority: z.enum(['low', 'normal', 'high', 'urgent', 'emergency']),
    notes: z.string().trim(),
  })
  .refine(({ day }) => !day || day >= localDay(), {
    path: ['day'],
    message: 'This day is over. Choose today or later.',
    when: () => true,
  });

type FormValues = z.infer<typeof schema>;

export interface ScheduleAppointmentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedDate?: Date;
  /** Carried over from the row, so nobody has to search again. */
  patient?: BookingPatient;
  /** Moves this appointment to another day, time or doctor. */
  appointment?: {
    id: string;
    doctor_id: string | null;
    scheduled_date: string;
    scheduled_time: string;
    duration_minutes: number | null;
    appointment_type: string;
  };
  /** Answers this portal request with an appointment. */
  request?: {
    id: string;
    doctor_id: string | null;
    preferred_date: string;
    preferred_time: string | null;
    alternate_date: string | null;
    alternate_time: string | null;
    appointment_type: string;
    reason_for_visit: string | null;
  };
}

/** The one booking form: a new appointment, a moved one, or the answer to a portal request. */
export function ScheduleAppointmentModal({
  open,
  onOpenChange,
  ...booking
}: ScheduleAppointmentModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        {/* Mounted with the dialog, so every opening starts from what was passed in. */}
        <BookingForm booking={booking} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function BookingForm({
  booking,
  onClose,
}: {
  booking: Omit<ScheduleAppointmentModalProps, 'open' | 'onOpenChange'>;
  onClose: () => void;
}) {
  // Kept from the moment of opening: the page clears its selection while the dialog fades out.
  const [{ selectedDate, patient: given, appointment, request }] = useState(booking);
  const [patient, setPatient] = useState<BookingPatient | undefined>(given);
  const [term, setTerm] = useState('');
  const [ownTime, setOwnTime] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const doctors = useDoctors();
  const book = useBookAppointment();

  const today = localDay();
  const firstDay =
    appointment?.scheduled_date ??
    request?.preferred_date ??
    (selectedDate ? localDay(selectedDate) : today);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      patientId: given?.id ?? '',
      doctorId: appointment?.doctor_id ?? request?.doctor_id ?? '',
      // A day that is over cannot be booked, whatever the page behind this dialog shows.
      day: firstDay < today ? today : firstDay,
      time: formatClock(appointment?.scheduled_time ?? request?.preferred_time),
      reason: request?.reason_for_visit ?? '',
      type: listedKind(
        appointment?.appointment_type ?? request?.appointment_type ?? 'consultation'
      ),
      minutes: appointment?.duration_minutes ?? 15,
      priority: 'normal',
      notes: '',
    },
  });
  const [doctorId, day, type] = form.watch(['doctorId', 'day', 'type']);
  const doctor = doctors.data?.find(({ id }) => id === doctorId);
  const free = useFreeTimes(doctorId, day, appointment?.id);

  // With a doctor who has hours that day, the free times are the choice. Otherwise a time is typed.
  const choosesFreeTime = !!doctorId && !ownTime && (free.data?.isOpen ?? true);

  const submit = form.handleSubmit(async (values) => {
    const chosen = choosesFreeTime
      ? free.data?.times.find(({ start }) => start === values.time)
      : undefined;
    if (choosesFreeTime && !chosen) {
      form.setError('time', { message: 'Choose one of the free times' });
      return;
    }
    if (!/^\d{2}:\d{2}$/.test(values.time)) {
      form.setError('time', { message: 'Enter a time' }, { shouldFocus: true });
      return;
    }
    if (values.day === localDay() && values.time < format(new Date(), 'HH:mm')) {
      form.setError('time', { message: 'This time has passed' }, { shouldFocus: true });
      return;
    }

    setProblem(null);
    try {
      const { notice, requestStillOpen } = await book.mutateAsync({
        patientId: values.patientId,
        doctor,
        day: values.day,
        time: values.time,
        minutes: chosen?.minutes ?? values.minutes,
        slotId: chosen?.slotId,
        type: values.type,
        priority: values.priority as PriorityLevel,
        reason: values.reason,
        notes: values.notes,
        appointmentId: appointment?.id,
        requestId: request?.id,
      });
      const outcome = `${appointment ? 'Moved to' : 'Booked for'} ${format(parseISO(values.day), 'EEEE d MMM')} at ${values.time}.`;
      if (requestStillOpen) {
        toast.warning(outcome, {
          description: 'The request still shows as open. Press Confirm once more to close it.',
        });
      } else if (notice && notice !== 'told') {
        toast.warning(outcome, { description: noticeText(notice), duration: 10_000 });
      } else {
        toast.success(outcome, { description: notice && noticeText(notice) });
      }
      onClose();
    } catch (error) {
      setProblem(
        error && typeof error === 'object' && 'message' in error && error.message
          ? String(error.message)
          : 'The connection failed.'
      );
    }
  });

  const wishes = request
    ? [
        [request.preferred_date, request.preferred_time],
        [request.alternate_date, request.alternate_time],
      ].filter((wish): wish is [string, string | null] => !!wish[0])
    : [];

  const title = appointment
    ? 'Move the appointment'
    : request
      ? 'Confirm the request'
      : 'Book an appointment';

  const renderTime = () => {
    if (!choosesFreeTime)
      return (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-4">
            <FormField control={form.control} name="time" label="Time" required>
              {(field, controlProps) => (
                <Input type="time" step={300} {...field} {...controlProps} />
              )}
            </FormField>
            <FormField control={form.control} name="minutes" label="Length">
              {(field, controlProps) => (
                <Select
                  value={String(field.value)}
                  onValueChange={(value) => field.onChange(Number(value))}
                >
                  <SelectTrigger {...controlProps}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[...new Set([...LENGTHS, field.value])]
                      .sort((a, b) => a - b)
                      .map((minutes) => (
                        <SelectItem key={minutes} value={String(minutes)}>
                          {minutes} min
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>
          </div>
          {doctorId &&
            (ownTime ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setOwnTime(false)}>
                Show free times
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">
                No hours are set for this doctor on {format(parseISO(day), 'EEEE')}, so check with
                them first.
              </p>
            ))}
        </div>
      );

    if (free.isError)
      return <DataError resource="the free times" onRetry={() => void free.refetch()} />;
    return (
      <FormField control={form.control} name="time" label="Free times" required>
        {(field, { 'aria-required': _required, ...controlProps }) => (
          <div className="space-y-2">
            {!free.data ? (
              <div role="status" aria-label="Loading free times" className="space-y-2">
                <Skeleton className="h-9" />
                <Skeleton className="h-9" />
              </div>
            ) : free.data.times.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nothing is free on this day. Choose another day or doctor.
              </p>
            ) : (
              <TimeChoice
                {...controlProps}
                times={free.data.times}
                value={field.value}
                onChange={(start) => {
                  field.onChange(start);
                  form.clearErrors('time');
                }}
              />
            )}
            <Button type="button" variant="ghost" size="sm" onClick={() => setOwnTime(true)}>
              Enter another time
            </Button>
          </div>
        )}
      </FormField>
    );
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {appointment
            ? `Now on ${formatDay(appointment.scheduled_date)} at ${formatClock(appointment.scheduled_time)}. The patient gets a message in the portal, if they use it.`
            : request
              ? 'This books the appointment and sends the patient a message in the portal.'
              : 'Who it is for, then the doctor and a time.'}
        </DialogDescription>
      </DialogHeader>

      <Form {...form}>
        <form noValidate className="space-y-5" onSubmit={(event) => void submit(event)}>
          {patient ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm font-medium">{fullName(patient)}</p>
                <PatientFacts patient={patient} />
              </div>
              {!appointment && !request && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setPatient(undefined);
                    form.setValue('patientId', '');
                  }}
                >
                  Change
                </Button>
              )}
            </div>
          ) : (
            <FormField control={form.control} name="patientId" label="Patient" required>
              {(_field, controlProps) => (
                <PatientSearch
                  term={term}
                  onTermChange={setTerm}
                  aria-invalid={controlProps['aria-invalid']}
                  onChoose={(chosen) => {
                    setPatient(chosen);
                    form.setValue('patientId', chosen.id);
                    form.clearErrors('patientId');
                  }}
                />
              )}
            </FormField>
          )}

          {wishes.length > 0 && (
            <div className="space-y-2 text-sm">
              <p className="font-medium">The patient asked for</p>
              <div className="flex flex-wrap gap-2">
                {wishes.map(([wishDay, wishTime]) => (
                  <Button
                    key={`${wishDay} ${wishTime}`}
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={wishDay < today}
                    onClick={() => {
                      form.setValue('day', wishDay);
                      form.setValue('time', formatClock(wishTime));
                      form.clearErrors(['day', 'time']);
                    }}
                  >
                    {format(parseISO(wishDay), 'EEE d MMM')}
                    {wishTime ? ` at ${formatClock(wishTime)}` : ', any time'}
                    {wishDay < today && ' (over)'}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField control={form.control} name="doctorId" label="Doctor">
              {(field, controlProps) => (
                <Combobox
                  {...controlProps}
                  value={field.value}
                  onValueChange={field.onChange}
                  placeholder={
                    doctors.data || doctors.isError ? 'Choose a doctor' : 'Loading doctors'
                  }
                  searchPlaceholder="Type a name"
                  options={[
                    { value: '', label: 'No doctor yet' },
                    ...(doctors.data ?? []).map((one) => ({
                      value: one.id,
                      label: `Dr ${fullName(one)}`,
                    })),
                  ]}
                />
              )}
            </FormField>
            <FormField control={form.control} name="day" label="Day" required>
              {(field, controlProps) => (
                <Input type="date" min={today} {...field} {...controlProps} />
              )}
            </FormField>
          </div>
          {doctors.isError && (
            <DataError resource="the list of doctors" onRetry={() => void doctors.refetch()} />
          )}

          {day && renderTime()}

          {!appointment && (
            <>
              <FormField control={form.control} name="reason" label="Reason for visit">
                {(field, controlProps) => (
                  <Input
                    autoComplete="off"
                    placeholder="Knee pain for two weeks"
                    {...field}
                    {...controlProps}
                  />
                )}
              </FormField>

              <Collapsible>
                <CollapsibleTrigger asChild>
                  <Button type="button" variant="ghost" size="sm" className="group -ml-3">
                    <ChevronDown className="transition-transform group-data-[state=open]:rotate-180" />
                    More details
                  </Button>
                </CollapsibleTrigger>
                <CollapsibleContent className="space-y-4 pt-3">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField control={form.control} name="type" label="Kind of visit">
                      {(field, controlProps) => (
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger {...controlProps}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {VISIT_TYPES.map((label) => (
                              <SelectItem key={label} value={label.toLowerCase()}>
                                {label}
                              </SelectItem>
                            ))}
                            {/* A request can name a kind this list does not have. */}
                            {!VISIT_TYPES.some((label) => label.toLowerCase() === type) && (
                              <SelectItem value={type}>{type}</SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      )}
                    </FormField>
                    <FormField control={form.control} name="priority" label="Priority">
                      {(field, controlProps) => (
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger {...controlProps}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {PRIORITIES.map(([value, label]) => (
                              <SelectItem key={value} value={value}>
                                {label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </FormField>
                  </div>
                  <FormField control={form.control} name="notes" label="Notes for the desk">
                    {(field, controlProps) => <Textarea rows={2} {...field} {...controlProps} />}
                  </FormField>
                </CollapsibleContent>
              </Collapsible>
            </>
          )}

          {problem && (
            <Alert variant="destructive">
              <AlertTriangle aria-hidden="true" />
              <AlertTitle>
                {appointment ? 'The appointment was not moved' : 'Nothing was booked'}
              </AlertTitle>
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={book.isPending} disabled={book.isPending}>
              {appointment ? 'Move appointment' : 'Book appointment'}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
  );
}
