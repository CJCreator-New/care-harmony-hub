import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format } from 'date-fns';
import { Calendar as CalendarIcon } from 'lucide-react';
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
import { useCreateAppointmentRequest } from '@/lib/hooks/appointments';

const APPOINTMENT_TYPES = [
  'General Checkup',
  'Follow-up Visit',
  'Consultation',
  'Vaccination',
  'Lab Work',
  'Physical Exam',
  'Other',
];

const TIME_SLOTS = [
  '08:00',
  '08:30',
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '12:30',
  '13:00',
  '13:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
];

const formSchema = z.object({
  preferred_date: z.date({ error: 'Choose the date you prefer' }),
  preferred_time: z.string().optional(),
  alternate_date: z.date().optional(),
  alternate_time: z.string().optional(),
  appointment_type: z.string().min(1, 'Choose what the appointment is for'),
  reason_for_visit: z.string().optional(),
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

  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      appointment_type: '',
      reason_for_visit: '',
    },
  });

  const onSubmit = async (data: FormData) => {
    await createRequest.mutateAsync({
      preferred_date: format(data.preferred_date, 'yyyy-MM-dd'),
      preferred_time: data.preferred_time,
      alternate_date: data.alternate_date ? format(data.alternate_date, 'yyyy-MM-dd') : undefined,
      alternate_time: data.alternate_time,
      appointment_type: data.appointment_type,
      reason_for_visit: data.reason_for_visit,
    });

    form.reset();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Request an appointment</DialogTitle>
          <DialogDescription>
            Choose a day and time. The hospital will check your request and confirm the appointment.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
            <FormField
              control={form.control}
              name="appointment_type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Appointment type (required)</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Choose a type" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {APPOINTMENT_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type}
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
                        <Popover>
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
                              onSelect={field.onChange}
                              disabled={(date) =>
                                date < new Date() || date.getDay() === 0 || date.getDay() === 6
                              }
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
                            {TIME_SLOTS.map((time) => (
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
