import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Users,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Award,
} from 'lucide-react';
import { ChartSkeleton, useRecharts } from '@/components/ui/lazy-chart';
import { useDoctorStats } from '@/hooks/useDoctorStats';
import { DataError } from '@/components/common/DataStatus';

interface MetricData {
  name: string;
  value: number;
  peerAverage: number;
  unit: string;
  trend: 'up' | 'down' | 'stable';
}

interface PeerComparison {
  metric: string;
  personal: number;
  peerAvg: number;
  top10: number;
}

export function StaffPerformanceMetrics({ role }: { role: 'doctor' | 'nurse' | 'admin' }) {
  const { components: Recharts, loading: rechartsLoading } = useRecharts();
  const {
    data: doctorStats,
    isError: doctorStatsError,
    refetch: refetchDoctorStats,
  } = useDoctorStats();
  // Doctor metrics come from a live query. When it fails they are replaced by an error, not 0.
  const doctorMetricsUnavailable = role === 'doctor' && doctorStatsError;
  const personalMetrics: MetricData[] = useMemo(() => {
    if (role === 'doctor') {
      return [
        {
          name: 'Patient Throughput',
          value: doctorStats?.todaysPatients ?? 0,
          peerAverage: 12,
          unit: ' today',
          trend: (doctorStats?.todaysPatients ?? 0) >= 12 ? 'up' : 'stable',
        },
        {
          name: 'Consultations Completed',
          value: doctorStats?.completedConsultations ?? 0,
          peerAverage: 8,
          unit: ' today',
          trend: (doctorStats?.completedConsultations ?? 0) >= 8 ? 'up' : 'stable',
        },
        {
          name: 'Avg Turnaround',
          value: doctorStats?.avgConsultationDuration ?? 0,
          peerAverage: 18,
          unit: ' mins',
          trend: 'down',
        },
        {
          name: 'Pending Follow-ups',
          value: doctorStats?.pendingFollowUps ?? 0,
          peerAverage: 3,
          unit: ' due',
          trend: (doctorStats?.pendingFollowUps ?? 0) > 3 ? 'down' : 'stable',
        },
      ];
    }

    return [
      {
        name: 'Patient Throughput',
        value: role === 'nurse' ? 18 : 24,
        peerAverage: 15,
        unit: 'daily',
        trend: 'up',
      },
      { name: 'Completion Rate', value: 96, peerAverage: 92, unit: '%', trend: 'stable' },
      { name: 'Avg Turnaround', value: 14, peerAverage: 18, unit: 'mins', trend: 'down' },
      { name: 'Patient Satisfaction', value: 4.8, peerAverage: 4.3, unit: '/ 5.0', trend: 'up' },
    ];
  }, [doctorStats, role]);

  const radarData: PeerComparison[] = useMemo(
    () => [
      { metric: 'Accuracy', personal: 98, peerAvg: 94, top10: 99 },
      { metric: 'Speed', personal: 85, peerAvg: 70, top10: 90 },
      { metric: 'Documentation', personal: 92, peerAvg: 80, top10: 95 },
      { metric: 'Communication', personal: 88, peerAvg: 85, top10: 92 },
      { metric: 'Compliance', personal: 100, peerAvg: 96, top10: 100 },
    ],
    []
  );

  const productivityTrend = [
    { day: 'Mon', personal: 12, avg: 10 },
    { day: 'Tue', personal: 15, avg: 11 },
    { day: 'Wed', personal: 14, avg: 10 },
    { day: 'Thu', personal: 19, avg: 12 },
    { day: 'Fri', personal: 16, avg: 11 },
  ];

  const getTrendIcon = (trend: string, isLowerBetter: boolean = false) => {
    if (trend === 'stable') return <Minus className="h-4 w-4 text-muted-foreground" />;

    const isUp = trend === 'up';
    const isGood = isLowerBetter ? !isUp : isUp;

    if (isUp)
      return <TrendingUp className={`h-4 w-4 ${isGood ? 'text-success' : 'text-destructive'}`} />;
    return <TrendingDown className={`h-4 w-4 ${isGood ? 'text-success' : 'text-destructive'}`} />;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Performance Analytics</h2>
          <p className="text-muted-foreground">
            Comparative benchmarking against department averages
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="gap-1 flex py-1">
            <Award className="h-4 w-4 text-primary" />
            Top 5% in Department
          </Badge>
          <Badge variant="secondary" className="py-1">
            Last 30 Days
          </Badge>
        </div>
      </div>

      {doctorMetricsUnavailable && (
        <DataError resource="your performance metrics" onRetry={() => void refetchDoctorStats()} />
      )}

      {!doctorMetricsUnavailable && (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {personalMetrics.map((m) => (
            <Card key={m.name}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">{m.name}</CardTitle>
                {getTrendIcon(m.trend, m.name.includes('Turnaround'))}
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {m.value}
                  {m.unit}
                </div>
                <p className="text-xs text-muted-foreground">
                  Peer average: {m.peerAverage}
                  {m.unit}
                  <span
                    className={`ml-1 ${m.value > m.peerAverage ? 'text-success' : 'text-muted-foreground'}`}
                  >
                    ({Math.round(((m.value - m.peerAverage) / m.peerAverage) * 100)}%)
                  </span>
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-7">
        <Card className="col-span-4">
          <CardHeader>
            <CardTitle>Skill Proficiency & Compliance</CardTitle>
            <CardDescription>Multi-dimensional performance vs top 10% benchmark</CardDescription>
          </CardHeader>
          <CardContent className="h-[300px]">
            {rechartsLoading || !Recharts ? (
              <ChartSkeleton />
            ) : (
              <Recharts.ResponsiveContainer width="100%" height="100%">
                <Recharts.RadarChart cx="50%" cy="50%" outerRadius="80%" data={radarData}>
                  <Recharts.PolarGrid />
                  <Recharts.PolarAngleAxis dataKey="metric" />
                  <Recharts.PolarRadiusAxis angle={30} domain={[0, 100]} />
                  <Recharts.Radar
                    name="You"
                    dataKey="personal"
                    stroke="hsl(var(--primary))"
                    fill="hsl(var(--primary))"
                    fillOpacity={0.6}
                  />
                  <Recharts.Radar
                    name="Top 10%"
                    dataKey="top10"
                    stroke="hsl(var(--muted-foreground))"
                    fill="hsl(var(--muted-foreground))"
                    fillOpacity={0.1}
                  />
                  <Recharts.Legend />
                </Recharts.RadarChart>
              </Recharts.ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="col-span-3">
          <CardHeader>
            <CardTitle>Productivity Trend</CardTitle>
            <CardDescription>Daily throughput vs average</CardDescription>
          </CardHeader>
          <CardContent className="h-[300px]">
            {rechartsLoading || !Recharts ? (
              <ChartSkeleton />
            ) : (
              <Recharts.ResponsiveContainer width="100%" height="100%">
                <Recharts.BarChart data={productivityTrend}>
                  <Recharts.CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <Recharts.XAxis dataKey="day" axisLine={false} tickLine={false} />
                  <Recharts.YAxis axisLine={false} tickLine={false} />
                  <Recharts.Tooltip
                    cursor={{ fill: 'transparent' }}
                    contentStyle={{
                      borderRadius: '8px',
                      border: 'none',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                    }}
                  />
                  <Recharts.Bar
                    dataKey="personal"
                    name="Personal"
                    fill="hsl(var(--primary))"
                    radius={[4, 4, 0, 0]}
                    barSize={30}
                  />
                  <Recharts.Bar
                    dataKey="avg"
                    name="Peer Average"
                    fill="hsl(var(--muted))"
                    radius={[4, 4, 0, 0]}
                    barSize={30}
                  />
                  <Recharts.Legend />
                </Recharts.BarChart>
              </Recharts.ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-success" />
              Achievements
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4 p-3 rounded-lg border bg-accent/10">
              <div className="h-10 w-10 rounded-full bg-primary/20 flex items-center justify-center">
                <Users className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="font-medium">Patient Champion</p>
                <p className="text-sm text-muted-foreground">
                  Highest satisfaction rating in the ward for 2 weeks.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-4 p-3 rounded-lg border">
              <div className="h-10 w-10 rounded-full bg-info-subtle flex items-center justify-center">
                <Clock className="h-5 w-5 text-info" />
              </div>
              <div>
                <p className="font-medium">Punctuality Award</p>
                <p className="text-sm text-muted-foreground">Zero discharge delays this week.</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-warning" />
              Focus Areas
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="p-3 rounded-lg border-l-4 border-warning bg-warning-subtle">
              <p className="font-medium text-warning">Documentation Lag</p>
              <p className="text-sm text-warning">
                Average time to finalize notes is 15% slower than peers.
              </p>
              <Button
                variant="link"
                size="sm"
                className="px-0 h-auto text-warning font-bold"
                asChild
              >
                <Link to="/voice-clinical-notes">Improve Now →</Link>
              </Button>
            </div>
            <div className="p-3 rounded-lg border-l-4 border-info bg-info-subtle">
              <p className="font-medium text-info">CE Credits</p>
              <p className="text-sm text-info">
                3 required continuing education modules are due next week.
              </p>
              <Button variant="link" size="sm" className="px-0 h-auto text-info font-bold" asChild>
                <Link to="/consultations">View Modules →</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
