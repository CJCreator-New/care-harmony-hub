import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format, isValid, parseISO } from 'date-fns';
import { CalendarClock, Plus, Trash2, UserRound, Video } from 'lucide-react';

import { DataError } from '@/components/common/DataStatus';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { formatClock } from '@/components/patients/patientFormat';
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
import { supabase } from '@/integrations/supabase/client';
import {
  useDoctorAvailability,
  useCreateAvailability,
  useDeleteAvailability,
  useTimeSlots,
  useGenerateTimeSlots,
  getDayName,
} from '@/lib/hooks/appointments';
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

  const { hospital, roles, profile } = useAuth();
  const isDoctor = roles.includes('doctor');
  const canManageScheduling =
    roles.includes('admin') || roles.includes('doctor') || roles.includes('receptionist');
  const doctorId = isDoctor ? profile?.id : selectedDoctorId;

  const doctorsQuery = useQuery({
    queryKey: ['doctors', hospital?.id],
    queryFn: async () => {
      if (!hospital?.id) return [];
      const { data: roles, error: rolesError } = await supabase
        .from('user_roles')
        .select('user_id')
        .eq('hospital_id', hospital.id)
        .eq('role', 'doctor');
      if (rolesError) throw rolesError;

      if (!roles || roles.length === 0) return [];

      const { data, error } = await supabase
        .from('profiles')
        .select('id, first_name, last_name')
        .eq('hospital_id', hospital.id)
        .in(
          'user_id',
          roles.map((r) => r.user_id)
        );
      if (error) throw error;
      return (data || []) as Array<{ id: string; first_name: string; last_name: string }>;
    },
    enabled: !!hospital?.id,
  });

  const availabilityQuery = useDoctorAvailability(doctorId || undefined);
  const slotsQuery = useTimeSlots(format(selectedDate, 'yyyy-MM-dd'), doctorId || undefined);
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
    generateSlots.mutate({
      doctorId,
      date: format(selectedDate, 'yyyy-MM-dd'),
    });
  };

  const doctors = doctorsQuery.data;
  const availability = availabilityQuery.data;
  const timeSlots = slotsQuery.data;
  const bookedSlots = timeSlots?.filter((s) => s.is_booked).length || 0;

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
                    hours.doctor && `Dr. ${hours.doctor.first_name} ${hours.doctor.last_name}`,
                    `${hours.slot_duration_minutes} min slots`,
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
                disabled={!canManageScheduling}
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
          title="No slots on this day"
          description="Create slots makes them from the weekly hours."
        />
      );
    return (
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(7rem,100%),1fr))] gap-2">
        {timeSlots.map((slot) => (
          <li
            key={slot.id}
            className={cn(
              'rounded-lg border px-3 py-2 text-sm',
              slot.is_booked ? 'bg-muted text-muted-foreground' : 'bg-card'
            )}
          >
            <p className="flex items-center gap-1.5 font-semibold tabular-nums">
              {formatClock(slot.start_time)}
              {slot.is_telemedicine && (
                <>
                  <Video className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  <span className="sr-only">telemedicine</span>
                </>
              )}
            </p>
            <p>{slot.is_booked ? 'Booked' : 'Free'}</p>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Scheduling"
          description="The hours each doctor works, and the slots patients can book."
          actions={
            <Button
              disabled={!doctorId || !canManageScheduling}
              onClick={() => setIsAddAvailabilityOpen(true)}
            >
              <Plus />
              Add hours
            </Button>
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
                    Dr. {doctor.first_name} {doctor.last_name}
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
            <TabsTrigger value="slots">Time slots</TabsTrigger>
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
                  value={format(selectedDate, 'yyyy-MM-dd')}
                  onChange={(event) => {
                    const date = parseISO(event.target.value);
                    if (isValid(date)) setSelectedDate(date);
                  }}
                />
              </div>
              <Button
                variant="outline"
                onClick={handleGenerateSlots}
                disabled={!doctorId || !canManageScheduling}
                loading={generateSlots.isPending}
              >
                Create slots
              </Button>
              {!!timeSlots?.length && doctorId && !slotsQuery.isError && (
                <p className="py-2 text-sm tabular-nums text-muted-foreground">
                  {timeSlots.length - bookedSlots} free, {bookedSlots} booked
                </p>
              )}
            </div>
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
                  disabled={!canManageScheduling}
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
                  disabled={!canManageScheduling}
                  onChange={(e) =>
                    setNewAvailability({ ...newAvailability, end_time: e.target.value })
                  }
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="hours-slot">Slot length</Label>
              <Select
                disabled={!canManageScheduling}
                value={String(newAvailability.slot_duration_minutes)}
                onValueChange={(v) =>
                  setNewAvailability({ ...newAvailability, slot_duration_minutes: parseInt(v) })
                }
              >
                <SelectTrigger id="hours-slot">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[15, 30, 45, 60].map((minutes) => (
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
                disabled={!canManageScheduling}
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
              disabled={!canManageScheduling}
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
