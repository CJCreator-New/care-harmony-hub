import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Form } from '@/components/ui/form';
import { FormField } from '@/components/common/FormField';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { PhoneInput } from '@/components/ui/phone-input';
import { useUpdatePatient, type Patient } from '@/lib/hooks/patients';
import { usePermissions } from '@/hooks/usePermissions';

const editPatientSchema = z.object({
  first_name: z.string().min(2, 'First name must be at least 2 characters'),
  last_name: z.string().min(2, 'Last name must be at least 2 characters'),
  phone: z.string().optional(),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  zip: z.string().optional(),
  emergency_contact_name: z.string().optional(),
  emergency_contact_phone: z.string().optional(),
  emergency_contact_relationship: z.string().optional(),
  insurance_provider: z.string().optional(),
  insurance_policy_number: z.string().optional(),
  insurance_group_number: z.string().optional(),
  notes: z.string().optional(),
});

type EditPatientFormData = z.infer<typeof editPatientSchema>;

interface EditPatientModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  patient: Patient | null | undefined;
}

export function EditPatientModal({ open, onOpenChange, patient }: EditPatientModalProps) {
  const permissions = usePermissions();
  const updatePatient = useUpdatePatient();

  const canEditDemographics = permissions.can('patients:write');

  const form = useForm<EditPatientFormData>({
    resolver: zodResolver(editPatientSchema),
    defaultValues: {
      first_name: '',
      last_name: '',
      phone: '',
      email: '',
      address: '',
      city: '',
      state: '',
      zip: '',
      emergency_contact_name: '',
      emergency_contact_phone: '',
      emergency_contact_relationship: '',
      insurance_provider: '',
      insurance_policy_number: '',
      insurance_group_number: '',
      notes: '',
    },
  });

  useEffect(() => {
    if (!patient) return;
    form.reset({
      first_name: patient.first_name || '',
      last_name: patient.last_name || '',
      phone: patient.phone || '',
      email: patient.email || '',
      address: patient.address || '',
      city: patient.city || '',
      state: patient.state || '',
      zip: patient.zip || '',
      emergency_contact_name: patient.emergency_contact_name || '',
      emergency_contact_phone: patient.emergency_contact_phone || '',
      emergency_contact_relationship: patient.emergency_contact_relationship || '',
      insurance_provider: patient.insurance_provider || '',
      insurance_policy_number: patient.insurance_policy_number || '',
      insurance_group_number: patient.insurance_group_number || '',
      notes: patient.notes || '',
    });
  }, [patient, form]);

  const onSubmit = async (data: EditPatientFormData) => {
    if (!patient?.id) return;

    await updatePatient.mutateAsync({
      id: patient.id,
      updated_at: patient.updated_at,
      first_name: data.first_name,
      last_name: data.last_name,
      phone: data.phone || null,
      email: data.email || null,
      address: data.address || null,
      city: data.city || null,
      state: data.state || null,
      zip: data.zip || null,
      emergency_contact_name: data.emergency_contact_name || null,
      emergency_contact_phone: data.emergency_contact_phone || null,
      emergency_contact_relationship: data.emergency_contact_relationship || null,
      insurance_provider: data.insurance_provider || null,
      insurance_policy_number: data.insurance_policy_number || null,
      insurance_group_number: data.insurance_group_number || null,
      notes: data.notes || null,
    });

    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Edit patient details</DialogTitle>
          <DialogDescription>
            {patient?.first_name} {patient?.last_name}, MRN{' '}
            <span className="identifier">{patient?.mrn}</span>
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <fieldset disabled={!canEditDemographics} className="min-w-0 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField control={form.control} name="first_name" label="First name" required>
                  {(field, controlProps) => (
                    <Input autoComplete="off" {...field} {...controlProps} />
                  )}
                </FormField>
                <FormField control={form.control} name="last_name" label="Last name" required>
                  {(field, controlProps) => (
                    <Input autoComplete="off" {...field} {...controlProps} />
                  )}
                </FormField>
                <FormField control={form.control} name="phone" label="Phone">
                  {(field, controlProps) => (
                    <PhoneInput {...field} {...controlProps} autoComplete="off" />
                  )}
                </FormField>
                <FormField control={form.control} name="email" label="Email">
                  {(field, controlProps) => (
                    <Input type="email" autoComplete="off" {...field} {...controlProps} />
                  )}
                </FormField>
              </div>

              <FormField control={form.control} name="address" label="Address">
                {(field, controlProps) => <Input autoComplete="off" {...field} {...controlProps} />}
              </FormField>
              <div className="grid gap-4 sm:grid-cols-3">
                <FormField control={form.control} name="city" label="City">
                  {(field, controlProps) => (
                    <Input autoComplete="off" {...field} {...controlProps} />
                  )}
                </FormField>
                <FormField control={form.control} name="state" label="State">
                  {(field, controlProps) => (
                    <Input autoComplete="off" {...field} {...controlProps} />
                  )}
                </FormField>
                <FormField control={form.control} name="zip" label="PIN code">
                  {(field, controlProps) => (
                    <Input inputMode="numeric" autoComplete="off" {...field} {...controlProps} />
                  )}
                </FormField>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField control={form.control} name="insurance_provider" label="Insurer">
                  {(field, controlProps) => (
                    <Input autoComplete="off" {...field} {...controlProps} />
                  )}
                </FormField>
                <FormField
                  control={form.control}
                  name="insurance_policy_number"
                  label="Policy number"
                >
                  {(field, controlProps) => (
                    <Input className="identifier" autoComplete="off" {...field} {...controlProps} />
                  )}
                </FormField>
              </div>

              <FormField control={form.control} name="notes" label="Notes">
                {(field, controlProps) => <Textarea rows={3} {...field} {...controlProps} />}
              </FormField>
            </fieldset>

            <DialogFooter className="mt-6">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                loading={updatePatient.isPending}
                disabled={!canEditDemographics || updatePatient.isPending}
              >
                Save changes
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
