import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import {
  AuthAside,
  AuthField,
  AuthLayout,
  AuthLink,
  PasswordInput,
} from '@/components/auth/AuthLayout';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Stepper } from '@/components/ui/stepper';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { formatDate } from '@/lib/format';
import { passwordProblems } from '@/utils/passwordPolicy';

/**
 * Patient portal self-registration (roadmap S0-03: DB-01, SECF-10, FUNC-01).
 *
 * A patient registers by claiming the record their hospital already created:
 * hospital code, MRN, date of birth, last name and the email address on file.
 * Everything runs in the `register-patient` edge function: it verifies the
 * details (throttled), creates the account, links the record and assigns the
 * patient role in one server-side step. The hospital is taken from the matched
 * record; this page never sends or chooses a hospital id, and it no longer
 * collects a security question (SECF-11).
 */

const steps = [
  { id: 1, label: 'Your record' },
  { id: 2, label: 'Sign-in' },
  { id: 3, label: 'Confirm' },
];

const stepText = [
  {
    title: 'Find your patient record',
    description: 'Use the details on your hospital registration card or visit summary.',
  },
  {
    title: 'Create your sign-in',
    description: 'Use the email address your hospital has on file for you.',
  },
  { title: 'Check your details', description: 'Go back if something is wrong.' },
];

interface FormData {
  hospitalCode: string;
  mrn: string;
  lastName: string;
  dateOfBirth: string;
  email: string;
  password: string;
  confirmPassword: string;
  agreeToTerms: boolean;
  agreeToHipaa: boolean;
}

type FieldErrors = Partial<Record<keyof FormData, string>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Reads the `{ error }` body of a non-2xx edge-function response. */
async function functionErrorMessage(error: unknown): Promise<string | null> {
  const context = (error as { context?: { json?: () => Promise<unknown> } } | null)?.context;
  if (context?.json) {
    try {
      const body = (await context.json()) as { error?: unknown };
      if (typeof body?.error === 'string') return body.error;
    } catch {
      // not JSON
    }
  }
  return null;
}

