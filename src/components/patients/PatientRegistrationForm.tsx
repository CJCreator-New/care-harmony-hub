import { useEffect, useState, type ComponentProps } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertTriangle, ChevronDown } from 'lucide-react';
import { useForm, type FieldErrors } from 'react-hook-form';

import { FormField } from '@/components/common/FormField';
import {
  EMPTY_REGISTRATION,
  PRIORITIES,
  registrationSchema,
  toNewPatient,
  withIsolation,
  type RegistrationValues,
  type VisitDetails,
} from '@/components/patients/PatientRegistrationRules';
import { PatientRows } from '@/components/patients/PatientSearch';
import { InfectionScreening } from '@/components/receptionist/InfectionScreening';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Combobox } from '@/components/ui/combobox';
import { DialogFooter } from '@/components/ui/dialog';
import { Form } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PhoneInput } from '@/components/ui/phone-input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useCreatePatient, useFindSimilarPatients, type Patient } from '@/lib/hooks/patients';
import { sanitizeForLog } from '@/utils/sanitize';

const STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
];

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const SEXES = [
  ['female', 'Female'],
  ['male', 'Male'],
  ['other', 'Other'],
  ['prefer_not_to_say', 'Not stated'],
] as const;

/** Fields inside "More details". An error in one of them has to open it. */
const DETAIL_FIELDS: (keyof RegistrationValues)[] = [
  'email',
  'address',
  'city',
  'state',
  'zip',
  'emergency_contact_phone',
];

/** The warning sits above the buttons, in a form that may be longer than the screen. */
const showWarning = (warning: HTMLElement | null) =>
  warning?.scrollIntoView?.({ block: 'nearest' });

interface PatientRegistrationFormProps {
  initial?: Partial<RegistrationValues>;
  /** Saved. `visit` is given when the patient should join the queue now. */
  onRegistered: (patient: Patient, visit: VisitDetails | null) => Promise<void> | void;
  /** The person was on file already. */
  onUseExisting: (patient: Patient) => void;
  onBack: () => void;
  backLabel: string;
}

