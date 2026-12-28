import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import {
  AuthAside,
  AuthField,
  AuthLayout,
  AuthLink,
  PasswordInput,
  RegistrationStepper,
} from '@/components/auth/AuthLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/phone-input';
import { clearDevTestRole } from '@/utils/devRoleSwitch';
import { setHospitalSignupInFlight } from '@/lib/onboarding/hospitalSignupInFlight';
import { AlertCircle } from 'lucide-react';
import { PasswordStrengthMeter } from '@/components/auth/PasswordStrengthMeter';
import { toast } from 'sonner';
import { describeAuthError } from '@/lib/auth/authErrors';

const passwordRequirements = [
  { regex: /.{8,}/, label: 'At least 8 characters' },
  { regex: /[A-Z]/, label: 'One uppercase letter' },
  { regex: /[a-z]/, label: 'One lowercase letter' },
  { regex: /[0-9]/, label: 'One number' },
  { regex: /[!@#$%^&*]/, label: 'One symbol (!@#$%^&*)' },
];

interface FormErrors {
  [key: string]: string;
}

/** Field ids match the error keys. */
function focusFirstError(errors: FormErrors) {
  const firstId = Object.keys(errors)[0];
  if (firstId) document.getElementById(firstId)?.focus();
}

export default function SignupPage() {
  const [step, setStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Hospital details
  const [hospitalName, setHospitalName] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [zip, setZip] = useState('');
  const [phone, setPhone] = useState('');
  const [hospitalEmail, setHospitalEmail] = useState('');
  const [isHospitalEmailAvailable, setIsHospitalEmailAvailable] = useState<boolean | null>(null);
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [licenseNumber, setLicenseNumber] = useState('');

  // Admin details
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [isAdminEmailAvailable, setIsAdminEmailAvailable] = useState<boolean | null>(null);
  const [checkingAdminEmail, setCheckingAdminEmail] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Email availability check for hospital
  useEffect(() => {
    const checkEmail = async () => {
      if (!hospitalEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hospitalEmail)) {
        setIsHospitalEmailAvailable(null);
        return;
      }

      setCheckingEmail(true);
      const { data, error } = await supabase
        .from('hospitals')
        .select('id')
        .eq('email', hospitalEmail)
        .maybeSingle();

      if (error) {
        console.error('Error checking email:', error);
      } else {
        setIsHospitalEmailAvailable(!data);
      }
      setCheckingEmail(false);
    };

    const timer = setTimeout(checkEmail, 500);
    return () => clearTimeout(timer);
  }, [hospitalEmail]);

  // Email availability check for admin
  useEffect(() => {
    const checkEmail = async () => {
      if (!adminEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
        setIsAdminEmailAvailable(null);
        return;
      }

      setCheckingAdminEmail(true);
      // Checking profiles for existing user accounts
      const { data, error } = await supabase
        .from('profiles')
        .select('id')
        .eq('email', adminEmail)
        .maybeSingle();

      if (error) {
        console.error('Error checking admin email:', error);
      } else {
        setIsAdminEmailAvailable(!data);
      }
      setCheckingAdminEmail(false);
    };

    const timer = setTimeout(checkEmail, 500);
    return () => clearTimeout(timer);
  }, [adminEmail]);

  const { signup, createHospitalAndProfile } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    // Ensure signup starts from a clean role state and does not inherit
    // any developer role override from previous sessions.
    const hadDevOverride =
      import.meta.env.DEV &&
      typeof window !== 'undefined' &&
      !!window.localStorage.getItem('testRole');
    clearDevTestRole();
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem('preferredRole');
    }
    if (hadDevOverride) {
      toast.info('Dev role override cleared — signup flow uses authenticated roles only.');
    }
  }, [toast]);

  const validateStep1 = () => {
    const newErrors: FormErrors = {};

    if (!hospitalName.trim()) newErrors.hospitalName = 'Hospital name is required';
    if (!address.trim()) newErrors.address = 'Address is required';
    if (!city.trim()) newErrors.city = 'City is required';
    if (!state.trim()) newErrors.state = 'State is required';
    if (!zip.trim()) newErrors.zip = 'ZIP code is required';
    if (!phone.trim()) newErrors.phone = 'Phone is required';
    if (!hospitalEmail.trim()) newErrors.hospitalEmail = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hospitalEmail)) {
      newErrors.hospitalEmail = 'Invalid email format';
    } else if (isHospitalEmailAvailable === false) {
      newErrors.hospitalEmail = 'This hospital email is already registered';
    }
    if (!licenseNumber.trim()) newErrors.licenseNumber = 'License number is required';

    setErrors(newErrors);
    focusFirstError(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateStep2 = () => {
    const newErrors: FormErrors = {};

    if (!firstName.trim()) newErrors.firstName = 'First name is required';
    if (!lastName.trim()) newErrors.lastName = 'Last name is required';
    if (!adminEmail.trim()) newErrors.adminEmail = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
      newErrors.adminEmail = 'Invalid email format';
    } else if (isAdminEmailAvailable === false) {
      newErrors.adminEmail = 'This email is already associated with an account';
    }

    const allPasswordRequirementsMet = passwordRequirements.every((req) =>
      req.regex.test(password)
    );
    if (!allPasswordRequirementsMet) {
      newErrors.password = 'Password does not meet requirements';
    }

    if (password !== confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }

    setErrors(newErrors);
    focusFirstError(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNext = () => {
    if (validateStep1()) {
      setStep(2);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateStep2()) return;

    setIsLoading(true);
    setSubmitError(null);
    // Signing up signs the account in; keep PublicRoute from redirecting away
    // before the hospital exists (FUNC-03).
    setHospitalSignupInFlight(true);

    try {
      // First, create the user account
      const { error: signupError, userId } = await signup(
        adminEmail,
        password,
        firstName,
        lastName
      );

      if (signupError) {
        // Inline and persistent, next to the submit button, so it is not lost after a toast fades.
        setSubmitError(describeAuthError(signupError, 'signup'));
        return;
      }

      // Then create the hospital for the new account. Pass the id from signup():
      // this component's closure cannot see the session that signup() just created.
      const { error: hospitalError } = await createHospitalAndProfile(
        {
          name: hospitalName,
          address,
          city,
          state,
          zip,
          phone,
          email: hospitalEmail,
          license_number: licenseNumber,
        },
        userId
      );

      if (hospitalError) {
        // Show the server's reason. The account exists now, so send the user to
        // account setup to finish, rather than leaving them on a dead-end form.
        toast.error('Hospital setup failed', {
          description: `${hospitalError.message || 'Could not create the hospital.'} Your account was created; finish hospital setup below.`,
        });
        navigate('/hospital/account-setup');
        return;
      }

      toast.success('Hospital registered', { description: 'Next, add your staff.' });
      clearDevTestRole();
      navigate('/hospital/role-setup');
    } catch (error) {
      console.error('Signup error:', error);
      setSubmitError(describeAuthError(error, 'signup'));
    } finally {
      setHospitalSignupInFlight(false);
      setIsLoading(false);
    }
  };

  const hospitalEmailTaken = isHospitalEmailAvailable === false;
  const adminEmailTaken = isAdminEmailAvailable === false;

  return (
    <AuthLayout
      title={step === 1 ? 'Register your hospital' : 'Administrator Account'}
      description={
        step === 1
          ? 'Start with the hospital. All fields are required.'
          : 'You manage staff, settings and the audit log with this account. All fields are required.'
      }
      progress={
        <RegistrationStepper current={step === 1 ? 0 : 1} onStepSelect={() => setStep(1)} />
      }
      topLink={<AuthLink to="/hospital/login">Sign in</AuthLink>}
      footer={
        <p>
          Joining a hospital that already uses CareHarmony? Open the join link from your
          administrator instead.
        </p>
      }
      aside={
        <AuthAside
          title="What happens in the four steps"
          items={[
            {
              term: '1. Hospital',
              detail: 'Address, contact details and the hospital licence number.',
            },
            {
              term: '2. Admin',
              detail:
                'Your own sign-in. Administrators need an authenticator app, so keep your phone ready.',
            },
            {
              term: '3. Staff',
              detail: 'Name each person and their role. You can skip this and do it later.',
            },
            { term: '4. Hours', detail: 'Departments and opening hours. Also skippable.' },
          ]}
        />
      }
    >
      <Helmet>
        <title>Hospital Signup | CareHarmony HIMS</title>
        <meta
          name="description"
          content="Register your hospital on CareHarmony HIMS, create the administrator account and add your staff."
        />
        <link rel="canonical" href="/hospital/signup" />
        <meta property="og:title" content="Hospital Signup | CareHarmony HIMS" />
        <meta
          property="og:description"
          content="Create a new hospital account on CareHarmony HIMS."
        />
        <meta property="og:url" content="/hospital/signup" />
      </Helmet>

      <form
        noValidate
        onSubmit={
          step === 1
            ? (e) => {
                e.preventDefault();
                handleNext();
              }
            : handleSubmit
        }
      >
        {step === 1 ? (
          <div key="hospital" className="space-y-5">
            <AuthField id="hospitalName" label="Hospital Name *" error={errors.hospitalName}>
              <Input
                autoComplete="organization"
                value={hospitalName}
                onChange={(e) => setHospitalName(e.target.value)}
              />
            </AuthField>

            <AuthField id="address" label="Address *" error={errors.address}>
              <Input
                autoComplete="street-address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
            </AuthField>

            <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
              <AuthField id="city" label="City *" error={errors.city}>
                <Input
                  autoComplete="address-level2"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                />
              </AuthField>
              <AuthField id="state" label="State *" error={errors.state}>
                <Input
                  autoComplete="address-level1"
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                />
              </AuthField>
            </div>

            <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
              <AuthField id="zip" label="ZIP Code *" hint="Or PIN code" error={errors.zip}>
                <Input
                  autoComplete="postal-code"
                  value={zip}
                  onChange={(e) => setZip(e.target.value)}
                />
              </AuthField>
              <AuthField
                id="phone"
                label="Phone *"
                hint="For example +91 98400 12345"
                error={errors.phone}
              >
                <PhoneInput autoComplete="tel" value={phone} onChange={setPhone} />
              </AuthField>
            </div>

            <AuthField
              id="hospitalEmail"
              label="Hospital Email *"
              hint={checkingEmail ? 'Checking whether this address is already registered' : null}
              error={
                errors.hospitalEmail ||
                (hospitalEmailTaken ? 'This hospital email is already registered' : null)
              }
            >
              <Input
                type="email"
                inputMode="email"
                autoComplete="email"
                value={hospitalEmail}
                onChange={(e) => setHospitalEmail(e.target.value)}
              />
            </AuthField>

            <AuthField id="licenseNumber" label="License Number *" error={errors.licenseNumber}>
              <Input
                autoComplete="off"
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
              />
            </AuthField>

            <Button type="submit" size="lg" className="w-full">
              Continue
            </Button>
          </div>
        ) : (
          <div key="admin" className="space-y-5">
            <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
              <AuthField id="firstName" label="First Name *" error={errors.firstName}>
                <Input
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                />
              </AuthField>
              <AuthField id="lastName" label="Last Name *" error={errors.lastName}>
                <Input
                  autoComplete="family-name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </AuthField>
            </div>

            <AuthField
              id="adminEmail"
              label="Admin Email *"
              hint={
                checkingAdminEmail
                  ? 'Checking whether this address already has an account'
                  : 'You sign in with this address'
              }
              error={
                errors.adminEmail ||
                (adminEmailTaken ? 'This email is already associated with an account' : null)
              }
            >
              <Input
                type="email"
                inputMode="email"
                autoComplete="username"
                value={adminEmail}
                onChange={(e) => setAdminEmail(e.target.value)}
              />
            </AuthField>

            <AuthField
              id="password"
              label="Password *"
              hint={<PasswordStrengthMeter password={password} />}
              error={errors.password}
            >
              <PasswordInput
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </AuthField>

            <AuthField
              id="confirmPassword"
              label="Confirm Password *"
              error={errors.confirmPassword}
            >
              <Input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </AuthField>

            {submitError && (
              <Alert variant="destructive">
                <AlertCircle aria-hidden="true" />
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            )}

            <div className="flex gap-3">
              <Button type="button" variant="outline" size="lg" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button type="submit" size="lg" className="flex-1" loading={isLoading}>
                Create Account
              </Button>
            </div>
          </div>
        )}
      </form>
    </AuthLayout>
  );
}
