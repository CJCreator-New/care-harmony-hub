import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useActivityLog } from '@/hooks/useActivityLog';
import { useHIPAACompliance } from '@/hooks/useDataProtection';
import { sanitizeInput, sanitizeArray } from '@/utils/sanitize';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PhoneInput } from '@/components/ui/phone-input';

const INDIAN_STATES = [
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

const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const SECTIONS = [
  { value: 'personal', label: 'Personal' },
  { value: 'contact', label: 'Contact' },
  { value: 'medical', label: 'Medical' },
  { value: 'insurance', label: 'Insurance' },
] as const;

const patientSchema = z.object({
  first_name: z
    .string()
    .trim()
    .min(1, 'First name is required')
    .min(2, 'First name must be at least 2 characters'),
  last_name: z
    .string()
    .trim()
    .min(1, 'Last name is required')
    .min(2, 'Last name must be at least 2 characters'),
  date_of_birth: z.string().min(1, 'Date of birth is required'),
  gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say'], {
    error: 'Gender is required',
  }),
  phone: z.string().optional(),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  address: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  zip: z.string().optional(),
  blood_type: z.string().optional(),
  allergies: z.string().optional(),
  chronic_conditions: z.string().optional(),
  emergency_contact_name: z.string().optional(),
  emergency_contact_phone: z.string().optional(),
  emergency_contact_relationship: z.string().optional(),
  insurance_provider: z.string().optional(),
  insurance_policy_number: z.string().optional(),
  insurance_group_number: z.string().optional(),
  notes: z.string().optional(),
});

type PatientFormData = z.infer<typeof patientSchema>;

