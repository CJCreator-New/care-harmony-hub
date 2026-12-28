import { useState } from 'react';
import { Bell, CalendarX2, MoreHorizontal, Plus, Search, Trash2, Users } from 'lucide-react';

import { DataError, StatValue } from '@/components/common/DataStatus';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Combobox } from '@/components/ui/combobox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Pagination } from '@/components/ui/pagination';
import { PhoneInput } from '@/components/ui/phone-input';
import { Progress } from '@/components/ui/progress';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SkeletonList } from '@/components/ui/skeleton';
import { toastWithUndo } from '@/components/ui/sonner';
import { Stat, StatGroup } from '@/components/ui/stat-group';
import { Stepper } from '@/components/ui/stepper';
import { Switch } from '@/components/ui/switch';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';

const PATIENTS = [
  { value: '1', label: 'Balasubramaniam Venkataraghavan', detail: 'MRN-2610529' },
  { value: '2', label: 'Fatima Begum', detail: 'MRN-2610492' },
  { value: '3', label: 'Fatima Bee', detail: 'MRN-2610493' },
  { value: '4', label: 'Thomas Kurian', detail: 'MRN-2610603' },
];

const COLOURS = {
  Neutral: [
    'background',
    'card',
    'muted',
    'accent',
    'border',
    'border-strong',
    'input',
    'muted-foreground',
    'foreground',
  ],
  Brand: ['primary', 'primary-hover', 'primary-subtle', 'primary-border', 'ring'],
  Status: [
    'critical',
    'destructive',
    'destructive-subtle',
    'destructive-border',
    'warning',
    'warning-subtle',
    'warning-border',
    'success',
    'success-subtle',
    'success-border',
    'info',
    'info-subtle',
    'info-border',
  ],
  Charts: ['chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5', 'chart-6'],
};

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} data-gallery={id} className="space-y-4 border-t pt-6">
      <h2 id={id} className="text-xl">
        {title}
      </h2>
      {children}
    </section>
  );
}

function State({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 space-y-2">
      <p className="eyebrow">{name}</p>
      {children}
    </div>
  );
}

