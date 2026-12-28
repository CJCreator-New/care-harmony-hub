import { useMemo } from 'react';
import { format } from 'date-fns';
import { Download } from 'lucide-react';
import {
  axisProps,
  ChartPanel,
  gridProps,
  legendProps,
  tooltipProps,
} from '@/components/reports/ChartPanel';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { useTesting } from '@/contexts/TestingContext';

/** One colour per result, the same in every chart. */
const COLOR = {
  all: 'hsl(var(--chart-1))',
  failed: 'hsl(var(--chart-2))',
  blocked: 'hsl(var(--chart-3))',
  passed: 'hsl(var(--chart-6))',
};

const ready = { isLoading: false, isError: false, onRetry: () => {} };

type Level = 'good' | 'close' | 'poor';
const LEVELS = {
  good: { label: 'On target', variant: 'success' },
  close: { label: 'Close to target', variant: 'warning' },
  poor: { label: 'Off target', variant: 'destructive' },
} as const;

export default function ReportsDashboard() {
  const { state } = useTesting();
  const { categories, executionResults } = state;

  // Calculate overall metrics
  const totalTests = categories.reduce((sum, cat) => sum + cat.testCases.length, 0);
  const completedTests = categories.reduce(
    (sum, cat) =>
      sum + cat.testCases.filter((tc) => tc.status !== 'Not Started' && tc.status !== 'N/A').length,
    0
  );
  const passedTests = categories.reduce(
    (sum, cat) => sum + cat.testCases.filter((tc) => tc.status === 'Passed').length,
    0
  );
  const failedTests = categories.reduce(
    (sum, cat) => sum + cat.testCases.filter((tc) => tc.status === 'Failed').length,
    0
  );
  const blockedTests = categories.reduce(
    (sum, cat) => sum + cat.testCases.filter((tc) => tc.status === 'Blocked').length,
    0
  );

  const completionRate = totalTests > 0 ? (completedTests / totalTests) * 100 : 0;
  const passRate = completedTests > 0 ? (passedTests / completedTests) * 100 : 0;

  // Category-wise data for charts
  const categoryData = categories.map((cat) => ({
    name: cat.name.split(' ')[0], // Shorten names for chart
    total: cat.testCases.length,
    completed: cat.testCases.filter((tc) => tc.status !== 'Not Started' && tc.status !== 'N/A')
      .length,
    passed: cat.testCases.filter((tc) => tc.status === 'Passed').length,
    failed: cat.testCases.filter((tc) => tc.status === 'Failed').length,
    blocked: cat.testCases.filter((tc) => tc.status === 'Blocked').length,
  }));

  const statusData = [
    { name: 'Passed', count: passedTests },
    { name: 'Failed', count: failedTests },
    { name: 'Blocked', count: blockedTests },
    { name: 'Not started', count: totalTests - completedTests },
  ];

  const executionTrendData = useMemo(() => {
    const last30Days = Array.from({ length: 30 }, (_, i) => {
      const date = new Date();
      date.setDate(date.getDate() - (29 - i));
      return date.toISOString().split('T')[0];
    });

    return last30Days.map((date) => {
      const executionsOnDate = executionResults.filter(
        (exec) => exec.runAt.toISOString().split('T')[0] === date
      );

      return {
        date: format(new Date(date), 'd MMM'),
        executions: executionsOnDate.length,
        passed: executionsOnDate.filter((e) => e.status === 'Passed').length,
        failed: executionsOnDate.filter((e) => e.status === 'Failed').length,
      };
    });
  }, [executionResults]);

  // Velocity metrics
  const velocityData = useMemo(() => {
    const weeklyData = [];
    for (let i = 4; i >= 0; i--) {
      const weekStart = new Date();
      weekStart.setDate(weekStart.getDate() - i * 7);

      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 6);

      const weekExecutions = executionResults.filter(
        (exec) => exec.runAt >= weekStart && exec.runAt <= weekEnd
      );

      weeklyData.push({
        week: `Week ${5 - i}`,
        completed: weekExecutions.length,
        passed: weekExecutions.filter((e) => e.status === 'Passed').length,
        failed: weekExecutions.filter((e) => e.status === 'Failed').length,
      });
    }
    return weeklyData;
  }, [executionResults]);

  const exportReport = () => {
    const reportData = {
      generatedAt: new Date().toISOString(),
      summary: {
        totalTests,
        completedTests,
        passedTests,
        failedTests,
        blockedTests,
        completionRate: `${completionRate.toFixed(1)}%`,
        passRate: `${passRate.toFixed(1)}%`,
      },
      categoryBreakdown: categoryData,
      executionTrend: executionTrendData,
      velocityMetrics: velocityData,
    };

    const blob = new Blob([JSON.stringify(reportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `testing-report-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const readiness: Array<{ label: string; value: string; level: Level }> = [
    {
      label: 'Tests completed',
      value: `${completionRate.toFixed(1)}%`,
      level: completionRate >= 90 ? 'good' : completionRate >= 70 ? 'close' : 'poor',
    },
    {
      label: 'Tests passed',
      value: `${passRate.toFixed(1)}%`,
      level: passRate >= 95 ? 'good' : passRate >= 80 ? 'close' : 'poor',
    },
    {
      label: 'Tests blocked',
      value: String(blockedTests),
      level: blockedTests === 0 ? 'good' : blockedTests <= 2 ? 'close' : 'poor',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Test reports</h2>
        <Button variant="outline" onClick={exportReport}>
          <Download aria-hidden="true" />
          Export report
        </Button>
      </div>

      <section className="surface">
        <h3 className="border-b px-4 py-3 text-base font-semibold">Ready for release</h3>
        <p className="px-4 pt-4 text-sm">
          {completionRate >= 90 && passRate >= 95 && blockedTests === 0
            ? 'The application is ready for release.'
            : completionRate >= 80 && passRate >= 85
              ? 'Minor issues remain but release is feasible.'
              : 'More testing is required. Critical issues need attention before release.'}
        </p>
        <ul className="divide-y text-sm">
          {readiness.map(({ label, value, level }) => (
            <li key={label} className="flex items-center justify-between gap-4 px-4 py-3">
              <span>{label}</span>
              <span className="flex items-center gap-3 font-medium tabular-nums">
                {value}
                <Badge variant={LEVELS[level].variant}>{LEVELS[level].label}</Badge>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <StatGroup className="grid-cols-1 sm:grid-cols-3">
        <Stat label="Tests" value={totalTests} />
        <Stat label="Completed" value={completedTests} />
        <Stat label="Runs" value={executionResults.length} />
      </StatGroup>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartPanel
          {...ready}
          title="Tests by status"
          resource="tests by status"
          isEmpty={totalTests === 0}
          empty="No tests yet"
          table={{
            columns: ['Status', 'Tests'],
            rows: statusData.map((row) => [row.name, row.count]),
          }}
        >
          {(R) => (
            <R.BarChart data={statusData}>
              <R.CartesianGrid {...gridProps} />
              <R.XAxis dataKey="name" {...axisProps} />
              <R.YAxis allowDecimals={false} width={32} {...axisProps} />
              <R.Tooltip {...tooltipProps} />
              <R.Bar dataKey="count" name="Tests" fill={COLOR.all} radius={[4, 4, 0, 0]} />
            </R.BarChart>
          )}
        </ChartPanel>

        <ChartPanel
          {...ready}
          title="Results by category"
          resource="results by category"
          isEmpty={completedTests === 0}
          empty="No results yet"
          table={{
            columns: ['Category', 'Passed', 'Failed', 'Blocked', 'All tests'],
            rows: categoryData.map((row) => [
              row.name,
              row.passed,
              row.failed,
              row.blocked,
              row.total,
            ]),
          }}
        >
          {(R) => (
            <R.BarChart data={categoryData} layout="vertical">
              <R.CartesianGrid {...gridProps} horizontal={false} vertical />
              <R.XAxis type="number" allowDecimals={false} {...axisProps} />
              <R.YAxis type="category" dataKey="name" width={112} interval={0} {...axisProps} />
              <R.Tooltip {...tooltipProps} />
              <R.Legend {...legendProps} />
              <R.Bar dataKey="passed" stackId="result" fill={COLOR.passed} name="Passed" />
              <R.Bar dataKey="failed" stackId="result" fill={COLOR.failed} name="Failed" />
              <R.Bar dataKey="blocked" stackId="result" fill={COLOR.blocked} name="Blocked" />
            </R.BarChart>
          )}
        </ChartPanel>

        <ChartPanel
          {...ready}
          title="Runs a day"
          description="Last 30 days"
          resource="test runs a day"
          isEmpty={executionResults.length === 0}
          empty="No test runs yet"
          table={{
            columns: ['Day', 'All runs', 'Passed', 'Failed'],
            rows: executionTrendData.map((row) => [
              row.date,
              row.executions,
              row.passed,
              row.failed,
            ]),
          }}
        >
          {(R) => (
            <R.LineChart data={executionTrendData}>
              <R.CartesianGrid {...gridProps} />
              <R.XAxis dataKey="date" {...axisProps} />
              <R.YAxis allowDecimals={false} width={32} {...axisProps} />
              <R.Tooltip {...tooltipProps} />
              <R.Legend {...legendProps} />
              <R.Line dataKey="executions" stroke={COLOR.all} strokeWidth={2} name="All runs" />
              <R.Line dataKey="passed" stroke={COLOR.passed} strokeWidth={2} name="Passed" />
            </R.LineChart>
          )}
        </ChartPanel>

        <ChartPanel
          {...ready}
          title="Runs a week"
          description="Last 5 weeks"
          resource="test runs a week"
          isEmpty={executionResults.length === 0}
          empty="No test runs yet"
          table={{
            columns: ['Week', 'All runs', 'Passed', 'Failed'],
            rows: velocityData.map((row) => [row.week, row.completed, row.passed, row.failed]),
          }}
        >
          {(R) => (
            <R.LineChart data={velocityData}>
              <R.CartesianGrid {...gridProps} />
              <R.XAxis dataKey="week" {...axisProps} />
              <R.YAxis allowDecimals={false} width={32} {...axisProps} />
              <R.Tooltip {...tooltipProps} />
              <R.Legend {...legendProps} />
              <R.Line dataKey="completed" stroke={COLOR.all} strokeWidth={2} name="All runs" />
              <R.Line dataKey="passed" stroke={COLOR.passed} strokeWidth={2} name="Passed" />
              <R.Line dataKey="failed" stroke={COLOR.failed} strokeWidth={2} name="Failed" />
            </R.LineChart>
          )}
        </ChartPanel>
      </div>
    </div>
  );
}