interface PatientRegistrationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export function PatientRegistrationModal({
  open,
  onOpenChange,
  onSuccess,
}: PatientRegistrationModalProps) {
  const { profile } = useAuth();
  const { toast } = useToast();
  const { logActivity } = useActivityLog();
  const { encryptPHI, prepareSecureLog, validateCompliance } = useHIPAACompliance();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState('personal');

  const form = useForm<PatientFormData>({
    resolver: zodResolver(patientSchema),
    mode: 'onChange',
    defaultValues: {
      first_name: '',
      last_name: '',
      date_of_birth: '',
      gender: undefined,
      phone: '',
      email: '',
      address: '',
      city: '',
      state: '',
      zip: '',
      blood_type: '',
      allergies: '',
      chronic_conditions: '',
      emergency_contact_name: '',
      emergency_contact_phone: '',
      emergency_contact_relationship: '',
      insurance_provider: '',
      insurance_policy_number: '',
      insurance_group_number: '',
      notes: '',
    },
  });

  // Tab order for forward-navigation guard (BUG-15)
  const TAB_ORDER = ['personal', 'contact', 'medical', 'insurance'] as const;
  const PERSONAL_REQUIRED_FIELDS: Array<keyof PatientFormData> = [
    'first_name',
    'last_name',
    'date_of_birth',
    'gender',
  ];

  // Guard forward tab navigation: validate Personal required fields before advancing.
  const handleTabChange = async (newTab: string) => {
    const currentIndex = TAB_ORDER.indexOf(activeTab as (typeof TAB_ORDER)[number]);
    const newIndex = TAB_ORDER.indexOf(newTab as (typeof TAB_ORDER)[number]);

    if (newIndex > currentIndex && activeTab === 'personal') {
      const isValid = await form.trigger(PERSONAL_REQUIRED_FIELDS);
      if (!isValid) {
        toast({
          title: 'Something is missing',
          description: 'Fill in the required personal details before you continue.',
          variant: 'destructive',
        });
        return;
      }
    }
    setActiveTab(newTab);
  };

  // Derive which tabs have validation errors for visual indicators
  const { errors } = form.formState;
  const tabHasError = {
    personal: !!(errors.first_name || errors.last_name || errors.date_of_birth || errors.gender),
    contact: !!(
      errors.address ||
      errors.city ||
      errors.state ||
      errors.zip ||
      errors.emergency_contact_name ||
      errors.emergency_contact_phone
    ),
    medical: !!(errors.blood_type || errors.allergies || errors.chronic_conditions),
    insurance: !!(
      errors.insurance_provider ||
      errors.insurance_policy_number ||
      errors.insurance_group_number
    ),
  };

  // Reset form when modal closes
  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      form.reset();
      setActiveTab('personal');
    }
    onOpenChange(isOpen);
  };

  const onSubmit = async (data: PatientFormData) => {
    if (!profile?.hospital_id) {
      toast({
        title: 'Patient not registered',
        description: 'Your account is not linked to a hospital',
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);

    try {
      // Generate MRN
      const { data: mrnData, error: mrnError } = await supabase.rpc('generate_mrn', {
        hospital_id: profile.hospital_id,
      });

      if (mrnError) throw mrnError;

      // Prepare patient data (PHI encryption temporarily disabled until fully implemented)
      const patientData = {
        hospital_id: profile.hospital_id,
        mrn: mrnData,
        first_name: sanitizeInput(data.first_name),
        last_name: sanitizeInput(data.last_name),
        date_of_birth: data.date_of_birth,
        gender: data.gender,
        phone: data.phone ? sanitizeInput(data.phone) : null,
        email: data.email ? sanitizeInput(data.email) : null,
        address: data.address ? sanitizeInput(data.address) : null,
        city: data.city ? sanitizeInput(data.city) : null,
        state: data.state ? sanitizeInput(data.state) : null,
        zip: data.zip ? sanitizeInput(data.zip) : null,
        blood_type: data.blood_type ? sanitizeInput(data.blood_type) : null,
        allergies: data.allergies ? sanitizeArray(data.allergies) : [],
        chronic_conditions: data.chronic_conditions ? sanitizeArray(data.chronic_conditions) : [],
        emergency_contact_name: data.emergency_contact_name
          ? sanitizeInput(data.emergency_contact_name)
          : null,
        emergency_contact_phone: data.emergency_contact_phone
          ? sanitizeInput(data.emergency_contact_phone)
          : null,
        emergency_contact_relationship: data.emergency_contact_relationship
          ? sanitizeInput(data.emergency_contact_relationship)
          : null,
        insurance_provider: data.insurance_provider ? sanitizeInput(data.insurance_provider) : null,
        insurance_policy_number: data.insurance_policy_number
          ? sanitizeInput(data.insurance_policy_number)
          : null,
        insurance_group_number: data.insurance_group_number
          ? sanitizeInput(data.insurance_group_number)
          : null,
        notes: data.notes ? sanitizeInput(data.notes) : null,
      };

      // Encrypt PHI fields if encryption is available
      let encryptionMetadata: Record<string, unknown> | null = null;
      let finalPatientData = patientData;

      try {
        const { data: encryptedData, metadata } = await encryptPHI(patientData as any);
        finalPatientData = encryptedData as any;
        encryptionMetadata = metadata;
      } catch (encryptError) {
        // If encryption fails, log but continue with unencrypted data
        console.warn('PHI encryption failed, proceeding with unencrypted data:', encryptError);
      }

      // Create patient record with encryption metadata if available
      const { data: patientRecord, error: insertError } = await supabase
        .from('patients')
        .insert({
          ...finalPatientData,
          ...(encryptionMetadata && { encryption_metadata: encryptionMetadata }),
        })
        .select()
        .single();

      if (insertError) throw insertError;

      // Log activity
      await logActivity({
        actionType: 'patient_create',
        entityType: 'patient',
        entityId: patientRecord.id,
        details: {
          patient_name: `${data.first_name} ${data.last_name}`,
          mrn: mrnData,
          registered_by: profile.id,
          gender: data.gender,
          blood_type: data.blood_type,
        },
      });

      toast({
        title: 'Patient registered',
        description: `MRN: ${mrnData} - ${data.first_name} ${data.last_name}`,
      });

      form.reset();
      setActiveTab('personal');
      onOpenChange(false);
      onSuccess?.();
    } catch (error) {
      console.error('Error registering patient:', error);
      toast({
        title: 'Patient not registered',
        description: error instanceof Error ? error.message : 'Something went wrong',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-2xl" onEscapeKeyDown={() => handleOpenChange(false)}>
        <DialogHeader>
          <DialogTitle>Register a new patient</DialogTitle>
          <DialogDescription>
            Only the personal details marked <span className="text-destructive">*</span> are needed
            to register. Add the rest now or later.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit, (fieldErrors) => {
              // Auto-navigate to the first tab containing an error
              if (
                fieldErrors.first_name ||
                fieldErrors.last_name ||
                fieldErrors.date_of_birth ||
                fieldErrors.gender
              ) {
                setActiveTab('personal');
              } else if (
                fieldErrors.address ||
                fieldErrors.city ||
                fieldErrors.state ||
                fieldErrors.zip
              ) {
                setActiveTab('contact');
              } else if (fieldErrors.blood_type || fieldErrors.allergies) {
                setActiveTab('medical');
              } else if (fieldErrors.insurance_provider) {
                setActiveTab('insurance');
              }
            })}
            className="space-y-6"
          >
            <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-4">
              <TabsList>
                {SECTIONS.map(({ value, label }) => (
                  <TabsTrigger key={value} value={value}>
                    {label}
                    {tabHasError[value] && (
                      <>
                        <span
                          className="ml-1.5 inline-block size-2 rounded-full bg-destructive"
                          aria-hidden="true"
                        />
                        <span className="sr-only"> (has an error)</span>
                      </>
                    )}
                  </TabsTrigger>
                ))}
              </TabsList>

              <TabsContent value="personal" className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField control={form.control} name="first_name" label="First Name" required>
                    {(field, controlProps) => (
                      <Input autoComplete="off" {...field} {...controlProps} />
                    )}
                  </FormField>
                  <FormField control={form.control} name="last_name" label="Last Name" required>
                    {(field, controlProps) => (
                      <Input autoComplete="off" {...field} {...controlProps} />
                    )}
                  </FormField>
                  <FormField
                    control={form.control}
                    name="date_of_birth"
                    label="Date of Birth"
                    required
                  >
                    {(field, controlProps) => <Input type="date" {...field} {...controlProps} />}
                  </FormField>
                  <FormField control={form.control} name="gender" label="Sex" required>
                    {(field, controlProps) => (
                      <Select onValueChange={field.onChange} value={field.value}>
                        <SelectTrigger {...controlProps}>
                          <SelectValue placeholder="Choose one" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="male">Male</SelectItem>
                          <SelectItem value="female">Female</SelectItem>
                          <SelectItem value="other">Other</SelectItem>
                          <SelectItem value="prefer_not_to_say">Prefer not to say</SelectItem>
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
              </TabsContent>

              <TabsContent value="contact" className="space-y-4">
                <FormField control={form.control} name="address" label="Address">
                  {(field, controlProps) => (
                    <Input autoComplete="off" {...field} {...controlProps} />
                  )}
                </FormField>
                <div className="grid gap-4 sm:grid-cols-3">
                  <FormField control={form.control} name="city" label="City">
                    {(field, controlProps) => (
                      <Input autoComplete="off" {...field} {...controlProps} />
                    )}
                  </FormField>
                  <FormField control={form.control} name="state" label="State">
                    {(field, controlProps) => (
                      <Select onValueChange={field.onChange} value={field.value}>
                        <SelectTrigger {...controlProps}>
                          <SelectValue placeholder="Choose a state" />
                        </SelectTrigger>
                        <SelectContent>
                          {INDIAN_STATES.map((state) => (
                            <SelectItem key={state} value={state}>
                              {state}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </FormField>
                  <FormField control={form.control} name="zip" label="PIN code">
                    {(field, controlProps) => (
                      <Input inputMode="numeric" autoComplete="off" {...field} {...controlProps} />
                    )}
                  </FormField>
                </div>

                <section aria-labelledby="emergency-contact" className="space-y-4 border-t pt-4">
                  <h3 id="emergency-contact" className="text-sm font-semibold">
                    Emergency contact
                  </h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField control={form.control} name="emergency_contact_name" label="Name">
                      {(field, controlProps) => (
                        <Input autoComplete="off" {...field} {...controlProps} />
                      )}
                    </FormField>
                    <FormField
                      control={form.control}
                      name="emergency_contact_relationship"
                      label="Relationship"
                      description="For example spouse or parent"
                    >
                      {(field, controlProps) => (
                        <Input autoComplete="off" {...field} {...controlProps} />
                      )}
                    </FormField>
                    <FormField control={form.control} name="emergency_contact_phone" label="Phone">
                      {(field, controlProps) => (
                        <PhoneInput {...field} {...controlProps} autoComplete="off" />
                      )}
                    </FormField>
                  </div>
                </section>
              </TabsContent>

              <TabsContent value="medical" className="space-y-4">
                <FormField
                  control={form.control}
                  name="allergies"
                  label="Allergies"
                  description="Separate them with commas, for example Penicillin, Peanuts."
                >
                  {(field, controlProps) => <Textarea rows={2} {...field} {...controlProps} />}
                </FormField>
                <FormField
                  control={form.control}
                  name="chronic_conditions"
                  label="Chronic conditions"
                  description="Separate them with commas, for example Diabetes, Hypertension."
                >
                  {(field, controlProps) => <Textarea rows={2} {...field} {...controlProps} />}
                </FormField>
                <FormField control={form.control} name="blood_type" label="Blood type">
                  {(field, controlProps) => (
                    <Select onValueChange={field.onChange} value={field.value}>
                      <SelectTrigger {...controlProps}>
                        <SelectValue placeholder="Choose a blood type" />
                      </SelectTrigger>
                      <SelectContent>
                        {BLOOD_TYPES.map((type) => (
                          <SelectItem key={type} value={type}>
                            {type}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </FormField>
                <FormField control={form.control} name="notes" label="Notes">
                  {(field, controlProps) => <Textarea rows={2} {...field} {...controlProps} />}
                </FormField>
              </TabsContent>

              <TabsContent value="insurance" className="space-y-4">
                <FormField control={form.control} name="insurance_provider" label="Insurer">
                  {(field, controlProps) => (
                    <Input autoComplete="off" {...field} {...controlProps} />
                  )}
                </FormField>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="insurance_policy_number"
                    label="Policy number"
                  >
                    {(field, controlProps) => (
                      <Input
                        className="identifier"
                        autoComplete="off"
                        {...field}
                        {...controlProps}
                      />
                    )}
                  </FormField>
                  <FormField
                    control={form.control}
                    name="insurance_group_number"
                    label="Group number"
                  >
                    {(field, controlProps) => (
                      <Input
                        className="identifier"
                        autoComplete="off"
                        {...field}
                        {...controlProps}
                      />
                    )}
                  </FormField>
                </div>
              </TabsContent>
            </Tabs>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={isSubmitting}>
                Register patient
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
