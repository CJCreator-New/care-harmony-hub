import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Plus, Search, TestTube2 } from 'lucide-react';
import { toast } from 'sonner';

import { DataError } from '@/components/common/DataStatus';
import { PriorityBadge } from '@/components/common/PriorityBadge';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SegmentedControl } from '@/components/ui/segmented-control';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SkeletonTable } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCard,
  TableCardList,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/contexts/AuthContext';
import { useSampleTracking, type LabSample } from '@/hooks/useSampleTracking';
import { usePatients } from '@/lib/hooks/patients';
import { cn } from '@/lib/utils';

const STATUS: Record<string, { label: string; variant: BadgeProps['variant'] }> = {
  collected: { label: 'Collected', variant: 'secondary' },
  received: { label: 'Received', variant: 'secondary' },
  processing: { label: 'Processing', variant: 'secondary' },
  completed: { label: 'Completed', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'destructive' },
};

type View = 'all' | 'urgent' | 'overdue';

/** What the status dialog starts with when a sample is opened from the urgent or overdue list. */
const VIEW_NOTES = {
  urgent: 'Urgent processing initiated',
  overdue: 'Processing overdue sample',
};

const NOTHING_IN_VIEW: Record<View, string> = {
  all: 'No samples yet',
  urgent: 'No urgent samples',
  overdue: 'No overdue samples',
};

