import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { DataError } from '@/components/common/DataStatus';
import { format, isPast } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

interface MedicationReminder {
  id: string;
  patient_id: string;
  medication_id: string;
  prescription_id: string;
  scheduled_time: string;
  status: 'pending' | 'taken' | 'missed' | 'skipped';
  taken_at?: string;
  medication_name?: string; // Joined or derived
  dosage?: string;
}

export function MedicationReminders() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<'today' | 'history'>('today');

  const {
    data: reminders,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['medication-reminders', profile?.id, filter],
    queryFn: async () => {
      if (!profile?.id) return [];

      let query = supabase
        .from('medication_reminders')
        .select(
          `
          *,
          medication:medications(name, dosage)
        `
        )
        .eq('patient_id', profile.id)
        .order('scheduled_time', { ascending: true });

      if (filter === 'today') {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        const endOfDay = new Date();
        endOfDay.setHours(23, 59, 59, 999);

        query = query
          .gte('scheduled_time', startOfDay.toISOString())
          .lte('scheduled_time', endOfDay.toISOString());
      } else {
        query = query.limit(20);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
    enabled: !!profile?.id,
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'taken' | 'skipped' | 'missed' }) => {
      const { error } = await supabase
        .from('medication_reminders')
        .update({
          status,
          taken_at: status === 'taken' ? new Date().toISOString() : null,
        })
        .eq('id', id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['medication-reminders'] });
      toast.success('Reminder updated');
    },
    onError: (error) => {
      toast.error('Could not update the reminder: ' + error.message);
    },
  });

  const adherenceRate = useMemo(() => {
    if (!reminders || reminders.length === 0) return null;
    const pastReminders = reminders.filter(
      (r) => isPast(new Date(r.scheduled_time)) || r.status !== 'pending'
    );
    if (pastReminders.length === 0) return null;

    const taken = pastReminders.filter((r) => r.status === 'taken').length;
    return Math.round((taken / pastReminders.length) * 100);
  }, [reminders]);

  const sortedReminders = useMemo(() => {
    if (!reminders) return [];
    return [...reminders].sort(
      (a, b) => new Date(a.scheduled_time).getTime() - new Date(b.scheduled_time).getTime()
    );
  }, [reminders]);

  return (
    <section className="surface min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">Medication schedule</h2>
          {adherenceRate !== null && (
            <p className="text-sm tabular-nums text-muted-foreground">
              {adherenceRate}% of these doses taken. Keep it above 90% for best treatment results.
            </p>
          )}
        </div>
        <SegmentedControl
          label="Period"
          value={filter}
          onValueChange={setFilter}
          options={[
            { value: 'today', label: 'Today' },
            { value: 'history', label: 'Recent' },
          ]}
        />
      </div>
      {isError ? (
        <div className="p-4">
          <DataError resource="your medication schedule" onRetry={() => void refetch()} />
        </div>
      ) : isLoading ? (
        <div className="space-y-3 p-4" role="status" aria-label="Loading your medication schedule">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : sortedReminders.length === 0 ? (
        <p className="p-4 text-muted-foreground">No reminders set for this period</p>
      ) : (
        <ul className="divide-y">
          {sortedReminders.map((reminder) => {
            const name = reminder.medication?.name || 'Medication';
            return (
              <li
                key={reminder.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4"
              >
                <div className="min-w-0">
                  <p className="break-words font-semibold">{name}</p>
                  <p className="tabular-nums">
                    {format(new Date(reminder.scheduled_time), 'HH:mm')}
                    {reminder.medication?.dosage && `, ${reminder.medication.dosage}`}
                  </p>
                </div>
                {reminder.status === 'pending' ? (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`${name}: skipped`}
                      onClick={() =>
                        updateStatusMutation.mutate({ id: reminder.id, status: 'skipped' })
                      }
                    >
                      Skipped
                    </Button>
                    <Button
                      size="sm"
                      aria-label={`${name}: taken`}
                      onClick={() =>
                        updateStatusMutation.mutate({ id: reminder.id, status: 'taken' })
                      }
                    >
                      Taken
                    </Button>
                  </div>
                ) : (
                  <Badge
                    variant={
                      reminder.status === 'taken'
                        ? 'success'
                        : reminder.status === 'skipped'
                          ? 'outline'
                          : 'destructive'
                    }
                    className="first-letter:uppercase"
                  >
                    {reminder.status}
                  </Badge>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
