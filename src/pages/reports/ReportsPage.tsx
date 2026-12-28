import { useSearchParams } from 'react-router-dom';

import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { MoneyReport } from '@/components/reports/MoneyReport';
import { periodLabel, readPeriod, type Period, type PeriodKey } from '@/components/reports/period';
import { PeriodPicker } from '@/components/reports/PeriodPicker';
import { VisitsReport } from '@/components/reports/VisitsReport';
import { WorkReport } from '@/components/reports/WorkReport';
import { PageHeader } from '@/components/ui/page-header';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const VIEWS = [
  { value: 'money', label: 'Money', Report: MoneyReport },
  { value: 'visits', label: 'Visits', Report: VisitsReport },
  { value: 'work', label: 'Work recorded', Report: WorkReport },
] as const;

/** The days and the open report are in the address, so a link shows the same figures. */
export default function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const { key, period } = readPeriod(params);
  const view = VIEWS.find(({ value }) => value === params.get('view')) ?? VIEWS[0];

  const show = (value: string) =>
    setParams(
      (current) => {
        current.set('view', value);
        return current;
      },
      { replace: true }
    );
  const changePeriod = (next: PeriodKey, days: Period) =>
    setParams(
      (current) => {
        for (const name of ['period', 'start', 'end']) current.delete(name);
        if (next === 'other') {
          current.set('start', days.from);
          current.set('end', days.to);
        } else {
          current.set('period', next);
        }
        return current;
      },
      { replace: true }
    );

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Reports"
          description={periodLabel(period)}
          actions={<PeriodPicker value={key} period={period} onChange={changePeriod} />}
        />
        <Tabs value={view.value} onValueChange={show}>
          <TabsList>
            {VIEWS.map(({ value, label }) => (
              <TabsTrigger key={value} value={value}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          {VIEWS.map(({ value, Report }) => (
            <TabsContent key={value} value={value}>
              <Report period={period} />
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </DashboardLayout>
  );
}
