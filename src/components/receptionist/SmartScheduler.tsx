import { useId, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { toast } from 'sonner';

import { DataError } from '@/components/common/DataStatus';
import { formatClock } from '@/components/patients/patientFormat';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { useAppointmentOptimization } from '@/hooks/useAppointmentOptimization';
import { useTimeSlots, useCreateAppointment } from '@/lib/hooks/appointments';

interface SmartSchedulerProps {
  patientId: string;
}

type SlotPriority = 'routine' | 'urgent' | 'follow-up';

const PRIORITIES: { value: SlotPriority; label: string }[] = [
  { value: 'routine', label: 'Routine' },
  { value: 'urgent', label: 'Urgent' },
  { value: 'follow-up', label: 'Follow-up' },
];

export function SmartScheduler({ patientId }: SmartSchedulerProps) {
  const id = useId();
  const [priority, setPriority] = useState<SlotPriority>('routine');
  // The slot id, not its time: two doctors can have a slot at the same time.
  const [selectedSlotId, setSelectedSlotId] = useState('');
  const { optimizeSlot } = useAppointmentOptimization();

  const today = new Date().toISOString().split('T')[0];
  const { data: rawSlots, isError, refetch } = useTimeSlots(today);
  const createAppointment = useCreateAppointment();

  // Build enriched slot objects compatible with optimizeSlot while retaining
  // the fields needed for booking (doctor_id, slot_date).
  const availableSlots = (rawSlots ?? [])
    .filter((s) => !s.is_booked)
    .map((s) => ({
      id: s.id,
      time: s.start_time,
      available: true,
      score: 70,
      doctor: s.doctor
        ? `Dr. ${s.doctor.first_name} ${s.doctor.last_name}`
        : 'Doctor name not available',
      doctor_id: s.doctor_id as string,
      slot_date: s.slot_date as string,
    }));

  const optimizedSlots = optimizeSlot(
    { priority },
    availableSlots
  ) as unknown as typeof availableSlots;
  const selectedSlot = availableSlots.find((s) => s.id === selectedSlotId);

  const handleBook = async () => {
    if (!selectedSlot) return;
    try {
      await createAppointment.mutateAsync({
        patient_id: patientId,
        doctor_id: selectedSlot.doctor_id,
        scheduled_date: selectedSlot.slot_date,
        scheduled_time: selectedSlot.time,
        appointment_type: 'general',
        priority: priority === 'follow-up' ? undefined : (priority as any),
      });
      toast.success('Appointment booked');
      setSelectedSlotId('');
    } catch {
      toast.error('Appointment not booked. Try again.');
    }
  };

  const renderSlots = () => {
    if (isError) return <DataError resource="today's free times" onRetry={() => void refetch()} />;
    if (!rawSlots)
      return (
        <div role="status" aria-label="Loading free times" className="space-y-2">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-14" />
          ))}
        </div>
      );
    if (optimizedSlots.length === 0)
      return (
        <EmptyState
          icon={CalendarClock}
          size="sm"
          className="rounded-xl border"
          title="No free times today"
          description="Create times under Scheduling, or book another day under Appointments."
        />
      );
    return (
      <RadioGroup
        aria-labelledby={`${id}-slots`}
        value={selectedSlotId}
        onValueChange={setSelectedSlotId}
        className="gap-0 divide-y rounded-xl border"
      >
        {optimizedSlots.map((slot, index) => (
          <label
            key={slot.id}
            className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-3 text-sm hover:bg-accent has-[[data-state=checked]]:bg-primary-subtle"
          >
            <RadioGroupItem value={slot.id} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold tabular-nums">{formatClock(slot.time)}</span>
              <span className="block break-words text-muted-foreground">{slot.doctor}</span>
            </span>
            {index === 0 && <Badge variant="secondary">Best match</Badge>}
          </label>
        ))}
      </RadioGroup>
    );
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm font-medium">Priority</p>
        <SegmentedControl
          label="Priority"
          className="flex-wrap"
          value={priority}
          onValueChange={setPriority}
          options={PRIORITIES}
        />
      </div>

      <div className="space-y-2">
        <h2 id={`${id}-slots`} className="text-base font-semibold">
          Free times today, best match first
        </h2>
        {renderSlots()}
      </div>

      <Button
        size="lg"
        className="w-full sm:w-auto"
        disabled={!selectedSlot}
        loading={createAppointment.isPending}
        onClick={handleBook}
      >
        {selectedSlot ? `Book ${formatClock(selectedSlot.time)} today` : 'Book appointment'}
      </Button>
    </div>
  );
}
