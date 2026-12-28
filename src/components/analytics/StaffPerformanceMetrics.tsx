import { Link } from 'react-router-dom';
import { TriangleAlert } from 'lucide-react';
import { DataError, StatValue } from '@/components/common/DataStatus';
import {
  axisProps,
  CHART_COLOR,
  ChartPanel,
  gridProps,
  legendProps,
  tooltipProps,
} from '@/components/reports/ChartPanel';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { useDoctorStats } from '@/hooks/useDoctorStats';

/*
 * Everything in this block is a sample. Nothing in the app measures it yet, so it always carries
 * the "Example" label on screen.
 */
const SAMPLE_FIGURES = (role: 'nurse' | 'admin') => [
  { label: 'Patient Throughput', value: role === 'nurse' ? '18 daily' : '24 daily', peers: '15' },
  { label: 'Completion Rate', value: '96%', peers: '92%' },
  { label: 'Avg Turnaround', value: '14 min', peers: '18 min' },
  { label: 'Patient Satisfaction', value: '4.8 of 5', peers: '4.3' },
];

const SAMPLE_SKILLS = [
  { skill: 'Accuracy', you: 98, others: 99 },
  { skill: 'Speed', you: 85, others: 90 },
  { skill: 'Documentation', you: 92, others: 95 },
  { skill: 'Communication', you: 88, others: 92 },
  { skill: 'Compliance', you: 100, others: 100 },
];

const SAMPLE_WEEK = [
  { day: 'Mon', you: 12, others: 10 },
  { day: 'Tue', you: 15, others: 11 },
  { day: 'Wed', you: 14, others: 10 },
  { day: 'Thu', you: 19, others: 12 },
  { day: 'Fri', you: 16, others: 11 },
];

const SAMPLE_NOTES = [
  {
    title: 'Achievements',
    items: [
      { name: 'Patient care', text: 'Highest satisfaction rating in the ward for 2 weeks.' },
      { name: 'On time', text: 'Zero discharge delays this week.' },
    ],
  },
  {
    title: 'Focus areas',
    items: [
      {
        name: 'Documentation',
        text: 'Average time to finalize notes is 15% slower than peers.',
        link: { to: '/voice-clinical-notes', label: 'Open voice clinical notes' },
      },
      {
        name: 'Continuing education',
        text: '3 required modules are due next week.',
        link: { to: '/consultations', label: 'Open consultations' },
      },
    ],
  },
];

const staticPanel = {
  isLoading: false,
  isError: false,
  onRetry: () => {},
  isEmpty: false,
  empty: '',
};

export function StaffPerformanceMetrics({ role }: { role: 'doctor' | 'nurse' | 'admin' }) {
  const { data: doctorStats, isError, refetch } = useDoctorStats();

  const doctorFigure = (value: number | undefined, unit: string) => (
    <StatValue
      isLoading={!doctorStats}
      isError={false}
      value={`${value ?? 0} ${unit}`}
      resource="your performance metrics"
    />
  );

  return (
    <div className="space-y-6">
      {/* Doctor figures come from a live query. When it fails they are replaced by an error, not 0. */}
      {role === 'doctor' && (
        <section aria-labelledby="my-performance" className="space-y-3">
          <h2 id="my-performance" className="text-base font-semibold">
            Your figures
          </h2>
          {isError ? (
            <DataError resource="your performance metrics" onRetry={() => void refetch()} />
          ) : (
            <StatGroup className="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
              <Stat
                label="Patient Throughput"
                value={doctorFigure(doctorStats?.todaysPatients, 'today')}
              />
              <Stat
                label="Consultations Completed"
                value={doctorFigure(doctorStats?.completedConsultations, 'today')}
              />
              <Stat
                label="Avg Turnaround"
                value={doctorFigure(doctorStats?.avgConsultationDuration, 'min')}
              />
              <Stat
                label="Pending Follow-ups"
                value={doctorFigure(doctorStats?.pendingFollowUps, 'due')}
              />
            </StatGroup>
          )}
        </section>
      )}

      <section aria-labelledby="peer-comparison" className="space-y-3">
        <h2
          id="peer-comparison"
          className="flex flex-wrap items-center gap-2 text-base font-semibold"
        >
          Comparison with peers
          <Badge variant="warning">Example</Badge>
        </h2>
        <Alert variant="warning" role="note">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription>
            Every figure and note in this section is a sample. None of it is measured, so do not use
            it to judge anyone's work.
          </AlertDescription>
        </Alert>

        {role !== 'doctor' && (
          <StatGroup className="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
            {SAMPLE_FIGURES(role).map((figure) => (
              <Stat
                key={figure.label}
                label={figure.label}
                value={figure.value}
                hint={`Peers: ${figure.peers}`}
              />
            ))}
          </StatGroup>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ChartPanel
            {...staticPanel}
            title="Skills and compliance"
            description="Example. Score out of 100"
            resource="sample skill scores"
            table={{
              columns: ['Skill', 'You', 'Top 10%'],
              rows: SAMPLE_SKILLS.map((row) => [row.skill, row.you, row.others]),
            }}
          >
            {(R) => (
              <R.BarChart data={SAMPLE_SKILLS} layout="vertical">
                <R.CartesianGrid {...gridProps} horizontal={false} vertical />
                <R.XAxis type="number" domain={[0, 100]} {...axisProps} />
                <R.YAxis type="category" dataKey="skill" width={112} {...axisProps} />
                <R.Tooltip {...tooltipProps} />
                <R.Legend {...legendProps} />
                <R.Bar dataKey="you" name="You" fill={CHART_COLOR.consultations} />
                <R.Bar dataKey="others" name="Top 10%" fill={CHART_COLOR.prescriptions} />
              </R.BarChart>
            )}
          </ChartPanel>

          <ChartPanel
            {...staticPanel}
            title="Patients a day"
            description="Example. This week"
            resource="sample patients a day"
            table={{
              columns: ['Day', 'You', 'Peer average'],
              rows: SAMPLE_WEEK.map((row) => [row.day, row.you, row.others]),
            }}
          >
            {(R) => (
              <R.BarChart data={SAMPLE_WEEK}>
                <R.CartesianGrid {...gridProps} />
                <R.XAxis dataKey="day" {...axisProps} />
                <R.YAxis width={32} {...axisProps} />
                <R.Tooltip {...tooltipProps} />
                <R.Legend {...legendProps} />
                <R.Bar dataKey="you" name="You" fill={CHART_COLOR.consultations} />
                <R.Bar dataKey="others" name="Peer average" fill={CHART_COLOR.prescriptions} />
              </R.BarChart>
            )}
          </ChartPanel>

          {SAMPLE_NOTES.map(({ title, items }) => (
            <section key={title} className="surface min-w-0">
              <h3 className="flex flex-wrap items-center gap-2 border-b px-4 py-3 text-base font-semibold">
                {title}
                <Badge variant="warning">Example</Badge>
              </h3>
              <ul className="divide-y text-sm">
                {items.map((item) => (
                  <li key={item.name} className="px-4 py-3">
                    <p className="font-medium">{item.name}</p>
                    <p className="text-muted-foreground">{item.text}</p>
                    {'link' in item && item.link && (
                      <Button variant="link" className="h-auto px-0 py-1" asChild>
                        <Link to={item.link.to}>{item.link.label}</Link>
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>
    </div>
  );
}
