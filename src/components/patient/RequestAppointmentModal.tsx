import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format, startOfDay } from 'date-fns';
import { Calendar as CalendarIcon, CircleAlert } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { VIDEO_VISIT } from '@/components/telemedicine/videoVisit';
import { useCreateAppointmentRequest } from '@/lib/hooks/appointments';

const APPOINTMENT_TYPES = [
  'General Checkup',
  'Follow-up Visit',
  'Consultation',
  VIDEO_VISIT,
  'Vaccination',
  'Lab Work',
  'Physical Exam',
  'Other',
];

/** Every hour a front desk could offer. It answers with the exact time. */
const TIMES = Array.from({ length: 13 }, (_, hour) => `${String(hour + 8).padStart(2, '0')}:00`);

const dayKey = (date: Date) => format(date, 'yyyy-MM-dd');

/** The times still ahead on that day: all of them, except today. */
function timesOn(date: Date | undefined, now = new Date()): string[] {
  if (!date || dayKey(date) !== dayKey(now)) return TIMES;
  return TIMES.filter((time) => time > format(now, 'HH:mm'));
}

const isPast = (date: Date | undefined, time: string | undefined) =>
  !!date && !!time && !timesOn(date).includes(time);

const PAST_TIME = 'This time has passed. Choose a later one';

const formSchema = z
  .object({
    preferred_date: z.date({ error: 'Choose the date you prefer' }),
    preferred_time: z.string().optional(),
    alternate_date: z.date().optional(),
    alternate_time: z.string().optional(),
    appointment_type: z.string().min(1, 'Choose what the visit is for'),
    reason_for_visit: z.string().optional(),
  })
  .refine((form) => !isPast(form.preferred_date, form.preferred_time), {
    path: ['preferred_time'],
    message: PAST_TIME,
  })
  .refine((form) => !isPast(form.alternate_date, form.alternate_time), {
    path: ['alternate_time'],
    message: PAST_TIME,
  });

const CHOICES = [
  {
    legend: 'First choice',
    date: 'preferred_date',
    time: 'preferred_time',
    dateLabel: 'Preferred date (required)',
    timeLabel: 'Preferred time',
  },
  {
    legend: 'Second choice, if the first is full',
    date: 'alternate_date',
    time: 'alternate_time',
    dateLabel: 'Alternate date',
    timeLabel: 'Alternate time',
  },
] as const;

type FormData = z.infer<typeof formSchema>;

interface RequestAppointmentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function RequestAppointmentModal({ open, onOpenChange }: RequestAppointmentModalProps) {
  const createRequest = useCreateAppointmentRequest();
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [notSent, setNotSent] = useState(false);

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      appointment_type: '',
      reason_for_visit: '',
    },
  });

  const onSubmit = async (data: FormData) => {
    setNotSent(false);
    try {
      await createRequest.mutateAsync({
        preferred_date: dayKey(data.preferred_date),
        preferred_time: data.preferred_time,
        alternate_date: data.alternate_date && dayKey(data.alternate_date),
        alternate_time: data.alternate_time,
        appointment_type: data.appointment_type,
        reason_for_visit: data.reason_for_visit?.trim(),
      });
    } catch {
      setNotSent(true);
      return;
    }

    form.reset();
    onOpenChange(false);
  };

  // Today counts while a time is left. The hospital decides on Sundays and holidays, not this form.
  const isOver = (date: Date) => date < startOfDay(new Date()) || timesOn(date).length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request a visit</DialogTitle>
          <DialogDescription>
            This is a request. Your visit is booked only when the front desk confirms it.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            <FormField
              control={form.control}
              name="appointment_type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>What is it for? (required)</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Choose a type" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {APPOINTMENT_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type === VIDEO_VISIT ? 'Video visit (telemedicine)' : type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {CHOICES.map((choice) => (
              <fieldset key={choice.date} className="space-y-3">
                <legend className="text-sm font-semibold">{choice.legend}</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name={choice.date}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{choice.dateLabel}</FormLabel>
                        <Popover
                          open={openDate === choice.date}
                          onOpenChange={(isOpen) => setOpenDate(isOpen ? choice.date : null)}
                        >
                          <PopoverTrigger asChild>
                            <FormControl>
                              <Button
                                variant="outline"
                                className={cn(
                                  'w-full justify-between px-3 font-normal',
                                  !field.value && 'text-muted-foreground'
                                )}
                              >
                                {field.value
                                  ? format(field.value, 'EEE d MMM yyyy')
                                  : 'Pick a date'}
                                <CalendarIcon aria-hidden="true" />
                              </Button>
                            </FormControl>
                          </PopoverTrigger>
                          <PopoverContent className="w-auto p-0" align="start">
                            <Calendar
                              mode="single"
                              selected={field.value}
                              onSelect={(date) => {
                                field.onChange(date);
                                if (date) setOpenDate(null);
                              }}
                              disabled={isOver}
                              initialFocus
                            />
                          </PopoverContent>
                        </Popover>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name={choice.time}
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{choice.timeLabel}</FormLabel>
                        <Select onValueChange={field.onChange} defaultValue={field.value}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Any time" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {timesOn(form.watch(choice.date)).map((time) => (
                              <SelectItem key={time} value={time}>
                                {time}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </fieldset>
            ))}

            <FormField
              control={form.control}
              name="reason_for_visit"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Reason for visit</FormLabel>
                  <FormControl>
                    <Textarea {...field} />
                  </FormControl>
                  <FormDescription>
                    What is troubling you, and since when. This helps the hospital book the right
                    doctor.
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            {notSent && (
              <Alert variant="destructive">
                <CircleAlert aria-hidden="true" />
                <AlertDescription>
                  Your request was not sent. What you wrote is still here. Try again.
                </AlertDescription>
              </Alert>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={createRequest.isPending}>
                Send request
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
