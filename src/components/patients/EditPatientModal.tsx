import { useRef, useState } from 'react';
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
import { ESTIMATED_BIRTH_DATE } from '@/components/patients/PatientRegistrationRules';
import { RecordListsEditor } from '@/components/patients/RecordListsEditor';
import { canEditRecordLists, useRecordListsEdit } from '@/components/patients/useRecordListsEdit';
import { PhoneInput } from '@/components/ui/phone-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useUpdatePatient, type Patient } from '@/lib/hooks/patients';
import { usePermissions } from '@/hooks/usePermissions';

const editPatientSchema = z.object({
  first_name: z.string().trim().min(1, 'Enter the name the patient uses'),
  /** Many people have one name. */
  last_name: z.string().trim(),
  date_of_birth: z
    .string()
    .min(1, 'Enter the date of birth')
    .refine((day) => new Date(day) <= new Date(), { error: 'This date is in the future' }),
  gender: z.enum(['female', 'male', 'other', 'prefer_not_to_say'], { error: 'Choose one' }),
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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-xl"
        // A stray tap beside the form must not throw away what was typed.
        onInteractOutside={(event) => event.preventDefault()}
      >
        {patient && (
          <EditPatientForm key={patient.id} patient={patient} onClose={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Mounted when the dialog opens. It keeps the record as it was then, so a refresh cannot undo typing. */
function EditPatientForm({ patient: current, onClose }: { patient: Patient; onClose: () => void }) {
  const permissions = usePermissions();
  const updatePatient = useUpdatePatient();
  const [patient] = useState(current);
  /** The version of the record that these details belong to. */
  const version = useRef(patient.updated_at);
  const lists = useRecordListsEdit(patient);
  const [isSaving, setIsSaving] = useState(false);

  const canEditDemographics = permissions.can('patients:write');
  const canEditLists = canEditRecordLists(permissions.actingRole);

  const form = useForm<EditPatientFormData>({
    resolver: zodResolver(editPatientSchema),
    defaultValues: {
      first_name: patient.first_name || '',
      last_name: patient.last_name || '',
      date_of_birth: patient.date_of_birth?.slice(0, 10) || '',
      gender: patient.gender,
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
    },
  });
  const { isDirty } = form.formState;

  /** Allergies and medicines go first: if the other details then fail, these are safe. */
  const save = async (data?: EditPatientFormData) => {
    setIsSaving(true);
    try {
      if (canEditLists) {
        const saved = await lists.save();
        if (!saved) return;
        // Only when nobody else changed the record since it was opened.
        if (saved !== true && saved.before === version.current) version.current = saved.version;
      }
      if (data) await saveDetails(data);
      onClose();
    } catch {
      // useUpdatePatient has said why. What was typed stays here.
    } finally {
      setIsSaving(false);
    }
  };

  const saveDetails = async (data: EditPatientFormData) => {
    // A corrected date of birth is no longer an estimate, so the note about it goes.
    const notes =
      data.date_of_birth === patient.date_of_birth
        ? data.notes
        : data.notes
            ?.split('\n')
            .filter((line) => !line.startsWith(ESTIMATED_BIRTH_DATE))
            .join('\n');

    await updatePatient.mutateAsync({
      id: patient.id,
      updated_at: version.current,
      first_name: data.first_name,
      last_name: data.last_name,
      date_of_birth: data.date_of_birth,
      gender: data.gender,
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
      notes: notes || null,
    });
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Edit patient details</DialogTitle>
        <DialogDescription>
          {patient.first_name} {patient.last_name}, MRN{' '}
          <span className="identifier">{patient.mrn}</span>
        </DialogDescription>
      </DialogHeader>

      <Form {...form}>
        <form
          onSubmit={(event) => {
            // Untouched details are not checked: an old record with gaps must not block an allergy.
            if (isDirty) return void form.handleSubmit(save)(event);
            event.preventDefault();
            void save();
          }}
          className="space-y-6"
        >
          {canEditLists && <RecordListsEditor edit={lists} />}
          <fieldset disabled={!canEditDemographics} className="min-w-0 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="first_name" label="First name" required>
                {(field, controlProps) => <Input autoComplete="off" {...field} {...controlProps} />}
              </FormField>
              <FormField control={form.control} name="last_name" label="Last name">
                {(field, controlProps) => <Input autoComplete="off" {...field} {...controlProps} />}
              </FormField>
              <FormField
                control={form.control}
                name="date_of_birth"
                label="Date of birth"
                description={
                  patient.notes?.includes(ESTIMATED_BIRTH_DATE)
                    ? 'Estimated from the age given. Correct it when you know it.'
                    : undefined
                }
                required
              >
                {(field, controlProps) => <Input type="date" {...field} {...controlProps} />}
              </FormField>
              <FormField control={form.control} name="gender" label="Sex" required>
                {(field, controlProps) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger {...controlProps}>
                      <SelectValue placeholder="Choose one" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="female">Female</SelectItem>
                      <SelectItem value="male">Male</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                      <SelectItem value="prefer_not_to_say">Not stated</SelectItem>
                    </SelectContent>
                  </Select>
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
                {(field, controlProps) => <Input autoComplete="off" {...field} {...controlProps} />}
              </FormField>
              <FormField control={form.control} name="state" label="State">
                {(field, controlProps) => <Input autoComplete="off" {...field} {...controlProps} />}
              </FormField>
              <FormField control={form.control} name="zip" label="PIN code">
                {(field, controlProps) => (
                  <Input inputMode="numeric" autoComplete="off" {...field} {...controlProps} />
                )}
              </FormField>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="insurance_provider" label="Insurer">
                {(field, controlProps) => <Input autoComplete="off" {...field} {...controlProps} />}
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

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={isSaving} disabled={!canEditDemographics || isSaving}>
              Save changes
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
  );
}
