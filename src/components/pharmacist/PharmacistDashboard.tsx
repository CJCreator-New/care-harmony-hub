import { useSearchParams } from 'react-router-dom';

import { PageHeader } from '@/components/ui/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TaskList } from '@/components/workflow/TaskList';
import { usePrescriptionStats } from '@/lib/hooks/pharmacy';

import { PrescriptionQueue } from './PrescriptionQueue';
import { RefillRequests } from './RefillRequests';

const TABS = ['queue', 'refills', 'tasks'];

export default function PharmacistDashboard() {
  const [searchParams, setSearchParams] = useSearchParams();
  // Old links to tabs that are gone ("clinical", "inventory", "analytics") open the queue.
  const wanted = searchParams.get('tab') ?? '';
  const tab = TABS.includes(wanted) ? wanted : 'queue';
  const { data: stats, isError } = usePrescriptionStats();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pharmacy"
        description={
          isError
            ? 'Prescription counts unavailable'
            : stats
              ? `${stats.toCheck} to check, ${stats.toDispense} to dispense, ${stats.dispensedToday} dispensed today`
              : 'Counting prescriptions'
        }
      />

      <Tabs value={tab} onValueChange={(next) => setSearchParams({ tab: next }, { replace: true })}>
        <TabsList>
          <TabsTrigger value="queue">Prescription queue</TabsTrigger>
          <TabsTrigger value="refills">Refill requests</TabsTrigger>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
        </TabsList>

        <TabsContent value="queue">
          <PrescriptionQueue />
        </TabsContent>

        <TabsContent value="refills">
          <RefillRequests />
        </TabsContent>

        <TabsContent value="tasks">
          <TaskList />
        </TabsContent>
      </Tabs>
    </div>
  );
}
