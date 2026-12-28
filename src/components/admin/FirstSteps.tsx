import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';

/** How much of the first set-up is there. */
function useFirstSteps() {
  const { hospital } = useAuth();
  const { data, isPending, failureCount } = useQuery({
    queryKey: ['first-steps', hospital?.id],
    enabled: !!hospital?.id,
    staleTime: 60_000,
    queryFn: async () => {
      const count = async (
        table: 'profiles' | 'staff_invitations' | 'departments' | 'medications'
      ) => {
        const { count, error } = await supabase
          .from(table)
          .select('id', { count: 'exact', head: true })
          .eq('hospital_id', hospital!.id);
        if (error || count === null) throw error ?? new Error('No total');
        return count;
      };
      const [people, invited, departments, medicines] = await Promise.all([
        count('profiles'),
        count('staff_invitations'),
        count('departments'),
        count('medications'),
      ]);
      return {
        staff: people > 1 || invited > 0,
        departments: departments > 0,
        medicines: medicines > 0,
      };
    },
  });
  // A failed count is tried again later. The rest of the page does not wait for that.
  return { done: data, isLoading: isPending && failureCount === 0 };
}

/**
 * What a new hospital needs before the first patient. It goes away when all is there. If the
 * counts cannot be read, it does not show: it only helps, and every page in it is in the menu.
 */
export function FirstSteps({ onOpenDepartments }: { onOpenDepartments: () => void }) {
  const { done, isLoading } = useFirstSteps();
  if (isLoading)
    return (
      <div role="status" aria-label="Loading the dashboard" className="space-y-3">
        <Skeleton className="h-6 w-36" />
        <Skeleton className="h-52 rounded-xl" />
      </div>
    );
  if (!done || (done.staff && done.departments && done.medicines)) return null;

  const steps = [
    {
      title: 'Add departments',
      text: 'Patients are checked in to one, and staff belong to one.',
      isDone: done.departments,
      action: (
        <Button variant="outline" size="sm" onClick={onOpenDepartments}>
          Open departments
        </Button>
      ),
    },
    {
      title: 'Invite your staff',
      text: 'Each person gets a join link for their role. You send it yourself.',
      isDone: done.staff,
      action: (
        <Button variant="outline" size="sm" asChild>
          <Link to="/settings/staff">Invite staff</Link>
        </Button>
      ),
    },
    {
      title: 'List your medicines',
      text: 'Doctors choose from this list, and dispensing counts it down.',
      isDone: done.medicines,
      action: (
        <Button variant="outline" size="sm" asChild>
          <Link to="/inventory">Open inventory</Link>
        </Button>
      ),
    },
  ];

  return (
    <section aria-labelledby="first-steps" className="space-y-3">
      <h2 id="first-steps" className="text-base font-semibold">
        First steps
      </h2>
      <ol className="surface divide-y">
        {steps.map(({ title, text, isDone, action }, index) => (
          <li
            key={title}
            className="grid min-h-14 grid-cols-[1.25rem_1fr] items-center gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-[1.25rem_1fr_auto]"
          >
            <span aria-hidden="true" className="text-center tabular-nums text-muted-foreground">
              {isDone ? <Check className="size-5 text-success" /> : index + 1}
            </span>
            <span className="min-w-0">
              <span className="block font-medium">
                {title}
                {isDone && <span className="font-normal text-muted-foreground">, done</span>}
              </span>
              {!isDone && <span className="block text-sm text-muted-foreground">{text}</span>}
            </span>
            {!isDone && <span className="col-start-2 sm:col-start-3">{action}</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}
