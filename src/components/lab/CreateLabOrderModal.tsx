import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Search } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { useCreateLabOrder } from '@/hooks/useLabOrders';
import { usePatients, useSearchPatients } from '@/lib/hooks/patients';
import { useFeatureFlags } from '@/hooks/useFeatureFlags';

const TEST_CATEGORIES = [
  'Hematology',
  'Chemistry',
  'Microbiology',
  'Immunology',
  'Urinalysis',
  'Pathology',
  'Radiology',
  'Cardiology',
  'Other',
];

const SAMPLE_TYPES = ['Blood', 'Urine', 'Stool', 'Sputum', 'Swab', 'Tissue', 'CSF', 'Other'];

const formSchema = z.object({
  test_name: z.string().min(1, 'Test name is required'),
  test_category: z.string().optional(),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).default('normal'),
  sample_type: z.string().optional(),
  test_code: z.string().optional(),
});

type FormData = z.infer<typeof formSchema>;

interface CreateLabOrderModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateLabOrderModal({ open, onOpenChange }: CreateLabOrderModalProps) {
  const { hospital, profile } = useAuth();
  const { isEnabled } = useFeatureFlags();
  const [patientSearch, setPatientSearch] = useState('');
  const [patientError, setPatientError] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
  // Feature gate: V2 enhanced lab ordering wraps behind lab_flow_v2 flag
  // if (isEnabled('lab_flow_v2')) { /* use enhanced v2 UI */ } else { /* legacy UI */ }
  const [selectedPatient, setSelectedPatient] = useState<{
    id: string;
    name: string;
    mrn: string;
  } | null>(null);

  const { data: allPatientsData, isLoading: allPatientsLoading } = usePatients({ limit: 100 });
  const { data: searchResults, isLoading: searchLoading } = useSearchPatients(patientSearch);
  const createOrder = useCreateLabOrder();

  const filteredPatients =
    patientSearch.length >= 2 ? searchResults || [] : allPatientsData?.patients || [];
  const patientsLoading =
    !hospital?.id || (patientSearch.length >= 2 ? searchLoading : allPatientsLoading);

  const form = useForm<z.input<typeof formSchema>, unknown, FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      test_name: '',
      test_category: '',
      priority: 'normal',
      sample_type: '',
      test_code: '',
    },
  });

  const resetAndClose = () => {
    form.reset();
    setSelectedPatient(null);
    setPatientSearch('');
    setPatientError(false);
    setShowDiscardConfirm(false);
    onOpenChange(false);
  };

  /** Intercept close events to show a discard-changes warning when the form is dirty */
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      const isDirty = form.formState.isDirty || !!selectedPatient || patientSearch.length > 0;
      if (isDirty) {
        setShowDiscardConfirm(true);
        return;
      }
    }
    onOpenChange(nextOpen);
  };

  const handlePatientSelect = (patient: (typeof filteredPatients)[number]) => {
    setPatientError(false);
    setSelectedPatient({
      id: patient.id,
      name: `${patient.first_name} ${patient.last_name}`,
      mrn: patient.mrn,
    });
    setPatientSearch('');
  };

  const onSubmit = async (data: FormData) => {
    if (!selectedPatient) {
      setPatientError(true);
      return;
    }
    if (!hospital?.id || !profile?.id) return;

    await createOrder.mutateAsync({
      hospital_id: hospital.id,
      patient_id: selectedPatient.id,
      ordered_by: profile.id,
      test_name: data.test_name,
      test_category: data.test_category || null,
      test_code: data.test_code || null,
      priority: (data.priority as any) || 'normal',
      sample_type: data.sample_type || null,
      status: 'pending',
    });

    toast.success('Lab order created', {
      description: `${data.test_name} ordered for ${selectedPatient.name} (MRN: ${selectedPatient.mrn})`,
    });

    resetAndClose();
  };

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>New lab order</DialogTitle>
            <DialogDescription>
              For a test that was not ordered from a consultation.
            </DialogDescription>
          </DialogHeader>

          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
              <div className="space-y-2">
                {selectedPatient ? (
                  <>
                    <p className="text-sm font-medium">Patient *</p>
                    <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted px-4 py-3 text-sm">
                      <div className="min-w-0">
                        <p className="break-words font-medium">{selectedPatient.name}</p>
                        <p className="identifier text-muted-foreground">{selectedPatient.mrn}</p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label="Change patient"
                        onClick={() => {
                          setSelectedPatient(null);
                          setPatientError(false);
                        }}
                      >
                        Change
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <Label htmlFor="lab-order-patient">Patient *</Label>
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <Input
                        id="lab-order-patient"
                        type="search"
                        autoComplete="off"
                        placeholder="Name or MRN"
                        className="pl-9"
                        value={patientSearch}
                        onChange={(e) => setPatientSearch(e.target.value)}
                        aria-invalid={patientError}
                        aria-describedby={patientError ? 'lab-order-patient-error' : undefined}
                      />
                    </div>
                    {patientError && (
                      <p id="lab-order-patient-error" className="text-sm text-destructive">
                        Select a patient before submitting.
                      </p>
                    )}
                    {patientsLoading ? (
                      <div role="status" aria-label="Loading patients" className="space-y-2 py-2">
                        <Skeleton className="h-9 w-full" />
                        <Skeleton className="h-9 w-full" />
                      </div>
                    ) : filteredPatients.length === 0 ? (
                      <p className="py-4 text-center text-sm text-muted-foreground">
                        {patientSearch
                          ? `No patient matches "${patientSearch}"`
                          : 'No patients yet'}
                      </p>
                    ) : (
                      <ul
                        aria-label="Patients"
                        className="max-h-48 divide-y overflow-y-auto rounded-lg border"
                      >
                        {filteredPatients.slice(0, 8).map((patient) => (
                          <li key={patient.id}>
                            <button
                              type="button"
                              onClick={() => handlePatientSelect(patient)}
                              className="flex w-full flex-wrap items-baseline justify-between gap-x-3 px-3 py-2 text-left text-sm transition-colors duration-press hover:bg-muted focus-visible:-outline-offset-2"
                            >
                              <span className="font-medium">
                                {patient.first_name} {patient.last_name}
                              </span>
                              <span className="identifier text-muted-foreground">
                                {patient.mrn}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </div>

              <FormField
                control={form.control}
                name="test_name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Test name *</FormLabel>
                    <FormControl>
                      <Input placeholder="Complete blood count" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="test_category"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Category</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Choose a category" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {TEST_CATEGORIES.map((cat) => (
                            <SelectItem key={cat} value={cat}>
                              {cat}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="priority"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Priority</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Choose a priority" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="low">Low</SelectItem>
                          <SelectItem value="normal">Normal</SelectItem>
                          <SelectItem value="high">High</SelectItem>
                          <SelectItem value="urgent">Urgent</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="sample_type"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Sample type</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Choose a type" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {SAMPLE_TYPES.map((type) => (
                            <SelectItem key={type} value={type}>
                              {type}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="test_code"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Test code</FormLabel>
                      <FormControl>
                        <Input placeholder="CBC-001" className="font-mono" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" loading={createOrder.isPending}>
                  Create lab order
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={showDiscardConfirm} onOpenChange={setShowDiscardConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this lab order?</AlertDialogTitle>
            <AlertDialogDescription>
              It has not been created yet. What you entered will be lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
            <AlertDialogAction
              onClick={resetAndClose}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Discard order
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