/** Every shared component in every state. Development only; the visual tests take their pictures here. */
export default function DesignSystemPage() {
  const [priority, setPriority] = useState('all');
  const [patient, setPatient] = useState('2');
  const [phone, setPhone] = useState('9840012345');
  const [step, setStep] = useState(2);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto max-w-page space-y-10 px-4 py-8 focus:outline-none sm:px-6"
    >
      <PageHeader
        title="Design system"
        description="Components and states used across CareHarmony HIMS. Rules are in docs/product/DESIGN_SYSTEM.md."
        actions={<ThemeToggle />}
      />

      <Section id="colour" title="Colour">
        {Object.entries(COLOURS).map(([group, names]) => (
          <State key={group} name={group}>
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-3">
              {names.map((name) => (
                <li key={name} className="text-xs">
                  <span
                    className="mb-1 block h-12 rounded-lg border"
                    style={{ background: `hsl(var(--${name}))` }}
                  />
                  {name}
                </li>
              ))}
            </ul>
          </State>
        ))}
      </Section>

      <Section id="type" title="Type">
        {(
          [
            'text-6xl',
            'text-4xl',
            'text-2xl',
            'text-xl',
            'text-lg',
            'text-base',
            'text-sm',
            'text-xs',
          ] as const
        ).map((size) => (
          <p
            key={size}
            className={`${size} ${size === 'text-6xl' || size === 'text-4xl' ? 'font-semibold' : ''} break-words`}
          >
            Paracetamol 650 mg, ₹1,24,500
          </p>
        ))}
        <p className="text-sm">
          Identifiers use the mono face: <span className="identifier">MRN-2610529</span>,{' '}
          <span className="identifier">INV-0O1lI5S</span>
        </p>
      </Section>

      <Section id="buttons" title="Buttons">
        <div className="space-y-3">
          {(['default', 'outline', 'secondary', 'ghost', 'destructive', 'link'] as const).map(
            (variant) => (
              <div key={variant} className="flex flex-wrap items-center gap-3">
                <Button variant={variant}>Record vitals</Button>
                <Button variant={variant}>
                  <Plus aria-hidden="true" />
                  Add walk-in
                </Button>
                <Button variant={variant} loading>
                  Saving
                </Button>
                <Button variant={variant} disabled>
                  Disabled
                </Button>
                <Button variant={variant} size="sm">
                  Small
                </Button>
                <Button variant={variant} size="icon" aria-label={`Notifications, ${variant}`}>
                  <Bell />
                </Button>
              </div>
            )
          )}
        </div>
      </Section>

      <Section id="status" title="Priority and status">
        <div className="flex flex-wrap gap-2">
          <Badge variant="emergency">Emergency</Badge>
          <Badge variant="urgent">Urgent</Badge>
          <Badge variant="normal">Normal</Badge>
          <Badge variant="low">Low</Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge>Selected</Badge>
          <Badge variant="secondary">Doctor</Badge>
          <Badge variant="outline">Draft</Badge>
          <Badge variant="info">In consultation</Badge>
          <Badge variant="success">Verified</Badge>
          <Badge variant="warning">Low stock</Badge>
          <Badge variant="destructive">Overdue</Badge>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <Alert>
            <AlertTitle>Fasting sample needed</AlertTitle>
            <AlertDescription>
              Tell the patient not to eat for 8 hours before the test.
            </AlertDescription>
          </Alert>
          <Alert variant="info">
            <AlertTitle>Two results are ready</AlertTitle>
            <AlertDescription>Review them before the next visit.</AlertDescription>
          </Alert>
          <Alert variant="success">
            <AlertTitle>Read-back recorded</AlertTitle>
            <AlertDescription>Escalation has stopped for this result.</AlertDescription>
          </Alert>
          <Alert variant="warning">
            <AlertTitle>Interaction: warfarin and ibuprofen</AlertTitle>
            <AlertDescription>Raised bleeding risk. Consider paracetamol.</AlertDescription>
          </Alert>
          <Alert variant="destructive">
            <AlertTitle>Penicillin allergy</AlertTitle>
            <AlertDescription>Amoxicillin cannot be prescribed for this patient.</AlertDescription>
          </Alert>
        </div>
      </Section>

      <Section id="forms" title="Form controls">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <State name="Default">
            <Label htmlFor="g-default">Temperature (°C)</Label>
            <Input
              id="g-default"
              inputMode="decimal"
              placeholder="37.0"
              aria-describedby="g-default-help"
            />
            <p id="g-default-help" className="text-xs text-muted-foreground">
              Normal range 36.1 to 37.2
            </p>
          </State>
          <State name="Filled">
            <Label htmlFor="g-filled">Reason for visit</Label>
            <Input
              id="g-filled"
              defaultValue="Follow-up after appendicectomy, wound review and suture removal"
            />
          </State>
          <State name="Error">
            <Label htmlFor="g-error">Date of birth</Label>
            <Input
              id="g-error"
              defaultValue="31 Feb 1984"
              aria-invalid="true"
              aria-describedby="g-error-text"
            />
            <p id="g-error-text" className="text-sm text-destructive">
              February has no 31st. Check the day.
            </p>
          </State>
          <State name="Disabled">
            <Label htmlFor="g-disabled">MRN</Label>
            <Input id="g-disabled" defaultValue="MRN-2610529" disabled />
          </State>
          <State name="Phone, grouped when left">
            <Label htmlFor="g-phone">Mobile number</Label>
            <PhoneInput id="g-phone" value={phone} onChange={setPhone} />
          </State>
          <State name="Combobox">
            <Label htmlFor="g-combobox">Patient</Label>
            <Combobox
              id="g-combobox"
              options={PATIENTS}
              value={patient}
              onValueChange={setPatient}
              placeholder="Choose a patient"
              searchPlaceholder="Name or MRN"
            />
          </State>
          <State name="Select">
            <Label htmlFor="g-select">Department</Label>
            <Select defaultValue="gm">
              <SelectTrigger id="g-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="gm">General medicine</SelectItem>
                <SelectItem value="ca">Cardiology</SelectItem>
              </SelectContent>
            </Select>
          </State>
          <State name="Text area">
            <Label htmlFor="g-textarea">Nursing note</Label>
            <Textarea id="g-textarea" defaultValue="Comfortable at rest. Tolerating oral fluids." />
          </State>
          <State name="Choices">
            <div className="flex items-center gap-2">
              <Checkbox id="g-check" defaultChecked />
              <Label htmlFor="g-check">Consent signed</Label>
            </div>
            <RadioGroup defaultValue="cash" className="flex gap-6">
              <div className="flex items-center gap-2">
                <RadioGroupItem value="cash" id="g-cash" />
                <Label htmlFor="g-cash">Cash</Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="upi" id="g-upi" />
                <Label htmlFor="g-upi">UPI</Label>
              </div>
            </RadioGroup>
            <div className="flex items-center gap-2">
              <Switch id="g-switch" defaultChecked />
              <Label htmlFor="g-switch">SMS reminders</Label>
            </div>
          </State>
        </div>
      </Section>

      <Section id="navigation" title="Switching and progress">
        <Stepper
          label="Consultation"
          steps={['Complaint', 'Examination', 'Diagnosis', 'Prescription', 'Summary'].map(
            (label) => ({ id: label, label })
          )}
          current={step}
          onStepSelect={setStep}
        />
        <SegmentedControl
          label="Priority"
          value={priority}
          onValueChange={setPriority}
          options={[
            { value: 'all', label: 'All', count: 6 },
            { value: 'urgent', label: 'Urgent', count: 2 },
            { value: 'normal', label: 'Normal', count: 4 },
          ]}
        />
        <Tabs defaultValue="visits">
          <TabsList>
            <TabsTrigger value="visits">Visits</TabsTrigger>
            <TabsTrigger value="results">Results</TabsTrigger>
            <TabsTrigger value="documents">Documents</TabsTrigger>
          </TabsList>
          <TabsContent value="visits" className="text-sm">
            Last seen 3 Mar 2026 by Dr Meera Krishnan.
          </TabsContent>
          <TabsContent value="results" className="text-sm">
            No results since the last visit.
          </TabsContent>
          <TabsContent value="documents" className="text-sm">
            Discharge summary, 12 Jan 2026.
          </TabsContent>
        </Tabs>
        <Progress value={60} aria-label="Upload progress" className="max-w-sm" />
        <Pagination
          currentPage={1}
          totalPages={8}
          pageSize={25}
          totalCount={187}
          onPageChange={() => {}}
          onNext={() => {}}
          onPrevious={() => {}}
        />
      </Section>

      <Section id="figures" title="Figures">
        <StatGroup>
          <Stat label="Waiting" value={6} hint="longest 41 min" />
          <Stat label="Critical results" value={1} tone="critical" hint="8 min open" />
          <Stat label="Low stock" value={3} tone="warning" />
          <Stat label="Collected today" value="₹1,24,500" trend={{ value: 8, isPositive: true }} />
          <Stat label="Loading" value={<StatValue isLoading isError={false} value={0} />} />
          <Stat label="Failed to load" value={<StatValue isLoading={false} isError value={0} />} />
        </StatGroup>
      </Section>

      <Section id="states" title="List states">
        <div className="grid gap-6 lg:grid-cols-2">
          <State name="Loading">
            <SkeletonList items={2} />
          </State>
          <State name="Failed">
            <DataError resource="the queue" onRetry={() => {}} />
          </State>
          <State name="Empty">
            <Card>
              <EmptyState
                icon={Users}
                title="No patients waiting"
                description="Patients appear here after check-in."
                action={<Button>Add walk-in</Button>}
              />
            </Card>
          </State>
          <State name="Empty after filtering">
            <Card>
              <EmptyState
                icon={Search}
                title="No match for “Ramanathan”"
                description="Try the MRN or phone number."
                action={<Button variant="outline">Clear search</Button>}
              />
            </Card>
          </State>
        </div>
      </Section>

      <Section id="table" title="Table and card">
        <div className="surface overflow-hidden">
          <Table scrollLabel="Example queue">
            <TableHeader>
              <TableRow>
                <TableHead>Patient</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead className="text-right">Waiting</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {PATIENTS.slice(0, 3).map((row, index) => (
                <TableRow key={row.value}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <Avatar className="size-8">
                        <AvatarFallback>{row.label.slice(0, 1)}</AvatarFallback>
                      </Avatar>
                      <div>
                        <p className="font-medium">{row.label}</p>
                        <p className="identifier text-muted-foreground">{row.detail}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={(['emergency', 'urgent', 'normal'] as const)[index]}>
                      {['Emergency', 'Urgent', 'Normal'][index]}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">{[6, 18, 41][index]} min</TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`More actions for ${row.label}`}
                        >
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem>Record vitals</DropdownMenuItem>
                        <DropdownMenuItem>Route to doctor</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem>
                          <CalendarX2 aria-hidden="true" />
                          Mark as left
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <Card className="max-w-md">
          <CardHeader>
            <CardTitle>Next appointment</CardTitle>
            <CardDescription>Thu 19 Mar 2026, 10:30</CardDescription>
          </CardHeader>
          <CardContent className="text-sm">Dr Meera Krishnan, General medicine, Room 4</CardContent>
        </Card>
      </Section>

      <Section id="overlays" title="Overlays and undo">
        <div className="flex flex-wrap items-center gap-3">
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="outline">Open dialog</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Route patient to a doctor</DialogTitle>
                <DialogDescription>Fatima Begum, waiting 18 min in Cardiology.</DialogDescription>
              </DialogHeader>
              <div className="space-y-2">
                <Label htmlFor="g-dialog">Note for the doctor</Label>
                <Input id="g-dialog" />
              </div>
              <DialogFooter>
                <Button>Route patient</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Button variant="outline" onClick={() => toastWithUndo('Task removed', () => undefined)}>
            <Trash2 aria-hidden="true" />
            Remove with undo
          </Button>
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            Search <Kbd keys={['mod', 'K']} />
          </span>
        </div>
      </Section>
    </main>
  );
}
