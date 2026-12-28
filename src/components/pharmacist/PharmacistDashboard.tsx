import { useSearchParams } from 'react-router-dom';

import { DataError, StatValue } from '@/components/common/DataStatus';
import { PageHeader } from '@/components/ui/page-header';
import { Stat, StatGroup } from '@/components/ui/stat-group';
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
  const { data: stats, isLoading, isError, refetch } = usePrescriptionStats();

  const figures = [
    { label: 'To check', value: stats?.toCheck },
    { label: 'To dispense', value: stats?.toDispense },
    { label: 'Dispensed Today', value: stats?.dispensedToday },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pharmacy"
        description={
          isError
            ? 'Prescription counts unavailable'
            : stats
              ? `${stats.toCheck} to check, ${stats.toDispense} to dispense`
              : 'Counting prescriptions'
        }
      />

      <Tabs
        value={tab}
        onValueChange={(next) => setSearchParams({ tab: next }, { replace: true })}
      >
        <TabsList>
          <TabsTrigger value="queue">Prescription queue</TabsTrigger>
          <TabsTrigger value="refills">Refill requests</TabsTrigger>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
        </TabsList>

        {/* The figures sit under a list of unknown length, so they wait for its height. */}
        <TabsContent value="queue" className="space-y-6 [&:has([aria-busy=true])>*+*]:hidden">
          <PrescriptionQueue />
          <div className="space-y-3">
            {isError && <DataError resource="pharmacy figures" onRetry={() => void refetch()} />}
            <StatGroup aria-label="Pharmacy figures">
              {figures.map(({ label, value }) => (
                <Stat
                  key={label}
                  label={label}
                  value={
                    <StatValue
                      isLoading={isLoading}
                      isError={isError}
                      value={value}
                      resource={label.toLowerCase()}
                    />
                  }
                  hint={isError ? 'Could not load' : undefined}
                />
              ))}
            </StatGroup>
          </div>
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
