import { useState } from 'react';
import { format, isValid, parseISO } from 'date-fns';
import { CalendarClock, Plus, Trash2, UserRound, Video } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { formatClock, fullName } from '@/components/patients/patientFormat';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/contexts/AuthContext';
import {
  EDITS_HOURS,
  EDITS_SLOTS,
  REPLACES_SLOTS,
  getDayName,
  localDay,
  useCreateAvailability,
  useDeleteAvailability,
  useDoctorAvailability,
  useDoctors,
  useFreeTimes,
  useGenerateTimeSlots,
  useSetSlotsClosed,
  useTimeSlots,
  type TimeSlot,
} from '@/lib/hooks/appointments';
import { hasAnyAllowedRole } from '@/lib/permissions';
import { cn } from '@/lib/utils';

const DAYS_OF_WEEK = [
  { value: 0, label: 'Sunday' },
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
];

export default function SchedulingPage() {
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [isAddAvailabilityOpen, setIsAddAvailabilityOpen] = useState(false);
  const [newAvailability, setNewAvailability] = useState({
    day_of_week: 1,
    start_time: '09:00',
    end_time: '17:00',
    slot_duration_minutes: 30,
    is_telemedicine: false,
  });

  const { roles, profile } = useAuth();
  const isDoctor = roles.includes('doctor');
  const canEditHours = hasAnyAllowedRole(roles, EDITS_HOURS);
  const canEditSlots = hasAnyAllowedRole(roles, EDITS_SLOTS);
  const canReplaceSlots = hasAnyAllowedRole(roles, REPLACES_SLOTS);
  const doctorId = isDoctor ? profile?.id : selectedDoctorId;

  const doctorsQuery = useDoctors();
  const availabilityQuery = useDoctorAvailability(doctorId || undefined);
  const day = localDay(selectedDate);
  const slotsQuery = useTimeSlots(day, doctorId || undefined);
  const freeQuery = useFreeTimes(doctorId || '', day);
  const setClosed = useSetSlotsClosed();
  const createAvailability = useCreateAvailability();
  const deleteAvailability = useDeleteAvailability();
  const generateSlots = useGenerateTimeSlots();

  const handleAddAvailability = () => {
    if (!doctorId) return;
    createAvailability.mutate(
      {
        ...newAvailability,
        doctor_id: doctorId,
      },
      {
        onSuccess: () => {
          setIsAddAvailabilityOpen(false);
          setNewAvailability({
            day_of_week: 1,
            start_time: '09:00',
            end_time: '17:00',
            slot_duration_minutes: 30,
            is_telemedicine: false,
          });
        },
      }
    );
  };

  const handleGenerateSlots = () => {
    if (!doctorId) return;
    generateSlots.mutate({ doctorId, date: day });
  };

  const doctors = doctorsQuery.data;
  const availability = availabilityQuery.data;
  const timeSlots = slotsQuery.data;
  const freeStarts = new Set(freeQuery.data?.times.map(({ start }) => start));
  const isPast = (slot: TimeSlot) =>
    day < localDay() || (day === localDay() && slot.start_time < format(new Date(), 'HH:mm'));
  const slotState = (slot: TimeSlot) => {
    if (slot.appointment_id) return 'Booked';
    if (slot.is_booked) return 'Closed';
    if (isPast(slot)) return 'Past';
    // An appointment can hold this time without being tied to the slot.
    return !freeQuery.data || freeStarts.has(formatClock(slot.start_time)) ? 'Free' : 'Booked';
  };
  const slotsThatAre = (state: string) =>
    timeSlots?.filter((slot) => slotState(slot) === state) ?? [];
  const freeSlots = slotsThatAre('Free');
  const closedSlots = slotsThatAre('Closed');

  const listSkeleton = (label: string) => (
    <div role="status" aria-label={label} className="surface divide-y">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="space-y-2 px-4 py-4">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      ))}
    </div>
  );

  const chooseDoctor = (
    <EmptyState
      icon={UserRound}
      className="surface"
      title="Choose a doctor"
      description="Weekly hours and time slots belong to one doctor."
    />
  );

  const renderHours = () => {
    if (!doctorId) return chooseDoctor;
    if (availabilityQuery.isError)
      return <DataError resource="weekly hours" onRetry={() => void availabilityQuery.refetch()} />;
    if (!availability) return listSkeleton('Loading weekly hours');
    if (availability.length === 0)
      return (
        <EmptyState
          icon={CalendarClock}
          className="surface"
          title="No weekly hours yet"
          description="Add the days and times this doctor sees patients."
        />
      );
    return (
      <ul className="surface divide-y">
        {availability.map((hours) => {
          const time = `${formatClock(hours.start_time)} to ${formatClock(hours.end_time)}`;
          return (
            <li key={hours.id} className="flex items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {getDayName(hours.day_of_week)}{' '}
                  <span className="whitespace-nowrap tabular-nums">{time}</span>
                </p>
                <p className="break-words text-muted-foreground">
                  {[
                    hours.doctor && `Dr ${fullName(hours.doctor)}`,
                    `${hours.slot_duration_minutes ?? 30} min a visit`,
                    hours.is_telemedicine ? 'telemedicine' : 'in person',
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </p>
              </div>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Remove ${getDayName(hours.day_of_week)} ${time}`}
                disabled={!canEditHours}
                onClick={() => deleteAvailability.mutate(hours.id)}
              >
                <Trash2 />
              </Button>
            </li>
          );
        })}
      </ul>
    );
  };

  const renderSlots = () => {
    if (!doctorId) return chooseDoctor;
    if (slotsQuery.isError)
      return <DataError resource="time slots" onRetry={() => void slotsQuery.refetch()} />;
    if (!timeSlots) return listSkeleton('Loading time slots');
    if (timeSlots.length === 0)
      return (
        <EmptyState
          icon={CalendarClock}
          className="surface"
          title="This day follows the weekly hours"
          description="Patients can be booked at those times. Lay out the slots to close single ones, for leave or a meeting."
        />
      );
    return (
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(7rem,100%),1fr))] gap-2">
        {timeSlots.map((slot) => {
          const state = slotState(slot);
          const time = formatClock(slot.start_time);
          const canToggle =
            canEditSlots && !isPast(slot) && (state === 'Free' || state === 'Closed');
          return (
            <li
              key={slot.id}
              className={cn(
                'rounded-lg border px-3 py-2 text-sm',
                state === 'Free' ? 'bg-card' : 'bg-muted text-muted-foreground'
              )}
            >
              <p className="flex items-center gap-1.5 font-semibold tabular-nums">
                {time}
                {slot.is_telemedicine && (
                  <>
                    <Video className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    <span className="sr-only">telemedicine</span>
                  </>
                )}
              </p>
              <p>{state}</p>
              {canToggle && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="-ml-3 mt-1"
                  disabled={setClosed.isPending}
                  onClick={() => setClosed.mutate({ slotIds: [slot.id], closed: state === 'Free' })}
                >
                  {state === 'Free' ? 'Close' : 'Open'}
                  <span className="sr-only"> {time}</span>
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Doctor schedules"
          description="The hours each doctor sees patients. Booking offers these times."
          actions={
            canEditHours && (
              <Button disabled={!doctorId} onClick={() => setIsAddAvailabilityOpen(true)}>
                <Plus />
                Add hours
              </Button>
            )
          }
        />

        {!isDoctor && (
          <div className="max-w-sm space-y-2">
            <Label htmlFor="scheduling-doctor">Doctor</Label>
            <Select value={selectedDoctorId} onValueChange={setSelectedDoctorId}>
              <SelectTrigger
                id="scheduling-doctor"
                disabled={!doctors?.length}
                aria-busy={!doctors && !doctorsQuery.isError}
              >
                <SelectValue
                  placeholder={
                    !doctors && !doctorsQuery.isError
                      ? 'Loading doctors'
                      : doctors?.length === 0
                        ? 'No doctors in this hospital yet'
                        : 'Choose a doctor'
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {doctors?.map((doctor) => (
                  <SelectItem key={doctor.id} value={doctor.id}>
                    Dr {fullName(doctor)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {doctorsQuery.isError && (
              <DataError resource="doctors" onRetry={() => void doctorsQuery.refetch()} />
            )}
          </div>
        )}

        <Tabs defaultValue="availability" className="space-y-4">
          <TabsList>
            <TabsTrigger value="availability">Weekly hours</TabsTrigger>
            <TabsTrigger value="slots">One day</TabsTrigger>
          </TabsList>

          <TabsContent value="availability">{renderHours()}</TabsContent>

          <TabsContent value="slots" className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-2">
                <Label htmlFor="slots-date">Date</Label>
                <Input
                  id="slots-date"
                  type="date"
                  className="w-44"
                  value={day}
                  onChange={(event) => {
                    const date = parseISO(event.target.value);
                    if (isValid(date)) setSelectedDate(date);
                  }}
                />
              </div>
              {(canReplaceSlots || !timeSlots?.length) && (
                <Button
                  variant="outline"
                  onClick={handleGenerateSlots}
                  disabled={!doctorId || !canEditSlots || day < localDay()}
                  loading={generateSlots.isPending}
                >
                  {timeSlots?.length ? 'Lay out again' : 'Lay out slots'}
                </Button>
              )}
              {canEditSlots && freeSlots.length > 0 && (
                <Button
                  variant="ghost"
                  loading={setClosed.isPending}
                  onClick={() =>
                    setClosed.mutate({ slotIds: freeSlots.map(({ id }) => id), closed: true })
                  }
                >
                  Close the rest of the day
                </Button>
              )}
              {!!timeSlots?.length && doctorId && !slotsQuery.isError && (
                <p className="py-2 text-sm tabular-nums text-muted-foreground">
                  {freeSlots.length} free, {slotsThatAre('Booked').length} booked,{' '}
                  {closedSlots.length} closed
                </p>
              )}
            </div>
            {canEditSlots && !canReplaceSlots && !!timeSlots?.length && (
              <p className="text-sm text-muted-foreground">
                The front desk or an administrator can lay this day out again.
              </p>
            )}
            {renderSlots()}
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={isAddAvailabilityOpen} onOpenChange={setIsAddAvailabilityOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add weekly hours</DialogTitle>
            <DialogDescription>These hours repeat every week.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="hours-day">Day</Label>
              <Select
                value={String(newAvailability.day_of_week)}
                onValueChange={(v) =>
                  setNewAvailability({ ...newAvailability, day_of_week: parseInt(v) })
                }
              >
                <SelectTrigger id="hours-day">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DAYS_OF_WEEK.map((day) => (
                    <SelectItem key={day.value} value={String(day.value)}>
                      {day.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="hours-start">Start time</Label>
                <Input
                  id="hours-start"
                  type="time"
                  value={newAvailability.start_time}
                  disabled={!canEditHours}
                  onChange={(e) =>
                    setNewAvailability({ ...newAvailability, start_time: e.target.value })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="hours-end">End time</Label>
                <Input
                  id="hours-end"
                  type="time"
                  value={newAvailability.end_time}
                  disabled={!canEditHours}
                  onChange={(e) =>
                    setNewAvailability({ ...newAvailability, end_time: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="hours-slot">Slot length</Label>
              <Select
                disabled={!canEditHours}
                value={String(newAvailability.slot_duration_minutes)}
                onValueChange={(v) =>
                  setNewAvailability({ ...newAvailability, slot_duration_minutes: parseInt(v) })
                }
              >
                <SelectTrigger id="hours-slot">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[10, 15, 20, 30, 45, 60].map((minutes) => (
                    <SelectItem key={minutes} value={String(minutes)}>
                      {minutes} minutes
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-3">
              <Switch
                id="hours-telemedicine"
                checked={newAvailability.is_telemedicine}
                disabled={!canEditHours}
                onCheckedChange={(checked) =>
                  setNewAvailability({ ...newAvailability, is_telemedicine: checked })
                }
              />
              <Label htmlFor="hours-telemedicine">Telemedicine visits</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAddAvailabilityOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleAddAvailability}
              disabled={!canEditHours}
              loading={createAvailability.isPending}
            >
              Add hours
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