/** The only registration form. A name, an age and the sex are enough; the rest can follow. */
export function PatientRegistrationForm({
  initial,
  onRegistered,
  onUseExisting,
  onBack,
  backLabel,
}: PatientRegistrationFormProps) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [similar, setSimilar] = useState<Patient[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  /** Which button is working: the form stays filled in until its work is done. */
  const [saving, setSaving] = useState<'queue' | 'record' | null>(null);
  const createPatient = useCreatePatient();
  const findSimilar = useFindSimilarPatients();

  const form = useForm<RegistrationValues>({
    resolver: zodResolver(registrationSchema),
    defaultValues: { ...EMPTY_REGISTRATION, ...initial },
  });
  const { setFocus } = form;
  useEffect(() => {
    // On touch, the keyboard would cover the form before anyone has seen it.
    if (window.matchMedia?.('(pointer: coarse)')?.matches) return;
    setFocus(initial?.first_name ? 'age' : 'first_name');
  }, [setFocus, initial?.first_name]);

  const ageGivenAs = form.watch('age_given_as');
  const [isolation, isolationReason] = form.watch(['isolation', 'isolation_reason']);

  const save = async (values: RegistrationValues, target: 'queue' | 'record', isNew: boolean) => {
    setProblem(null);
    setSaving(target);
    try {
      if (!isNew) {
        try {
          const found = await findSimilar(values);
          setSimilar(found);
          if (found.length > 0) return;
        } catch (error) {
          // An unchecked duplicate can be merged later. A patient who is turned away cannot.
          console.error('Duplicate check failed:', sanitizeForLog(error));
        }
      }
      const patient = await createPatient.mutateAsync(toNewPatient(values));
      await onRegistered(
        patient,
        target === 'queue'
          ? {
              reason: values.reason,
              priority: values.priority,
              isolation: values.isolation,
              isolationReason: values.isolation_reason,
            }
          : null
      );
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'The connection failed.');
    } finally {
      setSaving(null);
    }
  };

  const showHiddenErrors = (errors: FieldErrors<RegistrationValues>) => {
    if (DETAIL_FIELDS.some((field) => errors[field])) setDetailsOpen(true);
  };
  const submit = (target: 'queue' | 'record', isNew = false) =>
    form.handleSubmit((values) => save(values, target, isNew), showHiddenErrors);

  const text = (
    name: keyof RegistrationValues & string,
    label: string,
    props: ComponentProps<typeof Input> = {},
    description?: string
  ) => (
    <FormField control={form.control} name={name} label={label} description={description}>
      {(field, controlProps) => (
        <Input
          autoComplete="off"
          {...props}
          {...field}
          value={String(field.value ?? '')}
          {...controlProps}
        />
      )}
    </FormField>
  );

  const phone = (name: 'phone' | 'emergency_contact_phone', label: string) => (
    <FormField control={form.control} name={name} label={label}>
      {(field, controlProps) => (
        <PhoneInput placeholder="98400 12345" autoComplete="off" {...field} {...controlProps} />
      )}
    </FormField>
  );

  return (
    <Form {...form}>
      <form
        noValidate
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit('queue')();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField control={form.control} name="first_name" label="First name" required>
            {(field, controlProps) => <Input autoComplete="off" {...field} {...controlProps} />}
          </FormField>
          {text('last_name', 'Last name (if they use one)')}
        </div>

        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-4">
            {ageGivenAs === 'date' ? (
              <FormField control={form.control} name="date_of_birth" label="Date of birth" required>
                {(field, controlProps) => <Input type="date" {...field} {...controlProps} />}
              </FormField>
            ) : (
              <FormField control={form.control} name="age" label="Age" required>
                {(field, controlProps) => (
                  <Input inputMode="numeric" autoComplete="off" {...field} {...controlProps} />
                )}
              </FormField>
            )}
            <FormField control={form.control} name="age_given_as" label="Given in">
              {(field, controlProps) => (
                <Select
                  value={field.value}
                  onValueChange={(value) => {
                    field.onChange(value);
                    form.clearErrors(['age', 'date_of_birth']);
                  }}
                >
                  <SelectTrigger {...controlProps}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="years">Years</SelectItem>
                    <SelectItem value="months">Months</SelectItem>
                    <SelectItem value="date">Date of birth</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </FormField>
          </div>
        </div>

        <FormField control={form.control} name="gender" label="Sex" required>
          {({ value, onChange, ref }, controlProps) => (
            <RadioGroup
              {...controlProps}
              ref={ref}
              aria-label="Sex"
              value={value ?? ''}
              onValueChange={onChange}
              className="flex flex-wrap gap-x-5 gap-y-1"
            >
              {SEXES.map(([sex, label]) => (
                <Label
                  key={sex}
                  className="flex min-h-9 items-center gap-2 font-normal touch:min-h-11"
                >
                  <RadioGroupItem value={sex} />
                  {label}
                </Label>
              ))}
            </RadioGroup>
          )}
        </FormField>

        <div className="grid gap-4 sm:grid-cols-2">
          {phone('phone', 'Mobile number')}
          <FormField control={form.control} name="priority" label="Priority">
            {(field, controlProps) => (
              <Select value={withIsolation(field.value, isolation)} onValueChange={field.onChange}>
                <SelectTrigger {...controlProps}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITIES.map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
        </div>
        {text('reason', 'Reason for visit', { placeholder: 'Fever for three days' })}

        <InfectionScreening
          isolation={isolation}
          onIsolationChange={(value) => form.setValue('isolation', value)}
          reason={isolationReason}
          onReasonChange={(value) => form.setValue('isolation_reason', value)}
        />

        <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen}>
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" size="sm" className="group -ml-3">
              <ChevronDown className="transition-transform group-data-[state=open]:rotate-180" />
              More details
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-4 pt-3">
            {text(
              'allergies',
              'Allergies',
              {},
              'Separate them with commas. Leave empty if nobody asked: the nurse will.'
            )}
            {text('chronic_conditions', 'Long-term conditions', {}, 'Separate them with commas.')}
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="blood_type" label="Blood group">
                {(field, controlProps) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger {...controlProps}>
                      <SelectValue placeholder="Choose if known" />
                    </SelectTrigger>
                    <SelectContent>
                      {BLOOD_GROUPS.map((group) => (
                        <SelectItem key={group} value={group}>
                          {group}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FormField>
              {text(
                'email',
                'Email',
                { type: 'email' },
                'Needed if they want to use the patient portal.'
              )}
              {text('address', 'Address')}
              {text('city', 'City or village')}
              <FormField control={form.control} name="state" label="State">
                {(field, controlProps) => (
                  <Combobox
                    {...controlProps}
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder="Choose a state"
                    searchPlaceholder="Type a state"
                    options={STATES.map((state) => ({ value: state, label: state }))}
                  />
                )}
              </FormField>
              {text('zip', 'PIN code', { inputMode: 'numeric' })}
              {text('emergency_contact_name', 'Emergency contact')}
              {text('emergency_contact_relationship', 'Who they are to the patient', {
                placeholder: 'Spouse, parent, neighbour',
              })}
              {phone('emergency_contact_phone', 'Emergency contact phone')}
              {text('insurance_provider', 'Insurer or scheme', {
                placeholder: 'PM-JAY, CGHS, Star Health',
              })}
              {text('insurance_policy_number', 'Policy or card number', {
                className: 'identifier',
              })}
            </div>
            <FormField control={form.control} name="notes" label="Notes">
              {(field, controlProps) => <Textarea rows={2} {...field} {...controlProps} />}
            </FormField>
          </CollapsibleContent>
        </Collapsible>

        {similar.length > 0 && (
          <Alert variant="warning" ref={showWarning}>
            <AlertTriangle aria-hidden="true" />
            <div>
              <AlertTitle>
                {similar.length === 1
                  ? 'Someone like this is on file'
                  : `${similar.length} people like this are on file`}
              </AlertTitle>
              <AlertDescription>
                Choose them if it is the same person, so that all records stay together.
              </AlertDescription>
            </div>
            <div className="mt-3 !pl-0">
              <PatientRows
                label="People on file with a similar name or the same phone"
                patients={similar}
                onChoose={onUseExisting}
              />
            </div>
          </Alert>
        )}
        {problem && (
          <Alert variant="destructive">
            <AlertTriangle aria-hidden="true" />
            <AlertTitle>The patient was not registered</AlertTitle>
            <AlertDescription>
              {problem} What you entered is still here. Try again.
            </AlertDescription>
          </Alert>
        )}

        <DialogFooter>
          <Button type="button" variant="ghost" className="sm:mr-auto" onClick={onBack}>
            {backLabel}
          </Button>
          <Button
            type="button"
            variant="outline"
            loading={saving === 'record'}
            disabled={saving !== null}
            onClick={() => void submit('record', similar.length > 0)()}
          >
            {similar.length > 0 ? 'New person, register only' : 'Register only'}
          </Button>
          <Button
            type={similar.length > 0 ? 'button' : 'submit'}
            loading={saving === 'queue'}
            disabled={saving !== null}
            onClick={similar.length > 0 ? () => void submit('queue', true)() : undefined}
          >
            {similar.length > 0 ? 'New person, add to queue' : 'Register and add to queue'}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}
