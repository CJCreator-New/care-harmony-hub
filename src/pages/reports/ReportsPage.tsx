// @ts-nocheck
import { useEffect, useMemo, useState } from 'react';
import { formatCurrency } from '@/lib/format';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { DataError, StatValue } from '@/components/common/DataStatus';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCard,
  TableCardList,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Download, FileSpreadsheet, FileText, Mail } from 'lucide-react';
import { useReportStats, useDailyBreakdown, useYearOverYearMetrics } from '@/hooks/useReports';
import { useAuth } from '@/contexts/AuthContext';
import { format, parseISO, subDays } from 'date-fns';
import { exportToCSV, exportToPDF, sendReportByEmail } from '@/utils/reportExport';
import { toast } from 'sonner';
import {
  axisProps,
  CHART_COLOR,
  ChartPanel,
  gridProps,
  legendProps,
  tooltipProps,
} from '@/components/reports/ChartPanel';
import { StaffPerformanceChart } from '@/components/reports/StaffPerformanceChart';
import { MonthlyTrendsChart } from '@/components/reports/MonthlyTrendsChart';
import { AppointmentTypePieChart } from '@/components/reports/AppointmentTypePieChart';
import { DateRangePicker } from '@/components/ui/date-range-picker';
import { DateRange } from 'react-day-picker';
import { useSearchParams } from 'react-router-dom';