function sinceCollection(collectedAt: string) {
  const minutes = Math.floor((Date.now() - new Date(collectedAt).getTime()) / 60000);
  return minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} h ago`;
}

interface SampleTrackingProps {
  className?: string;
}

export function SampleTracking({ className }: SampleTrackingProps) {
  const { profile } = useAuth();
  const {
    samples,
    error,
    createSample,
    updateSampleStatus,
    trackSampleMovement,
    urgentSamples,
    overdueSamples,
  } = useSampleTracking();

  const queryClient = useQueryClient();
  const [view, setView] = useState<View>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isUpdateDialogOpen, setIsUpdateDialogOpen] = useState(false);
  const [selectedSample, setSelectedSample] = useState<LabSample | null>(null);
  const [errors, setErrors] = useState<{
    sample_id?: string;
    patient_id?: string;
    test_type?: string;
  }>({});

  // Generate Sample ID when modal opens (BUG-009)
  useEffect(() => {
    if (isCreateDialogOpen) {
      setNewSample((prev) => ({
        ...prev,
        sample_id: `LAB-${new Date().getFullYear()}-${String((samples?.length || 0) + 1).padStart(3, '0')}`,
        patient_id: '',
        test_type: '',
        priority: 'routine',
        location: '',
        temperature: '',
        volume: '',
        notes: '',
      }));
      setErrors({});
    }
  }, [isCreateDialogOpen, samples?.length]);

  const { data: patientsData } = usePatients({ limit: 100 });
  const patients = patientsData?.patients || [];

  // Form states
  const [newSample, setNewSample] = useState({
    sample_id: '', // Will be auto-populated on open (BUG-009)
    patient_id: '',
    test_type: '',
    priority: 'routine' as const,
    location: '',
    temperature: '',
    volume: '',
    notes: '',
  });

  const [updateData, setUpdateData] = useState<{
    status: 'collected' | 'received' | 'processing' | 'completed' | 'rejected';
    technician_id: string;
    notes: string;
    rejection_reason: string;
  }>({
    status: 'received',
    technician_id: '',
    notes: '',
    rejection_reason: '',
  });

  const handleCreateSample = () => {
    if (!profile?.id) return;
    const validationErrors: { sample_id?: string; patient_id?: string; test_type?: string } = {};
    if (!newSample.sample_id.trim()) validationErrors.sample_id = 'Sample ID is required';
    if (!newSample.patient_id.trim()) validationErrors.patient_id = 'Patient is required';
    if (!newSample.test_type.trim()) validationErrors.test_type = 'Test type is required';
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      toast.error('Fill in the required fields');
      return;
    }
    setErrors({});

    createSample({
      sample_id: newSample.sample_id,
      patient_id: newSample.patient_id,
      test_type: newSample.test_type,
      status: 'collected',
      priority: newSample.priority,
      collected_at: new Date().toISOString(),
      collector_id: profile.id,
      location: newSample.location,
      temperature: newSample.temperature ? parseFloat(newSample.temperature) : undefined,
      volume: newSample.volume,
      notes: newSample.notes,
      hospital_id: profile.hospital_id || '',
    });

    setNewSample({
      sample_id: `LAB-${new Date().getFullYear()}-${String((samples?.length || 0) + 2).padStart(3, '0')}`,
      patient_id: '',
      test_type: '',
      priority: 'routine',
      location: '',
      temperature: '',
      volume: '',
      notes: '',
    });
    setIsCreateDialogOpen(false);
  };

  const handleUpdateSample = () => {
    if (!selectedSample) return;

    updateSampleStatus({
      sampleId: selectedSample.id,
      status: updateData.status,
      technician_id: updateData.technician_id || undefined,
      notes: updateData.notes,
      rejection_reason: updateData.rejection_reason,
    });

    // Track the status change
    trackSampleMovement({
      sample_id: selectedSample.id,
      location: selectedSample.location,
      action: updateData.status as any,
      user_id: profile?.id || '',
      temperature: selectedSample.temperature,
      notes: updateData.notes,
      hospital_id: profile?.hospital_id || '',
    });

    setIsUpdateDialogOpen(false);
    setSelectedSample(null);
  };

  const samplesInView = { all: samples ?? [], urgent: urgentSamples, overdue: overdueSamples }[
    view
  ];
  const isFiltered = searchTerm !== '' || statusFilter !== 'all';
  const filteredSamples = samplesInView.filter((sample) => {
    const matchesSearch =
      searchTerm === '' ||
      sample.sample_id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      sample.patient?.first_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      sample.patient?.last_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      sample.test_type.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = statusFilter === 'all' || sample.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const openUpdate = (sample: LabSample) => {
    setSelectedSample(sample);
    setUpdateData(
      view === 'all'
        ? {
            status: sample.status,
            technician_id: sample.technician_id || '',
            notes: '',
            rejection_reason: '',
          }
        : {
            status: 'processing',
            technician_id: profile?.id || '',
            notes: VIEW_NOTES[view],
            rejection_reason: '',
          }
    );
    setIsUpdateDialogOpen(true);
  };

  const statusBadge = (status: string) => {
    const { label, variant } = STATUS[status] ?? { label: status, variant: 'secondary' };
    return <Badge variant={variant}>{label}</Badge>;
  };
  const patientName = (sample: LabSample) =>
    sample.patient
      ? `${sample.patient.first_name} ${sample.patient.last_name}`
      : 'Patient not recorded';
  const updateButton = (sample: LabSample) => (
    <Button
      variant="outline"
      size="sm"
      aria-label={`Update status of sample ${sample.sample_id}`}
      onClick={() => openUpdate(sample)}
    >
      Update status
    </Button>
  );

  return (
    <section aria-labelledby="samples-heading" className={cn('space-y-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="samples-heading" className="text-base font-semibold">
          Samples
        </h2>
        <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
          <DialogTrigger asChild>
            <Button variant="outline">
              <Plus aria-hidden="true" />
              New sample
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New sample</DialogTitle>
              <DialogDescription>
                The sample is recorded as collected now, by you.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="patient_id">Patient *</Label>
                <Combobox
                  id="patient_id"
                  options={patients.map((patient) => ({
                    value: patient.id,
                    label: `${patient.first_name} ${patient.last_name}`,
                    detail: patient.mrn,
                  }))}
                  value={newSample.patient_id}
                  onValueChange={(value) => {
                    setNewSample((prev) => ({ ...prev, patient_id: value }));
                    if (errors.patient_id)
                      setErrors((prev) => ({ ...prev, patient_id: undefined }));
                  }}
                  placeholder="Choose a patient"
                  searchPlaceholder="Name or MRN"
                  aria-invalid={!!errors.patient_id}
                  aria-describedby={errors.patient_id ? 'patient_id-error' : undefined}
                />
                {errors.patient_id && (
                  <p id="patient_id-error" className="text-sm text-destructive">
                    {errors.patient_id}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="sample_id">Sample ID *</Label>
                <Input
                  id="sample_id"
                  value={newSample.sample_id}
                  onChange={(e) => {
                    setNewSample((prev) => ({ ...prev, sample_id: e.target.value }));
                    if (errors.sample_id) setErrors((prev) => ({ ...prev, sample_id: undefined }));
                  }}
                  placeholder={`LAB-${new Date().getFullYear()}-001`}
                  autoComplete="off"
                  className="font-mono"
                  aria-invalid={!!errors.sample_id}
                  aria-describedby={errors.sample_id ? 'sample_id-error' : undefined}
                />
                {errors.sample_id && (
                  <p id="sample_id-error" className="text-sm text-destructive">
                    {errors.sample_id}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="test_type">Test type *</Label>
                <Input
                  id="test_type"
                  value={newSample.test_type}
                  onChange={(e) => {
                    setNewSample((prev) => ({ ...prev, test_type: e.target.value }));
                    if (errors.test_type) setErrors((prev) => ({ ...prev, test_type: undefined }));
                  }}
                  placeholder="CBC, chemistry"
                  aria-invalid={!!errors.test_type}
                  aria-describedby={errors.test_type ? 'test_type-error' : undefined}
                />
                {errors.test_type && (
                  <p id="test_type-error" className="text-sm text-destructive">
                    {errors.test_type}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="priority">Priority</Label>
                <Select
                  value={newSample.priority}
                  onValueChange={(value: any) =>
                    setNewSample((prev) => ({ ...prev, priority: value }))
                  }
                >
                  <SelectTrigger id="priority">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="routine">Routine</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                    <SelectItem value="stat">STAT</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="location">Location</Label>
                <Input
                  id="location"
                  value={newSample.location}
                  onChange={(e) => setNewSample((prev) => ({ ...prev, location: e.target.value }))}
                  placeholder="Lab A, room 101"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="temperature">Temperature (°C)</Label>
                <Input
                  id="temperature"
                  type="number"
                  inputMode="decimal"
                  step="0.1"
                  value={newSample.temperature}
                  onChange={(e) =>
                    setNewSample((prev) => ({ ...prev, temperature: e.target.value }))
                  }
                  placeholder="4.0"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="volume">Volume</Label>
                <Input
                  id="volume"
                  value={newSample.volume}
                  onChange={(e) => setNewSample((prev) => ({ ...prev, volume: e.target.value }))}
                  placeholder="5 ml"
                />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="notes">Notes</Label>
                <Textarea
                  id="notes"
                  value={newSample.notes}
                  onChange={(e) => setNewSample((prev) => ({ ...prev, notes: e.target.value }))}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsCreateDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleCreateSample}>Create sample</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {error ? (
        <DataError
          resource="lab samples"
          onRetry={() => void queryClient.invalidateQueries({ queryKey: ['lab-samples'] })}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              label="Samples to show"
              value={view}
              onValueChange={setView}
              options={[
                { value: 'all', label: 'All', count: samples?.length },
                { value: 'urgent', label: 'Urgent', count: samples && urgentSamples.length },
                { value: 'overdue', label: 'Overdue', count: samples && overdueSamples.length },
              ]}
            />
            <div className="flex w-full min-w-0 flex-wrap gap-2 sm:w-auto sm:flex-1">
              <div className="relative min-w-0 flex-1 basis-40 sm:max-w-md">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  aria-label="Search samples"
                  placeholder="Sample ID, patient or test"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger aria-label="Status" className="w-36 min-w-0 max-w-full sm:w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any status</SelectItem>
                  {Object.entries(STATUS).map(([value, { label }]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {!samples ? (
            <div role="status" aria-label="Loading samples">
              <SkeletonTable rows={5} columns={6} />
            </div>
          ) : filteredSamples.length === 0 ? (
            <div className="surface">
              {isFiltered && samplesInView.length > 0 ? (
                <EmptyState
                  icon={Search}
                  title="No samples match"
                  description={`${samplesInView.length} hidden by the search or status.`}
                  action={
                    <Button
                      variant="outline"
                      onClick={() => {
                        setSearchTerm('');
                        setStatusFilter('all');
                      }}
                    >
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <EmptyState icon={TestTube2} title={NOTHING_IN_VIEW[view]} />
              )}
            </div>
          ) : (
            <>
              <div className="surface hidden md:block">
                <Table scrollLabel="Samples">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Priority</TableHead>
                      <TableHead>Sample</TableHead>
                      <TableHead>Patient</TableHead>
                      <TableHead>Test</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Collected</TableHead>
                      <TableHead>Location</TableHead>
                      <TableHead className="text-right">Next step</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredSamples.map((sample) => (
                      <TableRow key={sample.id}>
                        <TableCell>
                          <PriorityBadge priority={sample.priority} />
                        </TableCell>
                        <TableCell className="identifier">{sample.sample_id}</TableCell>
                        <TableCell className="font-medium">{patientName(sample)}</TableCell>
                        <TableCell>{sample.test_type}</TableCell>
                        <TableCell>{statusBadge(sample.status)}</TableCell>
                        <TableCell>
                          <span
                            className={cn(view === 'overdue' && 'font-medium text-destructive')}
                          >
                            {sinceCollection(sample.collected_at)}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {format(new Date(sample.collected_at), 'd MMM yyyy, HH:mm')}
                          </span>
                        </TableCell>
                        <TableCell>{sample.location || 'Not recorded'}</TableCell>
                        <TableCell className="text-right">{updateButton(sample)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <TableCardList>
                {filteredSamples.map((sample) => (
                  <TableCard
                    key={sample.id}
                    title={
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 break-words">{patientName(sample)}</span>
                        <PriorityBadge priority={sample.priority} />
                      </span>
                    }
                    fields={[
                      {
                        label: 'Sample',
                        value: <span className="identifier">{sample.sample_id}</span>,
                      },
                      { label: 'Test', value: sample.test_type },
                      { label: 'Status', value: statusBadge(sample.status) },
                      { label: 'Collected', value: sinceCollection(sample.collected_at) },
                      { label: 'Location', value: sample.location || 'Not recorded' },
                    ]}
                    actions={updateButton(sample)}
                  />
                ))}
              </TableCardList>
            </>
          )}
        </>
      )}

      <Dialog open={isUpdateDialogOpen} onOpenChange={setIsUpdateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update sample status</DialogTitle>
            <DialogDescription>
              <span className="identifier">{selectedSample?.sample_id}</span>
              {selectedSample && `, ${selectedSample.test_type}, ${patientName(selectedSample)}`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="sample-status">Status</Label>
              <Select
                value={updateData.status}
                onValueChange={(value: any) =>
                  setUpdateData((prev) => ({ ...prev, status: value }))
                }
              >
                <SelectTrigger id="sample-status">
                  <SelectValue placeholder="Choose the new status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="received">Received</SelectItem>
                  <SelectItem value="processing">Processing</SelectItem>
                  <SelectItem value="completed">Completed</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {updateData.status === 'rejected' && (
              <div className="space-y-2">
                <Label htmlFor="rejection_reason">Rejection reason</Label>
                <Textarea
                  id="rejection_reason"
                  value={updateData.rejection_reason}
                  onChange={(e) =>
                    setUpdateData((prev) => ({ ...prev, rejection_reason: e.target.value }))
                  }
                />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="sample-update-notes">Notes</Label>
              <Textarea
                id="sample-update-notes"
                value={updateData.notes}
                onChange={(e) => setUpdateData((prev) => ({ ...prev, notes: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsUpdateDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleUpdateSample}>Update status</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