export default function PatientRegisterPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [currentStep, setCurrentStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [formData, setFormData] = useState<FormData>({
    hospitalCode: '',
    mrn: '',
    lastName: '',
    dateOfBirth: '',
    email: '',
    password: '',
    confirmPassword: '',
    agreeToTerms: false,
    agreeToHipaa: false,
  });

  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const updateFormData = (field: keyof FormData, value: string | boolean) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const stepErrors = (step: number): FieldErrors => {
    const found: FieldErrors = {};
    switch (step) {
      case 1:
        if (!formData.hospitalCode.trim()) found.hospitalCode = 'Enter the hospital code';
        if (!formData.mrn.trim()) found.mrn = 'Enter your medical record number';
        if (!formData.lastName.trim()) found.lastName = 'Enter your last name';
        if (!formData.dateOfBirth) found.dateOfBirth = 'Enter your date of birth';
        break;
      case 2:
        if (!EMAIL_RE.test(formData.email.trim())) found.email = 'Enter a valid email address';
        if (!formData.password) found.password = 'Enter a password';
        else if (passwordProblems(formData.password).length > 0)
          found.password = 'Password does not meet requirements';
        if (!formData.confirmPassword) found.confirmPassword = 'Enter the password again';
        else if (formData.password !== formData.confirmPassword)
          found.confirmPassword = 'The two passwords do not match';
        break;
      case 3:
        if (!formData.agreeToTerms) found.agreeToTerms = 'Agree to the terms to register';
        if (!formData.agreeToHipaa) found.agreeToHipaa = 'Acknowledge the notice to register';
        break;
    }
    return found;
  };

  /** Shows the step's errors next to their fields and moves focus to the first one. */
  const validateStep = (step: number): boolean => {
    const found = stepErrors(step);
    setErrors(found);
    const firstId = Object.keys(found)[0];
    if (firstId) document.getElementById(firstId)?.focus();
    return !firstId;
  };

  const nextStep = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((prev) => Math.min(prev + 1, steps.length));
    }
  };

  const prevStep = () => {
    setErrors({});
    setSubmitError(null);
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  };

  const handleSubmit = async () => {
    if (!validateStep(1) || !validateStep(2) || !validateStep(3)) return;

    setIsLoading(true);
    setSubmitError(null);
    try {
      const { data, error } = await supabase.functions.invoke('register-patient', {
        body: {
          hospitalCode: formData.hospitalCode.trim(),
          mrn: formData.mrn.trim(),
          lastName: formData.lastName.trim(),
          dateOfBirth: formData.dateOfBirth,
          email: formData.email.trim(),
          password: formData.password,
        },
      });

      if (error) {
        throw new Error(
          (await functionErrorMessage(error)) ?? 'An error occurred during registration.'
        );
      }
      if (!data?.success) {
        throw new Error(
          typeof data?.error === 'string' ? data.error : 'An error occurred during registration.'
        );
      }

      toast({
        title: 'Account created',
        description:
          data.confirmation_email_sent === false
            ? 'Sign in to open the portal.'
            : 'Open the link in the email we sent you to verify your account, then sign in.',
      });

      navigate('/patient-login');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'An error occurred during registration.';
      setSubmitError(message);
      toast({ title: 'Registration Failed', description: message, variant: 'destructive' });
    } finally {
      setIsLoading(false);
    }
  };

  const { title, description } = stepText[currentStep - 1];
  const isLastStep = currentStep === steps.length;

  const review = [
    { term: 'Hospital code', value: formData.hospitalCode },
    { term: 'MRN', value: formData.mrn },
    { term: 'Last name', value: formData.lastName },
    {
      term: 'Date of birth',
      value: formatDate(formData.dateOfBirth, { day: 'numeric', month: 'short', year: 'numeric' }),
    },
    { term: 'Email', value: formData.email },
  ];

  return (
    <AuthLayout
      title={title}
      description={description}
      progress={
        <Stepper
          label="Patient portal registration"
          steps={steps}
          current={currentStep - 1}
          onStepSelect={(index) => {
            setErrors({});
            setCurrentStep(index + 1);
          }}
        />
      }
      topLink={<AuthLink to="/patient-login">Sign in</AuthLink>}
      footer={
        <p>
          Work at a hospital? <AuthLink to="/hospital/login">Hospital staff sign-in</AuthLink>
        </p>
      }
      aside={
        <AuthAside
          title="What you need"
          items={[
            {
              term: 'Hospital code and record number',
              detail: 'Both are on your registration card or visit summary.',
            },
            {
              term: 'The email address on your record',
              detail: 'Registration only works with the address the hospital already has.',
            },
            {
              term: 'Not registered at the hospital, or no email on your record?',
              detail: 'Ask the reception desk first. They can add you or correct your record.',
            },
          ]}
        />
      }
    >
      {currentStep === 1 && (
        <StepForm onSubmit={nextStep}>
          <AuthField id="hospitalCode" label="Hospital Code *" error={errors.hospitalCode}>
            <Input
              autoComplete="off"
              value={formData.hospitalCode}
              onChange={(e) => updateFormData('hospitalCode', e.target.value)}
            />
          </AuthField>
          <AuthField
            id="mrn"
            label="Medical Record Number (MRN) *"
            hint="For example MRN00001234"
            error={errors.mrn}
          >
            <Input
              className="identifier"
              autoComplete="off"
              value={formData.mrn}
              onChange={(e) => updateFormData('mrn', e.target.value)}
            />
          </AuthField>
          <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
            <AuthField id="lastName" label="Last Name *" error={errors.lastName}>
              <Input
                autoComplete="family-name"
                value={formData.lastName}
                onChange={(e) => updateFormData('lastName', e.target.value)}
              />
            </AuthField>
            <AuthField id="dateOfBirth" label="Date of Birth *" error={errors.dateOfBirth}>
              <Input
                type="date"
                autoComplete="bday"
                value={formData.dateOfBirth}
                onChange={(e) => updateFormData('dateOfBirth', e.target.value)}
              />
            </AuthField>
          </div>
          <p className="text-xs text-muted-foreground lg:hidden">
            Don&apos;t have an MRN yet, or is your email missing from your record? Ask the
            hospital&apos;s reception desk to register you or update your record first.
          </p>
        </StepForm>
      )}

      {currentStep === 2 && (
        <StepForm onSubmit={nextStep}>
          <AuthField id="email" label="Email *" error={errors.email}>
            <Input
              type="email"
              inputMode="email"
              autoComplete="email"
              value={formData.email}
              onChange={(e) => updateFormData('email', e.target.value)}
            />
          </AuthField>
          <AuthField
            id="password"
            label="Password *"
            hint={<PasswordStrengthMeter password={formData.password} />}
            error={errors.password}
          >
            <PasswordInput
              autoComplete="new-password"
              value={formData.password}
              onChange={(e) => updateFormData('password', e.target.value)}
            />
          </AuthField>
          <AuthField id="confirmPassword" label="Confirm Password *" error={errors.confirmPassword}>
            <Input
              type="password"
              autoComplete="new-password"
              value={formData.confirmPassword}
              onChange={(e) => updateFormData('confirmPassword', e.target.value)}
            />
          </AuthField>
        </StepForm>
      )}

      {isLastStep && (
        <div className="space-y-5">
          <dl className="divide-y border-y text-sm">
            {review.map(({ term, value }) => (
              <div key={term} className="flex flex-wrap justify-between gap-x-4 py-2">
                <dt className="text-muted-foreground">{term}</dt>
                <dd className="min-w-0 break-words font-medium">{value}</dd>
              </div>
            ))}
          </dl>

          <ConsentBox
            id="agreeToTerms"
            checked={formData.agreeToTerms}
            onChange={(checked) => updateFormData('agreeToTerms', checked)}
            error={errors.agreeToTerms}
          >
            I agree to the Terms of Service and Privacy Policy *
          </ConsentBox>
          <ConsentBox
            id="agreeToHipaa"
            checked={formData.agreeToHipaa}
            onChange={(checked) => updateFormData('agreeToHipaa', checked)}
            error={errors.agreeToHipaa}
          >
            I acknowledge the HIPAA Privacy Notice and consent to the electronic storage and sharing
            of my health information as described *
          </ConsentBox>

          {submitError && (
            <Alert variant="destructive">
              <AlertCircle aria-hidden="true" />
              <AlertDescription>{submitError}</AlertDescription>
            </Alert>
          )}
        </div>
      )}

      <div className="mt-6 flex gap-3">
        {currentStep > 1 && (
          <Button type="button" variant="outline" size="lg" onClick={prevStep}>
            Previous
          </Button>
        )}
        {isLastStep ? (
          <Button size="lg" className="flex-1" onClick={handleSubmit} loading={isLoading}>
            Complete registration
          </Button>
        ) : (
          <Button key={currentStep} type="submit" form={STEP_FORM_ID} size="lg" className="flex-1">
            Next
          </Button>
        )}
      </div>
    </AuthLayout>
  );
}

const STEP_FORM_ID = 'patient-register-step';

/** Lets Enter move to the next step. The submit button sits below, outside the form. */
function StepForm({ onSubmit, children }: { onSubmit: () => void; children: React.ReactNode }) {
  return (
    <form
      id={STEP_FORM_ID}
      noValidate
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {children}
    </form>
  );
}

function ConsentBox({
  id,
  checked,
  onChange,
  error,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-start gap-3">
        <Checkbox
          id={id}
          className="mt-0.5"
          checked={checked}
          onCheckedChange={(value) => onChange(value === true)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <Label htmlFor={id} className="font-normal leading-relaxed">
          {children}
        </Label>
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1 pl-7 text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