export default function ReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialEnd = searchParams.get('end') ? parseISO(searchParams.get('end')!) : new Date();
  const initialStart = searchParams.get('start')
    ? parseISO(searchParams.get('start')!)
    : subDays(initialEnd, 6);
  const [dateRange, setDateRange] = useState<DateRange>({ from: initialStart, to: initialEnd });
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [emailAddress, setEmailAddress] = useState('');
  const [isSendingEmail, setIsSendingEmail] = useState(false);
  const {
    data: stats,
    isLoading: statsLoading,
    isError: statsError,
    refetch: refetchStats,
  } = useReportStats();
  const {
    data: dailyData,
    isLoading: dailyLoading,
    isError: dailyError,
    refetch: refetchDaily,
  } = useDailyBreakdown({
    start: dateRange.from || initialStart,
    end: dateRange.to || initialEnd,
  });
  const {
    data: yoyMetrics,
    isLoading: yoyLoading,
    isError: yoyError,
    refetch: refetchYoy,
  } = useYearOverYearMetrics({
    start: dateRange.from || initialStart,
    end: dateRange.to || initialEnd,
  });
  const { hospital } = useAuth();
  const drillDate = searchParams.get('date');

  useEffect(() => {
    if (!dateRange.from || !dateRange.to) return;

    const start = format(dateRange.from, 'yyyy-MM-dd');
    const end = format(dateRange.to, 'yyyy-MM-dd');
    if (searchParams.get('start') === start && searchParams.get('end') === end) return;

    const next = new URLSearchParams(searchParams);
    next.set('start', start);
    next.set('end', end);
    setSearchParams(next, { replace: true });
    // Avoid depending on the mutable URLSearchParams object itself; this effect
    // should only mirror date-range state into the URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateRange.from, dateRange.to, setSearchParams]);

  const rangeLabel = useMemo(() => {
    if (!dateRange.from || !dateRange.to) return 'Custom range';
    return `${format(dateRange.from, 'd MMM yyyy')} to ${format(dateRange.to, 'd MMM yyyy')}`;
  }, [dateRange]);

  // Figures from an earlier load are not exported as if they were current.
  const exportStats = statsError ? undefined : stats;
  const canExport = Boolean(dailyData) && !dailyError;

  const handleExportCSV = () => {
    exportToCSV({
      stats: exportStats,
      dailyData,
      period: rangeLabel,
      hospitalName: hospital?.name || 'Hospital',
    });
  };

  const handleExportPDF = () => {
    exportToPDF({
      stats: exportStats,
      dailyData,
      period: rangeLabel,
      hospitalName: hospital?.name || 'Hospital',
    });
  };

  const handleSendEmail = async () => {
    if (!emailAddress.trim()) return;

    setIsSendingEmail(true);
    try {
      await sendReportByEmail({
        stats: exportStats,
        dailyData,
        period: rangeLabel,
        hospitalName: hospital?.name || 'Hospital',
        recipientEmail: emailAddress.trim(),
      });
      toast.success('Report sent');
      setEmailDialogOpen(false);
      setEmailAddress('');
    } catch (error) {
      toast.error('Could not send the report');
    } finally {
      setIsSendingEmail(false);
    }
  };

  const chartData =
    dailyData?.map((day) => ({
      date: format(parseISO(day.date), 'd MMM'),
      dateISO: day.date,
      consultations: day.consultations,
      prescriptions: day.prescriptions,
      revenue: day.revenue,
      patients: day.patients_seen,
    })) || [];

  const filteredDailyData = drillDate
    ? dailyData?.filter((day) => day.date === drillDate)
    : dailyData;

  const handleDrillDown = (metric: string, payload: any) => {
    const dateISO = payload?.payload?.dateISO;
    if (!dateISO) return;
    const next = new URLSearchParams(searchParams);
    next.set('metric', metric);
    next.set('date', dateISO);
    setSearchParams(next);
  };

  const clearDrillDown = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('metric');
    next.delete('date');
    setSearchParams(next);
  };

  const figure = (value: React.ReactNode) => (
    <StatValue
      isLoading={statsLoading}
      isError={statsError}
      value={value}
      resource="report figures"
    />
  );
  const hint = (measure: string, show = (value) => value) =>
    stats &&
    !statsError &&
    `${show(stats.week[measure])} ${stats.labels.week.toLowerCase()}, ${show(stats.month[measure])} ${stats.labels.month.toLowerCase()}`;
  const dayLabel = stats && stats.labels.today !== "Today's" ? stats.labels.today : 'Today';

  const total = (measure: string) =>
    filteredDailyData?.reduce((sum, day) => sum + day[measure], 0) || 0;
  const totals = {
    consultations: total('consultations'),
    prescriptions: total('prescriptions'),
    revenue: formatCurrency(total('revenue')),
    patients: total('patients_seen'),
  };

  const yoyTrend = (metric: { changePercent: number }) => ({
    value: Math.abs(metric.changePercent).toFixed(1),
    isPositive: metric.changePercent >= 0,
  });

  const dailyChart = {
    isLoading: dailyLoading,
    isError: dailyError,
    onRetry: () => void refetchDaily(),
    isEmpty: chartData.length === 0,
    empty: 'No activity in this date range',
  };

  return (
    <DashboardLayout>
      <div className="space-y-6">
        <PageHeader
          title="Reports"
          description={rangeLabel}
          actions={
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" disabled={!canExport}>
                  <Download aria-hidden="true" />
                  Export report
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {statsError && (
                  <DropdownMenuLabel className="max-w-60 font-normal text-muted-foreground">
                    The report totals did not load, so the export leaves them out.
                  </DropdownMenuLabel>
                )}
                <DropdownMenuItem onClick={handleExportCSV}>
                  <FileSpreadsheet aria-hidden="true" />
                  Export as CSV
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleExportPDF}>
                  <FileText aria-hidden="true" />
                  Export as PDF
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setEmailDialogOpen(true)}>
                  <Mail aria-hidden="true" />
                  Send by email
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          }
        />

        <Tabs defaultValue="overview">
          <TabsList>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="staff">Staff performance</TabsTrigger>
            <TabsTrigger value="trends">Monthly trends</TabsTrigger>
            <TabsTrigger value="appointments">Appointments</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-6">
            <section className="space-y-2">
              <h2 className="text-base font-semibold">{dayLabel}</h2>
              <StatGroup>
                <Stat
                  label="Consultations"
                  value={figure(stats?.today.consultations)}
                  hint={hint('consultations')}
                />
                <Stat
                  label="Prescriptions"
                  value={figure(stats?.today.prescriptions)}
                  hint={hint('prescriptions')}
                />
                <Stat
                  label="Revenue"
                  value={figure(formatCurrency(stats?.today.revenue))}
                  hint={hint('revenue', formatCurrency)}
                />
                <Stat
                  label="Patients seen"
                  value={figure(stats?.today.patients)}
                  hint={hint('patients')}
                />
              </StatGroup>
              {statsError && (
                <DataError resource="the report totals" onRetry={() => void refetchStats()} />
              )}
            </section>

            <div className="flex flex-wrap items-center gap-3">
              <DateRangePicker
                value={dateRange}
                onChange={(range) => setDateRange(range ?? { from: undefined })}
                className="w-full sm:w-auto"
              />
              {drillDate && (
                <>
                  <p className="text-sm">
                    Daily table shows {format(parseISO(drillDate), 'd MMM yyyy')} only
                  </p>
                  <Button variant="outline" onClick={clearDrillDown}>
                    Back to full range
                  </Button>
                </>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <ChartPanel
                {...dailyChart}
                title="Consultations and prescriptions"
                description="Per day. Select a bar to see that day in the table."
                resource="daily consultations and prescriptions"
                table={{
                  columns: ['Date', 'Consultations', 'Prescriptions'],
                  rows: chartData.map((day) => [day.date, day.consultations, day.prescriptions]),
                }}
              >
                {(R) => (
                  <R.BarChart data={chartData}>
                    <R.CartesianGrid {...gridProps} />
                    <R.XAxis dataKey="date" {...axisProps} />
                    <R.YAxis allowDecimals={false} width={40} {...axisProps} />
                    <R.Tooltip {...tooltipProps} />
                    <R.Legend {...legendProps} />
                    <R.Bar
                      dataKey="consultations"
                      name="Consultations"
                      fill={CHART_COLOR.consultations}
                      maxBarSize={28}
                      radius={[4, 4, 0, 0]}
                      onClick={(data) => handleDrillDown('consultations', data)}
                    />
                    <R.Bar
                      dataKey="prescriptions"
                      name="Prescriptions"
                      fill={CHART_COLOR.prescriptions}
                      maxBarSize={28}
                      radius={[4, 4, 0, 0]}
                      onClick={(data) => handleDrillDown('prescriptions', data)}
                    />
                  </R.BarChart>
                )}
              </ChartPanel>

              <ChartPanel
                {...dailyChart}
                title="Revenue"
                description="Amount paid, per day"
                resource="daily revenue"
                table={{
                  columns: ['Date', 'Revenue'],
                  rows: chartData.map((day) => [day.date, formatCurrency(day.revenue)]),
                }}
              >
                {(R) => (
                  <R.LineChart data={chartData} margin={{ right: 16 }}>
                    <R.CartesianGrid {...gridProps} />
                    <R.XAxis dataKey="date" {...axisProps} />
                    <R.YAxis
                      width={84}
                      tickFormatter={(value) => formatCurrency(value, { fractionDigits: 0 })}
                      {...axisProps}
                    />
                    <R.Tooltip
                      {...tooltipProps}
                      formatter={(value: number) => [formatCurrency(value), 'Revenue']}
                    />
                    <R.Line
                      type="linear"
                      dataKey="revenue"
                      stroke={CHART_COLOR.revenue}
                      strokeWidth={2}
                      dot={{ fill: CHART_COLOR.revenue, r: 3 }}
                      activeDot={{ onClick: (data) => handleDrillDown('revenue', data) }}
                    />
                  </R.LineChart>
                )}
              </ChartPanel>
            </div>

            <section className="space-y-2">
              <h2 className="text-base font-semibold">Compared with the same dates last year</h2>
              {yoyError ? (
                <DataError
                  resource="the comparison with last year"
                  onRetry={() => void refetchYoy()}
                />
              ) : yoyLoading ? (
                <Skeleton
                  className="h-20 w-full"
                  role="status"
                  aria-label="Loading the comparison with last year"
                />
              ) : yoyMetrics ? (
                <StatGroup className="grid-cols-1 sm:grid-cols-3">
                  <Stat
                    label="Revenue"
                    value={formatCurrency(yoyMetrics.revenue.current)}
                    trend={yoyTrend(yoyMetrics.revenue)}
                  />
                  <Stat
                    label="Patient volume"
                    value={yoyMetrics.patients.current}
                    trend={yoyTrend(yoyMetrics.patients)}
                  />
                  <Stat
                    label="Quality compliance"
                    value={`${yoyMetrics.quality.current.toFixed(1)}%`}
                    trend={yoyTrend(yoyMetrics.quality)}
                  />
                </StatGroup>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Choose a start and an end date to compare.
                </p>
              )}
            </section>

            <section className="min-w-0 space-y-2">
              <h2 className="text-base font-semibold">Daily breakdown</h2>
              {dailyError ? (
                <DataError resource="the daily breakdown" onRetry={() => void refetchDaily()} />
              ) : dailyLoading ? (
                <Skeleton
                  className="h-48 w-full"
                  role="status"
                  aria-label="Loading the daily breakdown"
                />
              ) : !filteredDailyData?.length ? (
                <p className="surface px-4 py-8 text-center text-sm text-muted-foreground">
                  No daily data available for the selected range.
                </p>
              ) : (
                <>
                  <div className="surface hidden overflow-hidden md:block">
                    <Table scrollLabel="Daily breakdown">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead className="text-right">Consultations</TableHead>
                          <TableHead className="text-right">Prescriptions</TableHead>
                          <TableHead className="text-right">Revenue</TableHead>
                          <TableHead className="text-right">Patients</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="tabular-nums">
                        {filteredDailyData.map((day) => (
                          <TableRow key={day.date}>
                            <TableCell>{format(parseISO(day.date), 'EEE d MMM yyyy')}</TableCell>
                            <TableCell className="text-right">{day.consultations}</TableCell>
                            <TableCell className="text-right">{day.prescriptions}</TableCell>
                            <TableCell className="text-right">
                              {formatCurrency(day.revenue)}
                            </TableCell>
                            <TableCell className="text-right">{day.patients_seen}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                      <TableFooter className="tabular-nums">
                        <TableRow>
                          <TableCell>Total</TableCell>
                          <TableCell className="text-right">{totals.consultations}</TableCell>
                          <TableCell className="text-right">{totals.prescriptions}</TableCell>
                          <TableCell className="text-right">{totals.revenue}</TableCell>
                          <TableCell className="text-right">{totals.patients}</TableCell>
                        </TableRow>
                      </TableFooter>
                    </Table>
                  </div>
                  <TableCardList>
                    {filteredDailyData.map((day) => (
                      <TableCard
                        key={day.date}
                        title={format(parseISO(day.date), 'EEE d MMM yyyy')}
                        fields={[
                          { label: 'Consultations', value: day.consultations },
                          { label: 'Prescriptions', value: day.prescriptions },
                          { label: 'Revenue', value: formatCurrency(day.revenue) },
                          { label: 'Patients', value: day.patients_seen },
                        ]}
                      />
                    ))}
                    <TableCard
                      title="Total"
                      fields={[
                        { label: 'Consultations', value: totals.consultations },
                        { label: 'Prescriptions', value: totals.prescriptions },
                        { label: 'Revenue', value: totals.revenue },
                        { label: 'Patients', value: totals.patients },
                      ]}
                    />
                  </TableCardList>
                </>
              )}
            </section>
          </TabsContent>

          <TabsContent value="staff">
            <StaffPerformanceChart />
          </TabsContent>

          <TabsContent value="trends">
            <MonthlyTrendsChart />
          </TabsContent>

          <TabsContent value="appointments">
            <AppointmentTypePieChart />
          </TabsContent>
        </Tabs>

        <Dialog open={emailDialogOpen} onOpenChange={setEmailDialogOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Send report by email</DialogTitle>
              <DialogDescription>
                The report for {rangeLabel} is sent to this address.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor="email">Email address</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                value={emailAddress}
                onChange={(e) => setEmailAddress(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEmailDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={handleSendEmail}
                disabled={!emailAddress.trim()}
                loading={isSendingEmail}
              >
                Send report
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
